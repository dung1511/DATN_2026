import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import {
  AlgorithmSettings,
  InteractionAction,
  InteractionEvent,
  InteractionSource,
  ManagedCustomerRecord,
  Order,
  Product,
  TastePreferences,
  UserProfile,
} from './src/types';
import { INITIAL_USER_PROFILE, PRODUCTS } from './src/data/dauData';
import {
  buildSeededStoreOrders,
  INITIAL_MANAGED_CUSTOMERS,
} from './src/data/adminConfig';
import {
  AnalyticsWindowPeriod,
  buildInitialInteractions,
  computeRecommendationAnalytics,
  DEFAULT_ALGORITHM_SETTINGS,
  getColdStartFallbackRecommendations,
  getGuestHomeRecommendations,
  getSimilarProductsByAlgorithm,
  mergeAndDeduplicateInteractions,
  rankProductsForUser,
  UserSegmentAnalyticsFilter,
} from './src/utils/recommendationEngine';
import {
  getMysqlStatus,
  initMysqlStore,
  insertInteractionMysql,
  insertInteractionsBatchMysql,
  insertOrderMysql,
  mergeGuestInteractionsMysql,
  saveAlgorithmSettingsMysql,
  syncCatalogToMysql,
  upsertUserPreferencesMysql,
} from './src/db/mysqlStore';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DB_FILE_PATH = '/tmp/dau_recommendation_db_v3.json';
const CACHE_TTL_MS = 5 * 60 * 1000;

interface CacheEntry {
  data: Record<string, unknown>;
  expiry: number;
}

/**
 * In-Memory Cache (TTL = 5 phút):
 * - Nếu server restart, cache trên RAM sẽ tự làm mới ở lần gọi đầu tiên từ MySQL `datn` / JSON store (~6ms).
 * - Có thể nâng cấp sang Redis cluster bằng cách thay Map này bằng Redis client dùng chung Cache Key & hàm Invalidate.
 */
const recommendationCache = new Map<string, CacheEntry>();

function invalidateRecommendationCache(actorId?: string) {
  if (!actorId) {
    recommendationCache.clear();
    return;
  }
  const prefix = `${actorId}|`;
  for (const key of recommendationCache.keys()) {
    if (key.startsWith(prefix) || key.startsWith(`menu|${actorId}|`)) {
      recommendationCache.delete(key);
    }
  }
}

interface RecommendationStore {
  settings: AlgorithmSettings;
  interactions: InteractionEvent[];
  products: Product[];
  orders: Order[];
  users: ManagedCustomerRecord[];
}

function loadOrInitStore(): RecommendationStore {
  const seededOrders = buildSeededStoreOrders();
  const fallback: RecommendationStore = {
    settings: DEFAULT_ALGORITHM_SETTINGS,
    interactions: buildInitialInteractions(PRODUCTS, seededOrders),
    products: PRODUCTS,
    orders: seededOrders,
    users: INITIAL_MANAGED_CUSTOMERS,
  };

  try {
    if (fs.existsSync(DB_FILE_PATH)) {
      const raw = fs.readFileSync(DB_FILE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<RecommendationStore>;
      return {
        settings: parsed.settings || fallback.settings,
        interactions:
          Array.isArray(parsed.interactions) && parsed.interactions.length > 0
            ? parsed.interactions
            : fallback.interactions,
        products:
          Array.isArray(parsed.products) && parsed.products.length > 0
            ? parsed.products
            : fallback.products,
        orders:
          Array.isArray(parsed.orders) && parsed.orders.length > 0
            ? parsed.orders
            : fallback.orders,
        users:
          Array.isArray(parsed.users) && parsed.users.length > 0
            ? parsed.users
            : fallback.users,
      };
    }
  } catch {
    // Fallback to initial seeded store
  }

  return fallback;
}

function persistStore(store: RecommendationStore) {
  try {
    fs.writeFileSync(DB_FILE_PATH, JSON.stringify(store), 'utf-8');
  } catch {
    // Ignore ephemeral filesystem errors
  }
}

const VALID_ACTIONS = new Set<InteractionAction>([
  'view',
  'click',
  'add_to_cart',
  'purchase',
]);

const VALID_SOURCES = new Set<InteractionSource>([
  'home_recommend',
  'menu',
  'for_you',
  'side_cart',
  'detail',
  'search',
]);

function parsePrefsParam(raw: unknown): TastePreferences | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  try {
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.caffeineStrength === 'number' &&
      typeof parsed.sweetness === 'number' &&
      typeof parsed.sourness === 'number' &&
      (parsed.milkType === 'none' || parsed.milkType === 'dairy' || parsed.milkType === 'plant')
    ) {
      return {
        caffeineStrength: Math.min(5, Math.max(1, Math.round(parsed.caffeineStrength))) as 1 | 2 | 3 | 4 | 5,
        sweetness: Math.min(5, Math.max(1, Math.round(parsed.sweetness))) as 1 | 2 | 3 | 4 | 5,
        sourness: Math.min(5, Math.max(1, Math.round(parsed.sourness))) as 1 | 2 | 3 | 4 | 5,
        milkType: parsed.milkType,
      };
    }
  } catch {
    // ignore malformed prefs
  }
  return undefined;
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;
  const store = loadOrInitStore();

  // Kết nối MySQL XAMPP (`datn`), tự động tạo bảng & seed nếu trống; fallback JSON nếu chưa bật XAMPP
  const mysqlState = await initMysqlStore({
    products: store.products,
    users: store.users,
    orders: store.orders,
    interactions: store.interactions,
    settings: store.settings,
  });
  if (mysqlState.connected) {
    if (mysqlState.products) store.products = mysqlState.products;
    if (mysqlState.users) store.users = mysqlState.users;
    if (mysqlState.orders) store.orders = mysqlState.orders;
    if (mysqlState.interactions) store.interactions = mysqlState.interactions;
    if (mysqlState.settings) store.settings = mysqlState.settings;
    persistStore(store);
  }

  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'dau-recommendation-api',
      storage: getMysqlStatus() ? 'mysql:datn' : 'json_fallback',
    });
  });

  // 1. POST /api/interactions - Lưu thao tác người dùng (view, click, add_to_cart, purchase)
  app.post('/api/interactions', (req, res) => {
    const body = req.body || {};
    const product_id = String(body.product_id || '').trim();
    const action = body.action as InteractionAction;
    const source = (body.source as InteractionSource) || 'menu';
    const user_id = String(body.user_id || body.sessionId || '').trim();
    const is_recommended = Boolean(body.is_recommended);

    if (!product_id || !VALID_ACTIONS.has(action) || !user_id) {
      res.status(400).json({
        error: 'Thiếu user_id/sessionId, product_id hoặc action không hợp lệ',
      });
      return;
    }

    const event: InteractionEvent = {
      id: `int-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      user_id,
      product_id,
      action,
      source: VALID_SOURCES.has(source) ? source : 'menu',
      is_recommended,
      timestamp: new Date().toISOString(),
    };

    store.interactions = [event, ...store.interactions].slice(0, 3000);
    persistStore(store);
    void insertInteractionMysql(event);

    // Xóa cache khi có giao dịch mua hàng hoặc tương tác chuyển đổi mạnh
    if (action === 'purchase' || action === 'add_to_cart') {
      invalidateRecommendationCache(user_id);
    }

    res.status(201).json({
      ok: true,
      event,
      total: store.interactions.length,
    });
  });

  // 1a. POST /api/interactions/batch - Ghi nhận hàng loạt (tối ưu cho Swipe Cards nhanh, tránh rớt request)
  app.post('/api/interactions/batch', (req, res) => {
    const body = req.body || {};
    const rawEvents = Array.isArray(body.events) ? body.events : [];
    if (rawEvents.length === 0) {
      res.status(400).json({ error: 'Danh sách events trống.' });
      return;
    }

    const validEvents: InteractionEvent[] = [];
    const actorsToInvalidate = new Set<string>();

    for (const item of rawEvents.slice(0, 50)) {
      if (!item || typeof item !== 'object') continue;
      const product_id = String(item.product_id || '').trim();
      const action = item.action as InteractionAction;
      const source = (item.source as InteractionSource) || 'home_recommend';
      const user_id = String(item.user_id || item.sessionId || '').trim();
      if (!product_id || !VALID_ACTIONS.has(action) || !user_id) continue;

      const parsedTs =
        typeof item.timestamp === 'string' && !Number.isNaN(Date.parse(item.timestamp))
          ? item.timestamp
          : new Date().toISOString();

      validEvents.push({
        id: `int-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
        user_id,
        product_id,
        action,
        source: VALID_SOURCES.has(source) ? source : 'home_recommend',
        is_recommended: Boolean(item.is_recommended),
        timestamp: parsedTs,
      });

      if (action === 'purchase' || action === 'add_to_cart') {
        actorsToInvalidate.add(user_id);
      }
    }

    if (validEvents.length === 0) {
      res.status(400).json({ error: 'Không có sự kiện hợp lệ trong batch.' });
      return;
    }

    store.interactions = [...validEvents.reverse(), ...store.interactions].slice(0, 3000);
    persistStore(store);
    void insertInteractionsBatchMysql(validEvents);
    actorsToInvalidate.forEach((uid) => invalidateRecommendationCache(uid));

    res.status(201).json({
      ok: true,
      insertedCount: validEvents.length,
      total: store.interactions.length,
    });
  });

  // 1b. POST /api/interactions/merge - Gộp nhật ký hành vi phiên Guest sang user.id & khử trùng lặp <= 60s
  // Lưu ý: API này CHỈ gộp và khử trùng lặp log hành vi (interactions), tuyệt đối không chỉnh sửa giỏ hàng thực tế.
  app.post('/api/interactions/merge', (req, res) => {
    const body = req.body || {};
    const sessionId = String(body.sessionId || '').trim();
    const userId = String(body.userId || '').trim();

    if (!sessionId || !userId) {
      res.status(400).json({ error: 'Thiếu sessionId hoặc userId để merge.' });
      return;
    }

    const result = mergeAndDeduplicateInteractions(store.interactions, sessionId, userId, 60_000);
    store.interactions = result.merged.slice(0, 3000);

    persistStore(store);
    void mergeGuestInteractionsMysql(sessionId, userId);
    invalidateRecommendationCache(sessionId);
    invalidateRecommendationCache(userId);

    res.json({
      ok: true,
      mergedCount: result.mergedCount,
      deduplicatedCount: result.deduplicatedCount,
      userId,
    });
  });

  // 1c. POST /api/user/preferences - Cập nhật hồ sơ khẩu vị trực tiếp (hỗ trợ debounced sliders & xóa cache)
  app.post('/api/user/preferences', (req, res) => {
    const body = req.body || {};
    const userId = String(body.userId || '').trim();
    const rawPrefs = body.tastePreferences;
    const rawTags = Array.isArray(body.tasteTags)
      ? body.tasteTags.map((t: unknown) => String(t).trim()).filter(Boolean)
      : undefined;

    if (
      !userId ||
      !rawPrefs ||
      typeof rawPrefs.caffeineStrength !== 'number' ||
      typeof rawPrefs.sweetness !== 'number' ||
      typeof rawPrefs.sourness !== 'number' ||
      (rawPrefs.milkType !== 'none' &&
        rawPrefs.milkType !== 'dairy' &&
        rawPrefs.milkType !== 'plant')
    ) {
      res.status(400).json({ error: 'Thiếu userId hoặc tastePreferences không hợp lệ.' });
      return;
    }

    const normalizedPrefs: TastePreferences = {
      caffeineStrength: Math.min(5, Math.max(1, Math.round(rawPrefs.caffeineStrength))) as 1 | 2 | 3 | 4 | 5,
      sweetness: Math.min(5, Math.max(1, Math.round(rawPrefs.sweetness))) as 1 | 2 | 3 | 4 | 5,
      sourness: Math.min(5, Math.max(1, Math.round(rawPrefs.sourness))) as 1 | 2 | 3 | 4 | 5,
      milkType: rawPrefs.milkType,
    };

    const idx = store.users.findIndex((u) => u.id === userId);
    if (idx >= 0) {
      store.users[idx] = {
        ...store.users[idx],
        tastePreferences: normalizedPrefs,
        ...(rawTags ? { tasteTags: rawTags } : {}),
      };
    }

    persistStore(store);
    void upsertUserPreferencesMysql(userId, normalizedPrefs, rawTags);
    invalidateRecommendationCache(userId);

    res.json({
      ok: true,
      userId,
      tastePreferences: normalizedPrefs,
      tasteTags: idx >= 0 ? store.users[idx].tasteTags : rawTags || [],
    });
  });

  // 1d. POST /api/orders - Lưu đơn hàng mới vào DB (`orders` + `order_items`), giữ nguyên toàn bộ lịch sử
  app.post('/api/orders', (req, res) => {
    const order = req.body as Order;
    if (!order || !order.id || !Array.isArray(order.items) || order.items.length === 0) {
      res.status(400).json({ error: 'Dữ liệu đơn hàng không hợp lệ.' });
      return;
    }

    const exists = store.orders.some((o) => o.id === order.id);
    if (!exists) {
      store.orders = [order, ...store.orders];
      persistStore(store);
      void insertOrderMysql(order);
    }

    if (order.userId) {
      invalidateRecommendationCache(order.userId);
    }

    res.status(201).json({ ok: true, orderId: order.id, totalOrders: store.orders.length });
  });

  // 2. GET /api/interactions - Trả danh sách hành vi & thống kê CTR / Conversion (lọc kỳ, module & tệp khách)
  app.get('/api/interactions', (req, res) => {
    const limit = Math.min(500, Math.max(10, Number(req.query.limit) || 100));
    const periodParam = String(req.query.period || 'all');
    const period: AnalyticsWindowPeriod =
      periodParam === '7d' || periodParam === '30d' ? periodParam : 'all';
    const moduleParam = String(req.query.module || 'all');
    const moduleFilter = VALID_SOURCES.has(moduleParam as InteractionSource)
      ? (moduleParam as InteractionSource)
      : 'all';
    const segmentParam = String(req.query.segment || 'all');
    const segmentFilter: UserSegmentAnalyticsFilter =
      segmentParam === 'guest' ||
      segmentParam === 'new_user' ||
      segmentParam === 'returning_user'
        ? segmentParam
        : 'all';

    const analytics = computeRecommendationAnalytics(store.interactions, store.products, {
      period,
      module: moduleFilter,
      segment: segmentFilter,
      orders: store.orders,
      customers: store.users,
    });
    res.json({
      total: store.interactions.length,
      interactions: store.interactions.slice(0, limit),
      analytics,
    });
  });

  // 3. GET / POST /api/recommend/settings - Đọc & cập nhật trọng số + bật/tắt module trang chủ
  app.get('/api/recommend/settings', (_req, res) => {
    res.json(store.settings);
  });

  app.post('/api/recommend/settings', (req, res) => {
    const body = req.body || {};
    const nextSettings: AlgorithmSettings = {
      contentWeight: Math.max(0, Math.min(100, Number(body.contentWeight ?? store.settings.contentWeight))),
      collabWeight: Math.max(0, Math.min(100, Number(body.collabWeight ?? store.settings.collabWeight))),
      bestsellerWeight: Math.max(0, Math.min(100, Number(body.bestsellerWeight ?? store.settings.bestsellerWeight))),
      homeModules: {
        bestSeller:
          typeof body.homeModules?.bestSeller === 'boolean'
            ? body.homeModules.bestSeller
            : store.settings.homeModules.bestSeller,
        newArrivals:
          typeof body.homeModules?.newArrivals === 'boolean'
            ? body.homeModules.newArrivals
            : store.settings.homeModules.newArrivals,
        tasteMatch:
          typeof body.homeModules?.tasteMatch === 'boolean'
            ? body.homeModules.tasteMatch
            : store.settings.homeModules.tasteMatch,
        memberFavorites:
          typeof body.homeModules?.memberFavorites === 'boolean'
            ? body.homeModules.memberFavorites
            : store.settings.homeModules.memberFavorites,
        perfectCombo:
          typeof body.homeModules?.perfectCombo === 'boolean'
            ? body.homeModules.perfectCombo
            : store.settings.homeModules.perfectCombo,
      },
    };

    store.settings = nextSettings;
    persistStore(store);
    void saveAlgorithmSettingsMysql(nextSettings);
    invalidateRecommendationCache();
    res.json({ ok: true, settings: store.settings });
  });

  // Đồng bộ catalog sản phẩm, đơn hàng và danh sách/hồ sơ người dùng lên Backend
  app.post('/api/recommend/sync', (req, res) => {
    const body = req.body || {};
    if (Array.isArray(body.products) && body.products.length > 0) {
      store.products = body.products;
    }
    if (Array.isArray(body.orders) && body.orders.length > 0) {
      store.orders = body.orders;
    }
    if (Array.isArray(body.users) && body.users.length > 0) {
      store.users = body.users;
    }
    if (body.activeUser && typeof body.activeUser === 'object' && body.activeUser.id) {
      const au = body.activeUser as UserProfile;
      const idx = store.users.findIndex((u) => u.id === au.id);
      if (idx >= 0) {
        store.users[idx] = {
          ...store.users[idx],
          name: au.name,
          tasteTags: au.tasteTags,
          tastePreferences: au.tastePreferences,
          points: au.points,
          tier: au.tier,
        };
      }
    }
    persistStore(store);
    void syncCatalogToMysql(
      Array.isArray(body.products) ? body.products : undefined,
      Array.isArray(body.users) ? body.users : undefined,
      body.activeUser
    );
    invalidateRecommendationCache();
    res.json({ ok: true });
  });

  // 4. GET /api/recommend/home - Xử lý toàn bộ Gợi ý Trang chủ (Cache TTL 5 phút + Pagination + Cold-Start Fallback)
  app.get('/api/recommend/home', (req, res) => {
    const reqStart = performance.now();
    const userId = String(req.query.userId || '').trim();
    const sessionId = String(req.query.sessionId || '').trim();
    const rawTags = String(req.query.tags || '').trim();
    const parsedTags = rawTags
      ? rawTags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
      : [];
    const parsedPrefs = parsePrefsParam(req.query.prefs);

    const limit = Math.min(24, Math.max(1, Number(req.query.limit) || 8));
    const offset = Math.max(0, Number(req.query.offset) || 0);

    const isMember = Boolean(userId && !userId.startsWith('dau_sess_'));
    const actorId = isMember ? userId : sessionId || 'dau_sess_anonymous';

    // Tìm theo user.id thực sự (KHÔNG bao giờ dùng số điện thoại!)
    const matchedCustomer = isMember
      ? store.users.find((c) => c.id === userId)
      : undefined;

    const resolvedTags =
      parsedTags.length > 0
        ? parsedTags
        : matchedCustomer?.tasteTags || (matchedCustomer ? [] : isMember && userId === 'cus-01' ? INITIAL_USER_PROFILE.tasteTags : []);

    const resolvedPrefs =
      parsedPrefs ||
      matchedCustomer?.tastePreferences ||
      (matchedCustomer ? undefined : isMember && userId === 'cus-01' ? INITIAL_USER_PROFILE.tastePreferences : undefined);

    const targetUser: UserProfile = {
      ...INITIAL_USER_PROFILE,
      id: actorId,
      isSignedIn: isMember,
      name: matchedCustomer?.name || INITIAL_USER_PROFILE.name,
      tasteTags: resolvedTags,
      tastePreferences: resolvedPrefs,
    };

    const userOrders = isMember
      ? store.orders.filter(
          (o) => o.userId === userId || (matchedCustomer && o.userId === matchedCustomer.id)
        )
      : [];

    const isColdStartSkip =
      isMember &&
      !targetUser.tastePreferences &&
      targetUser.tasteTags.length === 0 &&
      userOrders.length === 0;

    const cacheKey = `${actorId}|${isMember}|${targetUser.tasteTags.join(',')}|${JSON.stringify(
      targetUser.tastePreferences || {}
    )}|${limit}|${offset}|${isColdStartSkip}`;

    const cachedEntry = recommendationCache.get(cacheKey);
    if (cachedEntry && cachedEntry.expiry > Date.now()) {
      const responseTimeMs = Math.round((performance.now() - reqStart) * 100) / 100;
      res.json({
        ...cachedEntry.data,
        cached: true,
        responseTimeMs,
      });
      return;
    }

    const activeProducts = store.products.filter((p) => !p.isOutOfStock);

    // Dữ liệu Guest: Best-seller, Món mới & 4 món Khám phá đa dạng hương vị tính động trên Backend
    const bestSellers = activeProducts.filter((p) => p.isBestSeller).slice(0, 4);
    const newArrivals = activeProducts.filter((p) => p.isNewArrival).slice(0, 4);
    const sessionInteractions = store.interactions.filter((ev) => ev.user_id === actorId);
    const guestDiverseFlavors = getGuestHomeRecommendations(
      activeProducts,
      sessionInteractions,
      store.orders,
      store.settings
    );

    // Dữ liệu Member: Món quen từ đơn hàng + Khuyến nghị Hybrid hoặc Cold Start Fallback theo Khung giờ
    const purchasedMap = new Map<
      string,
      { count: number; latestOrderId: string; optionsSummary: string }
    >();
    userOrders
      .filter((o) => o.status !== 'cancelled')
      .forEach((order) => {
        order.items.forEach((item) => {
          const prev = purchasedMap.get(item.productId);
          if (prev) {
            prev.count += item.quantity;
          } else {
            purchasedMap.set(item.productId, {
              count: item.quantity,
              latestOrderId: order.id,
              optionsSummary: item.optionsSummary,
            });
          }
        });
      });

    const memberFavorites = Array.from(purchasedMap.entries())
      .map(([pid, stats]) => {
        const product = activeProducts.find((p) => p.id === pid);
        return product ? { product, ...stats } : null;
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .sort((a, b) => b.count - a.count)
      .slice(0, 3);

    if (isMember && memberFavorites.length < 3) {
      const existingIds = new Set(memberFavorites.map((x) => x.product.id));
      activeProducts
        .filter((p) => p.isFavoriteCandidate && !existingIds.has(p.id))
        .slice(0, 3 - memberFavorites.length)
        .forEach((p) => {
          memberFavorites.push({
            product: p,
            count: 0,
            latestOrderId: '',
            optionsSummary: p.isDrinkCustomizable
              ? 'Size M · 70% Đá · 50% Đường'
              : 'Phần tiêu chuẩn',
          });
        });
    }

    const purchasedIds = new Set(purchasedMap.keys());

    const ranked = isColdStartSkip
      ? getColdStartFallbackRecommendations(
          activeProducts,
          store.orders,
          store.interactions,
          new Date(),
          Math.max(12, offset + limit)
        )
      : rankProductsForUser(
          activeProducts,
          targetUser,
          userOrders,
          store.orders,
          store.settings,
          store.interactions,
          { excludeProductIdsForDiversity: purchasedIds }
        );

    const memberTastePool = ranked.filter(
      (r) =>
        !purchasedIds.has(r.product.id) &&
        (r.product.category === 'drinks' || r.product.category === 'pastries')
    );

    const pagedTasteRecommendations = memberTastePool
      .slice(offset, offset + limit)
      .map((r) => ({
        product: r.product,
        score: r.matchPercent,
        dynamicTag: r.dynamicTag || (r.matchPercent >= 68 ? 'Hợp gu bạn' : 'Khám phá mới'),
        reason: r.reasonLine,
        hybridScore: Math.round(r.hybridScore * 1000) / 1000,
        cosineScore: Math.round(r.cosineScore * 1000) / 1000,
        collabScore: Math.round(r.collabScore * 1000) / 1000,
      }));

    const pagedTasteMatched = ranked.slice(offset, offset + limit).map((r) => ({
      productId: r.product.id,
      name: r.product.name,
      matchPercent: r.matchPercent,
      hybridScore: Math.round(r.hybridScore * 1000) / 1000,
      cosineScore: Math.round(r.cosineScore * 1000) / 1000,
      collabScore: Math.round(r.collabScore * 1000) / 1000,
      bestsellerScore: Math.round(r.bestsellerScore * 1000) / 1000,
      dynamicTag: r.dynamicTag,
      reasonLine: r.reasonLine,
    }));

    const payload = {
      actorId,
      isMember,
      coldStartMode: isColdStartSkip ? 'time_bestseller_fallback' : 'personalized',
      settings: store.settings,
      modules: store.settings.homeModules,
      bestSellers,
      newArrivals,
      guestDiverseFlavors,
      memberFavorites,
      memberTasteRecommendations: pagedTasteRecommendations,
      tasteMatched: pagedTasteMatched,
      pagination: {
        total: memberTastePool.length,
        limit,
        offset,
        hasMore: offset + limit < memberTastePool.length,
      },
    };

    recommendationCache.set(cacheKey, {
      data: payload,
      expiry: Date.now() + CACHE_TTL_MS,
    });

    const responseTimeMs = Math.round((performance.now() - reqStart) * 100) / 100;
    res.json({
      ...payload,
      cached: false,
      responseTimeMs,
    });
  });

  // 5. GET /api/recommend/similar/:productId - Món tương tự dựa trên Cosine Similarity + Collaborative + Rule nhóm món
  app.get('/api/recommend/similar/:productId', (req, res) => {
    const productId = req.params.productId;
    const limit = Math.min(10, Math.max(1, Number(req.query.limit) || 4));
    const target = store.products.find((p) => p.id === productId);
    if (!target) {
      res.status(404).json({ error: 'Không tìm thấy sản phẩm' });
      return;
    }

    const activeProducts = store.products.filter((p) => !p.isOutOfStock);
    const similar = getSimilarProductsByAlgorithm(
      target,
      activeProducts,
      store.orders,
      store.settings,
      limit,
      store.interactions
    );

    res.json({
      productId,
      similar: similar.map((item) => ({
        product: item.product,
        productId: item.product.id,
        name: item.product.name,
        matchPercent: item.matchPercent,
        hybridScore: Math.round(item.hybridScore * 1000) / 1000,
        cosineScore: Math.round(item.cosineScore * 1000) / 1000,
        collabScore: Math.round(item.collabScore * 1000) / 1000,
        dynamicTag: item.dynamicTag,
        reasonLine: item.reasonLine,
      })),
    });
  });

  // 6. GET /api/recommend/menu - Ranking and pagination for the menu page
  app.get('/api/recommend/menu', (req, res) => {
    const reqStart = performance.now();
    const userId = String(req.query.userId || '').trim();
    const sessionId = String(req.query.sessionId || '').trim();
    const rawTags = String(req.query.tags || '').trim();
    const parsedTags = rawTags
      ? rawTags.split(',').map((tag) => tag.trim()).filter(Boolean)
      : [];
    const parsedPrefs = parsePrefsParam(req.query.prefs);

    const category = String(req.query.category || 'all').trim();
    const sortBy = String(req.query.sortBy || 'recommend').trim();
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
    const offset = Math.max(0, Number(req.query.offset) || 0);

    const isMember = Boolean(userId && !userId.startsWith('dau_sess_'));
    const actorId = isMember ? userId : sessionId || 'dau_sess_anonymous';
    const matchedCustomer = isMember
      ? store.users.find((customer) => customer.id === userId)
      : undefined;
    const resolvedTags = parsedTags.length > 0
      ? parsedTags
      : matchedCustomer?.tasteTags || [];
    const resolvedPrefs = parsedPrefs || matchedCustomer?.tastePreferences;

    const targetUser: UserProfile = {
      ...INITIAL_USER_PROFILE,
      id: actorId,
      isSignedIn: isMember,
      name: matchedCustomer?.name || INITIAL_USER_PROFILE.name,
      tasteTags: resolvedTags,
      tastePreferences: resolvedPrefs,
    };

    const cacheKey = `menu|${actorId}|${isMember}|${resolvedTags.join(',')}|${JSON.stringify(resolvedPrefs || {})}|${category}|${sortBy}|${limit}|${offset}`;
    const cachedEntry = recommendationCache.get(cacheKey);
    if (cachedEntry && cachedEntry.expiry > Date.now()) {
      const responseTimeMs = Math.round((performance.now() - reqStart) * 100) / 100;
      res.json({ ...cachedEntry.data, cached: true, responseTimeMs });
      return;
    }

    let activeProducts = store.products.filter((product) => !product.isOutOfStock);
    if (category !== 'all') {
      activeProducts = activeProducts.filter((product) => product.category === category);
    }

    const userOrders = isMember
      ? store.orders.filter((order) => order.userId === userId || order.userId === matchedCustomer?.id)
      : [];
    const ranked = rankProductsForUser(
      activeProducts,
      targetUser,
      userOrders,
      store.orders,
      store.settings,
      store.interactions
    );

    const sortedList = [...ranked];
    if (sortBy === 'bestseller') {
      sortedList.sort((a, b) => b.bestsellerScore - a.bestsellerScore);
    } else if (sortBy === 'newest') {
      sortedList.sort((a, b) =>
        Number(b.product.isNewArrival === true) - Number(a.product.isNewArrival === true)
      );
    } else if (sortBy === 'price_asc') {
      sortedList.sort((a, b) => a.product.basePrice - b.product.basePrice);
    } else if (sortBy === 'price_desc') {
      sortedList.sort((a, b) => b.product.basePrice - a.product.basePrice);
    } else if (sortBy === 'featured') {
      sortedList.sort((a, b) =>
        Number(b.product.isBestSeller === true) - Number(a.product.isBestSeller === true)
        || Number(b.product.isNewArrival === true) - Number(a.product.isNewArrival === true)
      );
    } else if (sortBy === 'rating') {
      sortedList.sort((a, b) => b.product.rating - a.product.rating);
    }

    const total = sortedList.length;
    const pagedProducts = sortedList.slice(offset, offset + limit).map((rankedItem) => ({
      product: rankedItem.product,
      matchPercent: rankedItem.matchPercent,
      dynamicTag: rankedItem.dynamicTag ||
        (rankedItem.matchPercent >= 68 ? 'Hợp gu bạn' : 'Khám phá mới'),
      reasonLine: rankedItem.reasonLine,
      hybridScore: Math.round(rankedItem.hybridScore * 1000) / 1000,
      cosineScore: Math.round(rankedItem.cosineScore * 1000) / 1000,
      collabScore: Math.round(rankedItem.collabScore * 1000) / 1000,
    }));

    const topRecommendations = sortedList.slice(0, 4).map((rankedItem) => ({
      product: rankedItem.product,
      matchPercent: rankedItem.matchPercent,
      dynamicTag: rankedItem.dynamicTag || 'Hợp gu bạn',
      reasonLine: rankedItem.reasonLine,
    }));

    const payload = {
      actorId,
      isMember,
      category,
      sortBy,
      topRecommendations,
      products: pagedProducts,
      pagination: {
        total,
        limit,
        offset,
        hasMore: offset + limit < total,
      },
    };

    recommendationCache.set(cacheKey, {
      data: payload,
      expiry: Date.now() + CACHE_TTL_MS,
    });

    const responseTimeMs = Math.round((performance.now() - reqStart) * 100) / 100;
    res.json({ ...payload, cached: false, responseTimeMs });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DAU Tea server listening on http://localhost:${PORT}`);
  });
}

startServer();
