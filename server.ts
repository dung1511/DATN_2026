import 'dotenv/config';
import crypto from 'node:crypto';
import express, { NextFunction, Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import {
  AlgorithmSettings,
  ForYouRecommendationItem,
  InteractionAction,
  InteractionEvent,
  InteractionSource,
  ManagedCustomerRecord,
  Order,
  OrderStatus,
  OrderTimelineEntry,
  Product,
  ProductCategory,
  PromotionDiscountType,
  PromotionRecord,
  StaffMember,
  StaffRole,
  StatsPeriod,
  TastePreferences,
  TimeContextInfo,
  TimeContextPeriod,
  TrendingProductItem,
  UserProfile,
} from './src/types';
import { INITIAL_USER_PROFILE, PRODUCTS } from './src/data/dauData';
import {
  buildSeededStoreOrders,
  INITIAL_MANAGED_CUSTOMERS,
  parseOrderDate,
} from './src/data/adminConfig';
import {
  AnalyticsWindowPeriod,
  buildInitialInteractions,
  buildXaiReasonsForResult,
  computeRecommendationAnalytics,
  DEFAULT_ALGORITHM_SETTINGS,
  getColdStartFallbackRecommendations,
  getGuestHomeRecommendations,
  getProductAttributes,
  getSimilarProductsByAlgorithm,
  inferTasteProfileFromLikes,
  matchesTimeContextProduct,
  mergeAndDeduplicateInteractions,
  rankProductsForUser,
  UserSegmentAnalyticsFilter,
} from './src/utils/recommendationEngine';
import {
  deleteProductMysql,
  deletePromotionMysql,
  deleteStaffMysql,
  getMysqlStatus,
  hashPassword,
  initMysqlStore,
  insertInteractionMysql,
  insertInteractionsBatchMysql,
  insertOrderMysql,
  mergeGuestInteractionsMysql,
  queryCrossSellProductsMysql,
  queryRecentlyViewedMysql,
  querySwipeInteractedIdsMysql,
  queryTrending24hMysql,
  saveAlgorithmSettingsMysql,
  syncCatalogToMysql,
  updateOrderStatusMysql,
  updateProductStockMysql,
  upsertProductMysql,
  upsertPromotionMysql,
  upsertStaffMysql,
  upsertUserPreferencesMysql,
  verifyAdminLoginMysql,
  verifyStaffLoginMysql,
} from './src/db/mysqlStore';
import {
  buildStatusTimelineMessage,
  ensureOrderTimeline,
  isBaristaStatus,
  isDeliveryStatus,
  ORDER_STATUS_META,
} from './src/utils/orderStatus';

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
const sessionTastePrefsMap = new Map<string, TastePreferences>();

function invalidateRecommendationCache(actorId?: string) {
  if (!actorId) {
    recommendationCache.clear();
    return;
  }
  const prefix = `${actorId}|`;
  for (const key of recommendationCache.keys()) {
    if (key.startsWith(prefix)) {
      recommendationCache.delete(key);
    }
  }
}

interface StaffRecordInternal extends StaffMember {
  passwordHash?: string;
}

interface RecommendationStore {
  settings: AlgorithmSettings;
  interactions: InteractionEvent[];
  products: Product[];
  orders: Order[];
  users: ManagedCustomerRecord[];
  staffMembers: StaffRecordInternal[];
  promotions: PromotionRecord[];
  staffCredentialHash?: string;
  adminCredentialHash?: string;
}

const SESSION_SIGNING_KEY =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

interface StaffSessionPayload {
  id: string;
  name: string;
  phone: string;
  role: 'staff' | 'admin';
  exp: number;
}

function createStaffToken(payload: Omit<StaffSessionPayload, 'exp'>): string {
  const fullPayload: StaffSessionPayload = {
    ...payload,
    exp: Date.now() + 12 * 3600 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyStaffToken(token: string): StaffSessionPayload | null {
  try {
    const [encoded, sig] = token.split('.');
    if (!encoded || !sig) return null;
    const expectedSig = crypto
      .createHmac('sha256', SESSION_SIGNING_KEY)
      .update(encoded)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf-8')
    ) as StaffSessionPayload;
    if (!parsed || parsed.exp < Date.now()) return null;
    if (parsed.role !== 'staff' && parsed.role !== 'admin') return null;
    return parsed;
  } catch {
    return null;
  }
}

function verifyScryptSecret(raw: string, stored: string): boolean {
  try {
    const [salt, keyHex] = stored.split(':');
    if (!salt || !keyHex) return false;
    const derived = crypto.scryptSync(raw, salt, 64);
    const keyBuf = Buffer.from(keyHex, 'hex');
    return keyBuf.length === derived.length && crypto.timingSafeEqual(keyBuf, derived);
  } catch {
    return false;
  }
}

function getDefaultStockUnit(category: ProductCategory): string {
  if (category === 'pastries') return 'cái';
  if (category === 'tea-gifts' || category === 'accessories') return 'hộp';
  return 'ly';
}

function normalizeProductStock(p: Product): Product {
  const stockQuantity =
    typeof p.stockQuantity === 'number'
      ? Math.max(0, Math.round(p.stockQuantity))
      : p.isOutOfStock
      ? 0
      : 45;
  return {
    ...p,
    stockQuantity,
    stockUnit: p.stockUnit || getDefaultStockUnit(p.category),
    isOutOfStock: Boolean(p.isOutOfStock || stockQuantity <= 0),
  };
}

function buildDefaultPromotions(): PromotionRecord[] {
  const now = Date.now();
  const dayMs = 24 * 3600 * 1000;
  return [
    {
      id: 'promo-dauclub10',
      name: 'Ưu đãi Thành viên DAU Club 10%',
      code: 'DAUCLUB10',
      discountType: 'percent',
      discountValue: 10,
      minOrderValue: 60000,
      maxDiscount: 30000,
      startDate: new Date(now - 7 * dayMs).toISOString(),
      endDate: new Date(now + 90 * dayMs).toISOString(),
      isActive: true,
    },
    {
      id: 'promo-dauxanh15',
      name: 'Giảm 15.000đ đơn từ 120.000đ',
      code: 'DAUXANH15',
      discountType: 'fixed',
      discountValue: 15000,
      minOrderValue: 120000,
      maxDiscount: null,
      startDate: new Date(now - 7 * dayMs).toISOString(),
      endDate: new Date(now + 90 * dayMs).toISOString(),
      isActive: true,
    },
    {
      id: 'promo-trachieu20',
      name: 'Trà Chiều An Yên giảm 20%',
      code: 'TRACHIEU20',
      discountType: 'percent',
      discountValue: 20,
      minOrderValue: 90000,
      maxDiscount: 40000,
      startDate: new Date(now - 2 * dayMs).toISOString(),
      endDate: new Date(now + 45 * dayMs).toISOString(),
      isActive: true,
    },
  ];
}

function buildDefaultStaffMembers(): StaffRecordInternal[] {
  return [
    {
      id: 'adm-01',
      name: 'Quản Trị Viên DAU',
      phone: '0915813465',
      role: 'admin',
      isActive: true,
      createdAt: new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString(),
    },
    {
      id: 'staff-001',
      name: 'Nguyễn Văn Nhân Viên',
      phone: '0909999999',
      role: 'staff',
      isActive: true,
      createdAt: new Date(Date.now() - 20 * 24 * 3600 * 1000).toISOString(),
    },
  ];
}

function isSafeImageUri(raw: string): boolean {
  const s = raw.trim();
  if (!s) return true;
  if (s.startsWith('/') || s.startsWith('http://') || s.startsWith('https://')) {
    return true;
  }
  return /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(s);
}

function loadOrInitStore(): RecommendationStore {
  const seededOrders = buildSeededStoreOrders();
  const normalizedProducts = PRODUCTS.map(normalizeProductStock);
  const fallback: RecommendationStore = {
    settings: DEFAULT_ALGORITHM_SETTINGS,
    interactions: buildInitialInteractions(normalizedProducts, seededOrders),
    products: normalizedProducts,
    orders: seededOrders,
    users: INITIAL_MANAGED_CUSTOMERS,
    staffMembers: buildDefaultStaffMembers(),
    promotions: buildDefaultPromotions(),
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
            ? parsed.products.map(normalizeProductStock)
            : fallback.products,
        orders:
          Array.isArray(parsed.orders) && parsed.orders.length > 0
            ? parsed.orders
            : fallback.orders,
        users:
          Array.isArray(parsed.users) && parsed.users.length > 0
            ? parsed.users
            : fallback.users,
        staffMembers:
          Array.isArray(parsed.staffMembers) && parsed.staffMembers.length > 0
            ? parsed.staffMembers
            : fallback.staffMembers,
        promotions:
          Array.isArray(parsed.promotions) && parsed.promotions.length > 0
            ? parsed.promotions
            : fallback.promotions,
        staffCredentialHash:
          typeof parsed.staffCredentialHash === 'string'
            ? parsed.staffCredentialHash
            : undefined,
        adminCredentialHash:
          typeof parsed.adminCredentialHash === 'string'
            ? parsed.adminCredentialHash
            : undefined,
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
  'like',
  'dislike',
]);

const VALID_SOURCES = new Set<InteractionSource>([
  'home_recommend',
  'menu',
  'for_you',
  'side_cart',
  'detail',
  'search',
  'swipe',
]);

export function getTimeContext(referenceDate = new Date()): TimeContextInfo {
  const hour = referenceDate.getHours();

  if (hour >= 5 && hour <= 10) {
    return {
      period: 'morning',
      greeting: 'Chào buổi sáng! Năng lượng cho ngày mới',
      title: 'Năng lượng cho ngày mới',
      subtitle: 'Ưu tiên cà phê Cầu Đất rang mộc và dòng trà đậm vị giúp bạn tỉnh táo.',
      suggestTags: ['caffeine >= 4', 'tỉnh táo', 'cà phê', 'trà đậm'],
      hour,
    };
  }
  if (hour >= 11 && hour <= 13) {
    return {
      period: 'afternoon',
      greeting: 'Chào buổi trưa! Giải nhiệt giữa ngày',
      title: 'Giải nhiệt giữa ngày',
      subtitle: 'Ưu tiên trà trái cây ủ lạnh và vị chua thanh sảng khoái xua tan nắng trưa.',
      suggestTags: ['chua thanh >= 3', 'trà trái cây', 'thanh mát'],
      hour,
    };
  }
  if (hour >= 14 && hour <= 18) {
    return {
      period: 'evening',
      greeting: 'Chào buổi chiều! Thư giãn buổi chiều',
      title: 'Thư giãn buổi chiều',
      subtitle: 'Ưu tiên thức uống ít ngọt, vị trà cân bằng nhẹ nhàng dùng kèm bánh mộc.',
      suggestTags: ['ít ngọt <= 3', 'trà chiều', 'thư giãn'],
      hour,
    };
  }
  return {
    period: 'night',
    greeting: 'Chào buổi tối! Nhẹ nhàng trước khi ngủ',
    title: 'Nhẹ nhàng trước khi ngủ',
    subtitle: 'Ưu tiên trà thảo mộc, sữa hạt êm dịu và đồ uống ít hoặc không caffeine.',
    suggestTags: ['caffeine <= 2', 'không caffeine', 'thảo mộc'],
    hour,
  };
}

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
    staffMembers: store.staffMembers.map(({ passwordHash: _ph, ...rest }) => rest),
    promotions: store.promotions,
  });
  if (mysqlState.connected) {
    if (mysqlState.products) store.products = mysqlState.products.map(normalizeProductStock);
    if (mysqlState.users) store.users = mysqlState.users;
    if (mysqlState.orders) store.orders = mysqlState.orders;
    if (mysqlState.interactions) store.interactions = mysqlState.interactions;
    if (mysqlState.settings) store.settings = mysqlState.settings;
    if (mysqlState.staffMembers && mysqlState.staffMembers.length > 0) {
      store.staffMembers = mysqlState.staffMembers;
    }
    if (mysqlState.promotions && mysqlState.promotions.length > 0) {
      store.promotions = mysqlState.promotions;
    }
    persistStore(store);
  }

  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'dau-recommendation-api',
      storage: getMysqlStatus() ? 'mysql:datn' : 'json_fallback',
    });
  });

  // 1. POST /api/interactions - Lưu thao tác người dùng (view, click, add_to_cart, purchase, like, dislike)
  app.post('/api/interactions', (req, res) => {
    try {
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

      let inferredTasteTags: string[] | undefined;
      let inferredPreferences: TastePreferences | undefined;

      // Nếu user có >= 5 lượt 'like', tự động suy ra tasteTags và cập nhật hồ sơ gợi ý
      if (action === 'like') {
        const likedIds = Array.from(
          new Set(
            store.interactions
              .filter((ev) => ev.user_id === user_id && ev.action === 'like')
              .map((ev) => ev.product_id)
          )
        );
        if (likedIds.length >= 5) {
          const likedProducts = likedIds
            .map((id) => store.products.find((p) => p.id === id))
            .filter((p): p is Product => Boolean(p));
          const inferred = inferTasteProfileFromLikes(likedProducts);
          inferredTasteTags = inferred.tasteTags;
          inferredPreferences = inferred.tastePreferences;

          const uIdx = store.users.findIndex((u) => u.id === user_id);
          if (uIdx >= 0) {
            const existingTags = store.users[uIdx].tasteTags || [];
            const mergedTags = Array.from(new Set([...existingTags, ...inferred.tasteTags]));
            const nextPrefs = store.users[uIdx].tastePreferences || inferred.tastePreferences;
            store.users[uIdx] = {
              ...store.users[uIdx],
              tasteTags: mergedTags,
              tastePreferences: nextPrefs,
            };
            void upsertUserPreferencesMysql(user_id, nextPrefs, mergedTags);
          }
        }
      }

      persistStore(store);
      void insertInteractionMysql(event);

      // Xóa cache khi có giao dịch mua hàng, thêm giỏ hoặc đánh giá swipe like/dislike
      if (
        action === 'purchase' ||
        action === 'add_to_cart' ||
        action === 'like' ||
        action === 'dislike'
      ) {
        invalidateRecommendationCache(user_id);
      }

      res.status(201).json({
        ok: true,
        event,
        inferredTasteTags,
        inferredPreferences,
        total: store.interactions.length,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Lỗi máy chủ khi lưu tương tác.',
      });
    }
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
    try {
      const body = req.body || {};
      const userId = String(body.userId || '').trim();
      const sessionId = String(body.sessionId || '').trim();
      const actorId = userId || sessionId;
      const rawPrefs = body.tastePreferences;
      const rawTags = Array.isArray(body.tasteTags)
        ? body.tasteTags.map((t: unknown) => String(t).trim()).filter(Boolean)
        : undefined;

      if (
        !actorId ||
        !rawPrefs ||
        typeof rawPrefs.caffeineStrength !== 'number' ||
        !Number.isFinite(rawPrefs.caffeineStrength) ||
        typeof rawPrefs.sweetness !== 'number' ||
        !Number.isFinite(rawPrefs.sweetness) ||
        typeof rawPrefs.sourness !== 'number' ||
        !Number.isFinite(rawPrefs.sourness) ||
        (rawPrefs.milkType !== 'none' &&
          rawPrefs.milkType !== 'dairy' &&
          rawPrefs.milkType !== 'plant')
      ) {
        res.status(400).json({ error: 'Thiếu userId/sessionId hoặc tastePreferences không hợp lệ.' });
        return;
      }

      const normalizedPrefs: TastePreferences = {
        caffeineStrength: Math.min(5, Math.max(1, Math.round(rawPrefs.caffeineStrength))) as 1 | 2 | 3 | 4 | 5,
        sweetness: Math.min(5, Math.max(1, Math.round(rawPrefs.sweetness))) as 1 | 2 | 3 | 4 | 5,
        sourness: Math.min(5, Math.max(1, Math.round(rawPrefs.sourness))) as 1 | 2 | 3 | 4 | 5,
        milkType: rawPrefs.milkType,
      };

      const idx = store.users.findIndex((u) => u.id === actorId);
      if (idx >= 0) {
        store.users[idx] = {
          ...store.users[idx],
          tastePreferences: normalizedPrefs,
          ...(rawTags ? { tasteTags: rawTags } : {}),
        };
        persistStore(store);
        void upsertUserPreferencesMysql(actorId, normalizedPrefs, rawTags);
      } else {
        sessionTastePrefsMap.set(actorId, normalizedPrefs);
        if (sessionId && sessionId !== actorId) {
          sessionTastePrefsMap.set(sessionId, normalizedPrefs);
        }
      }

      invalidateRecommendationCache(actorId);
      if (sessionId && sessionId !== actorId) {
        invalidateRecommendationCache(sessionId);
      }

      res.json({
        ok: true,
        userId: actorId,
        tastePreferences: normalizedPrefs,
        tasteTags: idx >= 0 ? store.users[idx].tasteTags : rawTags || [],
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Lỗi máy chủ khi lưu khẩu vị.',
      });
    }
  });

  const requireStaffAuth = (
    req: Request,
    res: Response,
    next: NextFunction
  ) => {
    const authHeader = String(req.headers.authorization || '');
    const token = authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : '';
    const session = token ? verifyStaffToken(token) : null;
    if (!session) {
      res.status(401).json({
        error: 'Yêu cầu đăng nhập tài khoản Nhân viên (Staff) để truy cập.',
      });
      return;
    }
    (req as Request & { staffSession?: StaffSessionPayload }).staffSession = session;
    next();
  };

  const requireAdminAuth = (
    req: Request,
    res: Response,
    next: NextFunction
  ) => {
    const authHeader = String(req.headers.authorization || '');
    const token = authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : '';
    const session = token ? verifyStaffToken(token) : null;
    if (!session) {
      res.status(401).json({
        error: 'Yêu cầu đăng nhập Quản trị viên (Admin) để truy cập.',
      });
      return;
    }
    if (session.role !== 'admin') {
      res.status(403).json({
        error: 'Tài khoản này không có quyền Quản trị viên (Admin).',
      });
      return;
    }
    (req as Request & { staffSession?: StaffSessionPayload }).staffSession = session;
    next();
  };

  const auditAdminAction = (
    req: Request,
    action: string,
    targetId?: string
  ) => {
    const adminSession = (req as Request & { staffSession?: StaffSessionPayload }).staffSession;
    console.log(
      `[ADMIN AUDIT] actor=${adminSession?.id || 'unknown'}(${adminSession?.phone || '-'}) action=${action}${
        targetId ? ` target=${targetId}` : ''
      }`
    );
  };

  const subtractStockForOrder = (order: Order): Order => {
    if (order.stockDeducted || order.status === 'cancelled') return order;
    let changed = false;
    for (const item of order.items) {
      const prodIdx = store.products.findIndex((p) => p.id === item.productId);
      if (prodIdx < 0) continue;
      const currentProd = store.products[prodIdx];
      const currentQty =
        typeof currentProd.stockQuantity === 'number'
          ? currentProd.stockQuantity
          : currentProd.isOutOfStock
          ? 0
          : 45;
      const rawRemaining = currentQty - Math.max(0, Number(item.quantity || 0));
      const nextStock = Math.max(0, rawRemaining);
      const nextOutOfStock = rawRemaining <= 0;
      store.products[prodIdx] = {
        ...currentProd,
        stockQuantity: nextStock,
        isOutOfStock: nextOutOfStock,
      };
      void updateProductStockMysql(currentProd.id, nextStock, nextOutOfStock);
      changed = true;
    }
    if (changed) {
      invalidateRecommendationCache();
      console.log(`[INVENTORY] Đã trừ tồn kho tự động cho đơn ${order.id}`);
    }
    return {
      ...order,
      stockDeducted: true,
    };
  };

  // 1c-auth. POST /api/auth/staff-login & /api/auth/staff-setup - Xác thực nhân viên qua MySQL / Server Env / Claimed Hash
  app.get('/api/auth/staff-status', (_req, res) => {
    const hasConfiguredPass = Boolean(
      process.env.STAFF_PASSCODE?.trim() ||
        store.staffCredentialHash ||
        getMysqlStatus()
    );
    res.json({
      configured: hasConfiguredPass,
      mysqlConnected: getMysqlStatus(),
      staffPhone: '0909999999',
    });
  });

  app.post('/api/auth/staff-setup', (req, res) => {
    const body = req.body || {};
    const phone = String(body.phone || '').replace(/[\s.-]/g, '').trim();
    const password = String(body.password || '');

    if (process.env.STAFF_PASSCODE?.trim() || store.staffCredentialHash) {
      res.status(409).json({
        error: 'Mật khẩu nhân viên đã được thiết lập trước đó.',
      });
      return;
    }

    if (phone !== '0909999999' || password.length < 6) {
      res.status(400).json({
        error: 'SĐT phải là 0909999999 và mật khẩu tối thiểu 6 ký tự.',
      });
      return;
    }

    store.staffCredentialHash = hashPassword(password);
    persistStore(store);

    const staffUser = {
      id: 'staff-001',
      name: 'Nguyễn Văn Nhân Viên',
      phone: '0909999999',
      role: 'staff' as const,
    };
    const token = createStaffToken(staffUser);
    res.status(201).json({ ok: true, user: staffUser, token });
  });

  app.post('/api/auth/staff-login', async (req, res) => {
    const body = req.body || {};
    const phone = String(body.phone || '').replace(/[\s.-]/g, '').trim();
    const password = String(body.password || '');

    if (!phone || !password) {
      res.status(400).json({ error: 'Vui lòng nhập số điện thoại và mật khẩu.' });
      return;
    }

    // 1. Kiểm tra qua MySQL `users` (hỗ trợ staff-001 / password_hash trong phpMyAdmin)
    const mysqlStaff = await verifyStaffLoginMysql(phone, password);
    if (mysqlStaff) {
      const token = createStaffToken(mysqlStaff);
      res.json({ ok: true, user: mysqlStaff, token });
      return;
    }

    // 2. Kiểm tra trong danh sách nhân viên nội bộ đã tạo qua Admin Dashboard
    const matchedStaff = store.staffMembers.find(
      (s) => s.phone.replace(/[\s.-]/g, '') === phone
    );
    if (matchedStaff && matchedStaff.passwordHash) {
      if (!matchedStaff.isActive) {
        res.status(403).json({ error: 'Tài khoản nhân viên này đã bị khóa.' });
        return;
      }
      if (verifyScryptSecret(password, matchedStaff.passwordHash)) {
        const staffUser = {
          id: matchedStaff.id,
          name: matchedStaff.name,
          phone: matchedStaff.phone,
          role: matchedStaff.role,
        };
        const token = createStaffToken(staffUser);
        res.json({ ok: true, user: staffUser, token });
        return;
      }
      res.status(401).json({ error: 'Mật khẩu nhân viên không chính xác.' });
      return;
    }

    // 3. Nếu chưa dùng MySQL, kiểm tra biến môi trường STAFF_PASSCODE (ghi đè nếu đã cấu hình)
    const envPass = process.env.STAFF_PASSCODE?.trim();
    if (phone === '0909999999') {
      if (envPass) {
        const a = Buffer.from(password);
        const b = Buffer.from(envPass);
        if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
          const staffUser = {
            id: 'staff-001',
            name: 'Nguyễn Văn Nhân Viên',
            phone: '0909999999',
            role: 'staff' as const,
          };
          const token = createStaffToken(staffUser);
          res.json({ ok: true, user: staffUser, token });
          return;
        }
        res.status(401).json({ error: 'Mật khẩu nhân viên không chính xác.' });
        return;
      }

      // 4. Kiểm tra fallback hash đã được claim lần đầu trên server
      if (store.staffCredentialHash) {
        if (verifyScryptSecret(password, store.staffCredentialHash)) {
          const staffUser = {
            id: 'staff-001',
            name: 'Nguyễn Văn Nhân Viên',
            phone: '0909999999',
            role: 'staff' as const,
          };
          const token = createStaffToken(staffUser);
          res.json({ ok: true, user: staffUser, token });
          return;
        }
        res.status(401).json({ error: 'Mật khẩu nhân viên không chính xác.' });
        return;
      }

      // 5. Chưa kết nối MySQL và chưa thiết lập passcode lần đầu
      if (!getMysqlStatus()) {
        res.status(428).json({
          needsSetup: true,
          error: 'Chưa thiết lập mật khẩu nhân viên cho môi trường chạy thử.',
        });
        return;
      }
    }

    res.status(401).json({ error: 'Số điện thoại hoặc mật khẩu nhân viên không đúng.' });
  });

  // 1c-admin-auth. Admin authentication routes (server-signed HMAC Bearer token)
  app.get('/api/auth/admin-status', (_req, res) => {
    const hasAdminInStore = store.staffMembers.some(
      (s) => s.role === 'admin' && Boolean(s.passwordHash)
    );
    const configured = Boolean(
      process.env.ADMIN_PASSCODE?.trim() ||
        store.adminCredentialHash ||
        hasAdminInStore ||
        getMysqlStatus()
    );
    res.json({
      configured,
      mysqlConnected: getMysqlStatus(),
      adminPhone: '0915813465',
    });
  });

  app.post('/api/auth/admin-setup', (req, res) => {
    const body = req.body || {};
    const phone = String(body.phone || '').replace(/[\s.-]/g, '').trim();
    const password = String(body.password || '');

    if (process.env.ADMIN_PASSCODE?.trim() || store.adminCredentialHash) {
      res.status(409).json({
        error: 'Mật khẩu Quản trị viên đã được thiết lập trước đó.',
      });
      return;
    }

    if (phone !== '0915813465' || password.length < 6) {
      res.status(400).json({
        error: 'SĐT Quản trị phải là 0915813465 và mật khẩu tối thiểu 6 ký tự.',
      });
      return;
    }

    const hashed = hashPassword(password);
    store.adminCredentialHash = hashed;
    const admIdx = store.staffMembers.findIndex((s) => s.phone === '0915813465');
    if (admIdx >= 0) {
      store.staffMembers[admIdx] = {
        ...store.staffMembers[admIdx],
        passwordHash: hashed,
        role: 'admin',
        isActive: true,
      };
      void upsertStaffMysql(store.staffMembers[admIdx], hashed);
    }
    persistStore(store);

    const adminUser = {
      id: 'adm-01',
      name: 'Quản Trị Viên DAU',
      phone: '0915813465',
      role: 'admin' as const,
    };
    const token = createStaffToken(adminUser);
    res.status(201).json({ ok: true, user: adminUser, token });
  });

  app.post('/api/auth/admin-login', async (req, res) => {
    const body = req.body || {};
    const phone = String(body.phone || '').replace(/[\s.-]/g, '').trim();
    const password = String(body.password || '');

    if (!phone || !password) {
      res.status(400).json({ error: 'Vui lòng nhập số điện thoại và mật khẩu quản trị.' });
      return;
    }

    // 1. Kiểm tra qua MySQL (`staff` & `users`)
    const mysqlAdmin = await verifyAdminLoginMysql(phone, password);
    if (mysqlAdmin) {
      const token = createStaffToken(mysqlAdmin);
      res.json({ ok: true, user: mysqlAdmin, token });
      return;
    }

    // 2. Kiểm tra trong danh sách staffMembers nội bộ có role === 'admin'
    const matchedAdmin = store.staffMembers.find(
      (s) => s.phone.replace(/[\s.-]/g, '') === phone && s.role === 'admin'
    );
    if (matchedAdmin && matchedAdmin.passwordHash) {
      if (!matchedAdmin.isActive) {
        res.status(403).json({ error: 'Tài khoản quản trị này đang bị khóa.' });
        return;
      }
      if (verifyScryptSecret(password, matchedAdmin.passwordHash)) {
        const adminUser = {
          id: matchedAdmin.id,
          name: matchedAdmin.name,
          phone: matchedAdmin.phone,
          role: 'admin' as const,
        };
        const token = createStaffToken(adminUser);
        res.json({ ok: true, user: adminUser, token });
        return;
      }
      res.status(401).json({ error: 'Mật khẩu quản trị không chính xác.' });
      return;
    }

    // 3. Kiểm tra env ADMIN_PASSCODE
    const envAdminPass = process.env.ADMIN_PASSCODE?.trim();
    if (phone === '0915813465') {
      if (envAdminPass) {
        const a = Buffer.from(password);
        const b = Buffer.from(envAdminPass);
        if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
          const adminUser = {
            id: 'adm-01',
            name: 'Quản Trị Viên DAU',
            phone: '0915813465',
            role: 'admin' as const,
          };
          const token = createStaffToken(adminUser);
          res.json({ ok: true, user: adminUser, token });
          return;
        }
        res.status(401).json({ error: 'Mật khẩu quản trị không chính xác.' });
        return;
      }

      if (store.adminCredentialHash) {
        if (verifyScryptSecret(password, store.adminCredentialHash)) {
          const adminUser = {
            id: 'adm-01',
            name: 'Quản Trị Viên DAU',
            phone: '0915813465',
            role: 'admin' as const,
          };
          const token = createStaffToken(adminUser);
          res.json({ ok: true, user: adminUser, token });
          return;
        }
        res.status(401).json({ error: 'Mật khẩu quản trị không chính xác.' });
        return;
      }

      if (!getMysqlStatus()) {
        res.status(428).json({
          needsSetup: true,
          error: 'Chưa thiết lập mật khẩu Quản trị viên cho môi trường chạy thử.',
        });
        return;
      }
    }

    res.status(401).json({ error: 'Số điện thoại hoặc mật khẩu Quản trị viên không đúng.' });
  });

  // 1d. POST /api/orders - Tạo đơn hàng mới (status mặc định: 'pending', khởi tạo timeline, lưu promotion)
  app.post('/api/orders', (req, res) => {
    const incoming = req.body as Order;
    if (
      !incoming ||
      !incoming.id ||
      !Array.isArray(incoming.items) ||
      incoming.items.length === 0
    ) {
      res.status(400).json({ error: 'Dữ liệu đơn hàng không hợp lệ.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const initialTimeline: OrderTimelineEntry[] =
      Array.isArray(incoming.timeline) && incoming.timeline.length > 0
        ? incoming.timeline
        : [
            {
              status: 'pending',
              time: nowIso,
              message: 'Đơn hàng đã được tạo, chờ nhân viên xác nhận',
            },
          ];

    const normalizedOrder: Order = {
      ...incoming,
      promotionId: incoming.promotionId ?? null,
      promotionCode: incoming.promotionCode ?? null,
      stockDeducted: false,
      status: 'pending',
      statusLabel: ORDER_STATUS_META.pending.label,
      timeline: initialTimeline,
    };

    const exists = store.orders.some((o) => o.id === normalizedOrder.id);
    if (!exists) {
      store.orders = [normalizedOrder, ...store.orders];
      persistStore(store);
      void insertOrderMysql(normalizedOrder);
      console.log(
        `🔔 [THÔNG BÁO] Đơn hàng mới ${normalizedOrder.id} từ ${normalizedOrder.recipientName}`
      );
    }

    if (normalizedOrder.userId) {
      invalidateRecommendationCache(normalizedOrder.userId);
    }

    res.status(201).json({
      ok: true,
      orderId: normalizedOrder.id,
      order: normalizedOrder,
      totalOrders: store.orders.length,
    });
  });

  // 1e. GET /api/orders & GET /api/orders/:orderId - Tra cứu danh sách đơn và chi tiết + timeline realtime
  app.get('/api/orders', (_req, res) => {
    const enriched = store.orders.map((o) => ({
      ...o,
      timeline: ensureOrderTimeline(o),
    }));
    res.json({ orders: enriched, total: enriched.length });
  });

  app.get('/api/orders/:orderId', (req, res) => {
    const rawId = decodeURIComponent(String(req.params.orderId || '')).trim();
    const normalizedLookup = rawId.replace(/^#/, '').toLowerCase();
    const found = store.orders.find(
      (o) =>
        o.id.toLowerCase() === rawId.toLowerCase() ||
        o.id.replace(/^#/, '').toLowerCase() === normalizedLookup
    );
    if (!found) {
      res.status(404).json({ error: 'Không tìm thấy đơn hàng.' });
      return;
    }
    res.json({
      order: {
        ...found,
        timeline: ensureOrderTimeline(found),
      },
    });
  });

  // 1f. STAFF APIs: GET /api/staff/orders, GET /api/staff/notifications, PATCH /api/staff/orders/:orderId/status
  app.get('/api/staff/orders', requireStaffAuth, (req, res) => {
    const tab = String(req.query.tab || 'barista') === 'delivery' ? 'delivery' : 'barista';
    const matching = store.orders
      .filter((o) =>
        tab === 'barista' ? isBaristaStatus(o.status) : isDeliveryStatus(o.status)
      )
      .map((o) => ({
        ...o,
        timeline: ensureOrderTimeline(o),
      }));

    const baristaCount = store.orders.filter((o) => isBaristaStatus(o.status)).length;
    const deliveryCount = store.orders.filter((o) => isDeliveryStatus(o.status)).length;

    res.json({
      tab,
      orders: matching,
      counts: {
        barista: baristaCount,
        delivery: deliveryCount,
      },
    });
  });

  app.get('/api/staff/notifications', requireStaffAuth, (_req, res) => {
    const pending = store.orders.filter((o) => o.status === 'pending').length;
    const ready = store.orders.filter((o) => o.status === 'ready').length;
    const baristaCount = store.orders.filter((o) => isBaristaStatus(o.status)).length;
    const deliveryCount = store.orders.filter((o) => isDeliveryStatus(o.status)).length;
    res.json({
      pending,
      ready,
      total: pending + ready,
      baristaCount,
      deliveryCount,
    });
  });

  const ALLOWED_STAFF_STATUS_UPDATES = new Set<OrderStatus>([
    'confirmed',
    'preparing',
    'ready',
    'delivering',
    'arrived',
    'completed',
    'cancelled',
  ]);

  app.patch('/api/staff/orders/:orderId/status', requireStaffAuth, (req, res) => {
    const rawId = decodeURIComponent(String(req.params.orderId || '')).trim();
    const normalizedLookup = rawId.replace(/^#/, '').toLowerCase();
    const orderIdx = store.orders.findIndex(
      (o) =>
        o.id.toLowerCase() === rawId.toLowerCase() ||
        o.id.replace(/^#/, '').toLowerCase() === normalizedLookup
    );

    if (orderIdx < 0) {
      res.status(404).json({ error: 'Không tìm thấy đơn hàng cần cập nhật.' });
      return;
    }

    const body = req.body || {};
    const nextStatus = String(body.status || '').trim() as OrderStatus;
    if (!ALLOWED_STAFF_STATUS_UPDATES.has(nextStatus)) {
      res.status(400).json({ error: 'Trạng thái cập nhật không hợp lệ.' });
      return;
    }

    const staffSession = (req as Request & { staffSession?: StaffSessionPayload })
      .staffSession;
    const staffId = String(body.staffId || staffSession?.id || 'staff-001').trim();
    const staffName = String(
      body.staffName || staffSession?.name || 'Nhân viên DAU'
    ).trim();
    const note = typeof body.note === 'string' ? body.note.trim() : '';

    const currentOrder = store.orders[orderIdx];
    const currentTimeline = ensureOrderTimeline(currentOrder);
    const message = buildStatusTimelineMessage(nextStatus, staffName, note);
    const entry: OrderTimelineEntry = {
      status: nextStatus,
      time: new Date().toISOString(),
      message,
      staffName,
    };

    const nextTimeline = [...currentTimeline, entry];
    let updatedOrder: Order = {
      ...currentOrder,
      status: nextStatus,
      statusLabel: ORDER_STATUS_META[nextStatus]?.label || currentOrder.statusLabel,
      staffId,
      staffName,
      timeline: nextTimeline,
      ...(nextStatus === 'cancelled' && note ? { cancelReason: note } : {}),
    };

    // Tự động trừ tồn kho khi đơn hàng chuyển sang 'confirmed' (chống trừ lặp bằng stockDeducted)
    if (nextStatus === 'confirmed' && !currentOrder.stockDeducted) {
      updatedOrder = subtractStockForOrder(updatedOrder);
    }

    store.orders[orderIdx] = updatedOrder;

    // Khi hoàn thành đơn, đồng bộ log hành vi 'purchase' nếu chưa ghi nhận gần đây
    if (nextStatus === 'completed') {
      const actorId = updatedOrder.userId || updatedOrder.recipientPhone || 'guest';
      const nowIso = new Date().toISOString();
      const newPurchaseEvents: InteractionEvent[] = [];
      for (const item of updatedOrder.items) {
        const recentlyLogged = store.interactions.some(
          (ev) =>
            ev.user_id === actorId &&
            ev.product_id === item.productId &&
            ev.action === 'purchase' &&
            Date.now() - Date.parse(ev.timestamp) < 5 * 60 * 1000
        );
        if (!recentlyLogged) {
          const ev: InteractionEvent = {
            id: `int-staff-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            user_id: actorId,
            product_id: item.productId,
            action: 'purchase',
            source: 'menu',
            is_recommended: false,
            timestamp: nowIso,
          };
          newPurchaseEvents.push(ev);
          void insertInteractionMysql(ev);
        }
      }
      if (newPurchaseEvents.length > 0) {
        store.interactions = [...newPurchaseEvents, ...store.interactions].slice(0, 3000);
      }
    }

    persistStore(store);
    void updateOrderStatusMysql(
      updatedOrder.id,
      nextStatus,
      staffId,
      staffName,
      nextTimeline,
      {
        stockDeducted: updatedOrder.stockDeducted,
        cancelReason: updatedOrder.cancelReason,
      }
    );

    if (updatedOrder.userId) {
      invalidateRecommendationCache(updatedOrder.userId);
    }

    res.json({
      ok: true,
      order: updatedOrder,
      products: store.products,
    });
  });

  // =========================================================================
  // 1g. ADMIN DASHBOARD APIs (Nhóm 1 - 5, bảo vệ bằng requireAdminAuth)
  // =========================================================================

  // PUBLIC endpoint cho Checkout: lấy khuyến mãi đang hiệu lực trong [startDate, endDate]
  app.get('/api/admin/promotions/active', (_req, res) => {
    const now = Date.now();
    const active = store.promotions.filter((pr) => {
      if (!pr.isActive) return false;
      const start = Date.parse(pr.startDate);
      const end = Date.parse(pr.endDate);
      if (!Number.isNaN(start) && now < start) return false;
      if (!Number.isNaN(end) && now > end) return false;
      return true;
    });
    res.json({ promotions: active });
  });

  // --- NHÓM 1: QUẢN LÝ NHÂN VIÊN (/api/admin/staff) ---
  app.get('/api/admin/staff', requireAdminAuth, (_req, res) => {
    const staff = store.staffMembers.map(({ passwordHash: _ph, ...member }) => {
      const handledOrdersCount = store.orders.filter(
        (o) => o.staffId === member.id || (o.staffName && o.staffName === member.name)
      ).length;
      return {
        ...member,
        handledOrdersCount,
      };
    });
    res.json({ staff });
  });

  app.post('/api/admin/staff', requireAdminAuth, (req, res) => {
    const body = req.body || {};
    const name = String(body.name || '').trim();
    const phone = String(body.phone || '').replace(/[\s.-]/g, '').trim();
    const password = String(body.password || '');
    const role: StaffRole = body.role === 'admin' ? 'admin' : 'staff';

    if (name.length < 2 || !/^0\d{9}$/.test(phone) || password.length < 6) {
      res.status(400).json({
        error: 'Vui lòng nhập đầy đủ Tên, SĐT (10 chữ số bắt đầu bằng 0) và mật khẩu >= 6 ký tự.',
      });
      return;
    }

    if (store.staffMembers.some((s) => s.phone.replace(/[\s.-]/g, '') === phone)) {
      res.status(409).json({ error: 'Số điện thoại này đã tồn tại trong danh sách nhân viên.' });
      return;
    }

    const passwordHash = hashPassword(password);
    const created: StaffRecordInternal = {
      id: `stf-${Date.now().toString(36)}`,
      name,
      phone,
      role,
      isActive: true,
      createdAt: new Date().toISOString(),
      passwordHash,
    };

    store.staffMembers = [created, ...store.staffMembers];
    persistStore(store);
    const { passwordHash: _ph, ...publicMember } = created;
    void upsertStaffMysql(publicMember, passwordHash);
    auditAdminAction(req, 'CREATE_STAFF', created.id);

    res.status(201).json({
      ok: true,
      staff: { ...publicMember, handledOrdersCount: 0 },
    });
  });

  app.patch('/api/admin/staff/:id', requireAdminAuth, (req, res) => {
    const id = String(req.params.id || '').trim();
    const idx = store.staffMembers.findIndex((s) => s.id === id);
    if (idx < 0) {
      res.status(404).json({ error: 'Không tìm thấy nhân viên.' });
      return;
    }

    const body = req.body || {};
    const current = store.staffMembers[idx];
    const nextName =
      typeof body.name === 'string' && body.name.trim().length >= 2
        ? body.name.trim()
        : current.name;
    const nextPhone =
      typeof body.phone === 'string' && body.phone.trim()
        ? body.phone.replace(/[\s.-]/g, '').trim()
        : current.phone;

    if (!/^0\d{9}$/.test(nextPhone)) {
      res.status(400).json({ error: 'Số điện thoại không hợp lệ (10 chữ số).' });
      return;
    }
    if (
      store.staffMembers.some(
        (s) => s.id !== id && s.phone.replace(/[\s.-]/g, '') === nextPhone
      )
    ) {
      res.status(409).json({ error: 'Số điện thoại đã được sử dụng bởi nhân viên khác.' });
      return;
    }

    const nextRole: StaffRole =
      body.role === 'admin' || body.role === 'staff' ? body.role : current.role;
    const nextActive =
      typeof body.isActive === 'boolean' ? body.isActive : current.isActive;

    let nextHash = current.passwordHash;
    let newHashToPersist: string | undefined;
    if (typeof body.password === 'string' && body.password.length > 0) {
      if (body.password.length < 6) {
        res.status(400).json({ error: 'Mật khẩu mới phải có tối thiểu 6 ký tự.' });
        return;
      }
      nextHash = hashPassword(body.password);
      newHashToPersist = nextHash;
    }

    const updated: StaffRecordInternal = {
      ...current,
      name: nextName,
      phone: nextPhone,
      role: nextRole,
      isActive: nextActive,
      passwordHash: nextHash,
    };
    store.staffMembers[idx] = updated;
    persistStore(store);

    const { passwordHash: _ph, ...publicMember } = updated;
    void upsertStaffMysql(publicMember, newHashToPersist);
    auditAdminAction(req, 'UPDATE_STAFF', id);

    res.json({ ok: true, staff: publicMember });
  });

  app.delete('/api/admin/staff/:id', requireAdminAuth, (req, res) => {
    const id = String(req.params.id || '').trim();
    const session = (req as Request & { staffSession?: StaffSessionPayload }).staffSession;
    if (id === 'adm-01' || session?.id === id) {
      res.status(400).json({ error: 'Không thể xóa tài khoản Quản trị viên đang đăng nhập.' });
      return;
    }
    const idx = store.staffMembers.findIndex((s) => s.id === id);
    if (idx < 0) {
      res.status(404).json({ error: 'Không tìm thấy nhân viên.' });
      return;
    }
    store.staffMembers.splice(idx, 1);
    persistStore(store);
    void deleteStaffMysql(id);
    auditAdminAction(req, 'DELETE_STAFF', id);
    res.json({ ok: true, id });
  });

  app.patch('/api/admin/staff/:id/toggle', requireAdminAuth, (req, res) => {
    const id = String(req.params.id || '').trim();
    const session = (req as Request & { staffSession?: StaffSessionPayload }).staffSession;
    if (id === 'adm-01' || session?.id === id) {
      res.status(400).json({ error: 'Không thể tự khóa tài khoản Quản trị viên hiện tại.' });
      return;
    }
    const idx = store.staffMembers.findIndex((s) => s.id === id);
    if (idx < 0) {
      res.status(404).json({ error: 'Không tìm thấy nhân viên.' });
      return;
    }
    const nextActive = !store.staffMembers[idx].isActive;
    store.staffMembers[idx] = {
      ...store.staffMembers[idx],
      isActive: nextActive,
    };
    persistStore(store);
    const { passwordHash: _ph, ...publicMember } = store.staffMembers[idx];
    void upsertStaffMysql(publicMember);
    auditAdminAction(req, 'TOGGLE_STAFF', id);
    res.json({ ok: true, staff: publicMember });
  });

  // --- NHÓM 2: QUẢN LÝ SẢN PHẨM & KHO (/api/admin/products) ---
  app.get('/api/admin/products', requireAdminAuth, (_req, res) => {
    res.json({ products: store.products.map(normalizeProductStock) });
  });

  app.post('/api/admin/products', requireAdminAuth, (req, res) => {
    const body = req.body || {};
    const name = String(body.name || '').trim();
    const basePrice = Math.max(0, Math.round(Number(body.basePrice || 0)));
    const category = String(body.category || 'drinks') as ProductCategory;
    const image = String(body.image || PRODUCTS[0].image).trim();
    const stockQuantity = Math.max(0, Math.round(Number(body.stockQuantity ?? 30)));
    const stockUnit = String(body.stockUnit || getDefaultStockUnit(category)).trim() || 'ly';

    if (!name || basePrice < 1000) {
      res.status(400).json({ error: 'Tên sản phẩm và đơn giá (>= 1.000đ) là bắt buộc.' });
      return;
    }
    if (!isSafeImageUri(image)) {
      res.status(400).json({ error: 'Định dạng ảnh sản phẩm không hợp lệ.' });
      return;
    }

    const strength = Math.min(5, Math.max(1, Number(body.attributes?.strength ?? body.caffeineScore ?? 3))) as 1 | 2 | 3 | 4 | 5;
    const sweetness = Math.min(5, Math.max(1, Number(body.attributes?.sweetness ?? body.sweetnessLevel ?? 3))) as 1 | 2 | 3 | 4 | 5;
    const flavorProfile = String(body.attributes?.flavorProfile || body.subCategory || 'Trà trái cây');
    const hasCaffeine =
      typeof body.attributes?.hasCaffeine === 'boolean'
        ? body.attributes.hasCaffeine
        : strength > 1;

    const slugBase = name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const id = String(body.id || `${slugBase || 'sp'}-${Date.now().toString(36)}`);

    const created: Product = normalizeProductStock({
      id,
      slug: id,
      name,
      category,
      categoryLabel:
        category === 'drinks'
          ? 'Trà & Đồ uống'
          : category === 'pastries'
          ? 'Bánh ngọt'
          : category === 'tea-gifts'
          ? 'Trà khô & Quà tặng'
          : 'Phụ kiện',
      subCategory: String(body.subCategory || flavorProfile),
      basePrice,
      image: image || PRODUCTS[0].image,
      shortDesc: String(body.shortDesc || 'Hương vị thủ công tuyển chọn tại DAU Tea.'),
      description: String(body.description || body.shortDesc || 'Hương vị thủ công tuyển chọn tại DAU Tea.'),
      tags: Array.isArray(body.tags) ? body.tags : [flavorProfile],
      flavorTags: Array.isArray(body.flavorTags) ? body.flavorTags : [flavorProfile],
      caffeineScore: strength,
      sweetnessLevel: sweetness,
      sournessLevel: flavorProfile === 'Trái cây' ? 4 : 1,
      creaminessLevel: flavorProfile === 'Sữa hạt' ? 4 : 1,
      caffeineLevel: hasCaffeine ? (strength >= 4 ? 'high' : 'medium') : 'none',
      attributes: {
        strength,
        sweetness,
        flavorProfile: flavorProfile as NonNullable<Product['attributes']>['flavorProfile'],
        hasCaffeine,
      },
      isDrinkCustomizable: category === 'drinks',
      isBestSeller: Boolean(body.isBestSeller),
      isNewArrival: Boolean(body.isNewArrival ?? true),
      isOutOfStock: Boolean(body.isOutOfStock || stockQuantity <= 0),
      stockQuantity,
      stockUnit,
      rating: 4.9,
      reviewCount: 0,
      ingredients: body.ingredients ? String(body.ingredients) : undefined,
      origin: body.origin ? String(body.origin) : undefined,
    });

    store.products = [created, ...store.products];
    persistStore(store);
    void upsertProductMysql(created);
    invalidateRecommendationCache();
    auditAdminAction(req, 'CREATE_PRODUCT', created.id);

    res.status(201).json({ ok: true, product: created });
  });

  app.patch('/api/admin/products/:id', requireAdminAuth, (req, res) => {
    const id = String(req.params.id || '').trim();
    const idx = store.products.findIndex((p) => p.id === id);
    if (idx < 0) {
      res.status(404).json({ error: 'Không tìm thấy sản phẩm.' });
      return;
    }

    const body = req.body || {};
    const cur = store.products[idx];
    if (typeof body.image === 'string' && !isSafeImageUri(body.image)) {
      res.status(400).json({ error: 'Định dạng ảnh sản phẩm không hợp lệ.' });
      return;
    }

    const nextStock =
      typeof body.stockQuantity === 'number'
        ? Math.max(0, Math.round(body.stockQuantity))
        : cur.stockQuantity ?? 45;
    const nextCategory = (body.category || cur.category) as ProductCategory;
    const nextAttr = body.attributes
      ? {
          strength: Math.min(5, Math.max(1, Number(body.attributes.strength ?? 3))) as 1 | 2 | 3 | 4 | 5,
          sweetness: Math.min(5, Math.max(1, Number(body.attributes.sweetness ?? 3))) as 1 | 2 | 3 | 4 | 5,
          flavorProfile: body.attributes.flavorProfile || cur.attributes?.flavorProfile || 'Trà trái cây',
          hasCaffeine: Boolean(body.attributes.hasCaffeine),
        }
      : cur.attributes;

    const updated: Product = {
      ...cur,
      ...(typeof body.name === 'string' && body.name.trim() ? { name: body.name.trim() } : {}),
      ...(typeof body.basePrice === 'number' && body.basePrice >= 1000
        ? { basePrice: Math.round(body.basePrice) }
        : {}),
      category: nextCategory,
      categoryLabel:
        nextCategory === 'drinks'
          ? 'Trà & Đồ uống'
          : nextCategory === 'pastries'
          ? 'Bánh ngọt'
          : nextCategory === 'tea-gifts'
          ? 'Trà khô & Quà tặng'
          : 'Phụ kiện',
      ...(typeof body.subCategory === 'string' ? { subCategory: body.subCategory } : {}),
      ...(typeof body.shortDesc === 'string' ? { shortDesc: body.shortDesc } : {}),
      ...(typeof body.description === 'string' ? { description: body.description } : {}),
      ...(typeof body.image === 'string' && body.image.trim() ? { image: body.image.trim() } : {}),
      ...(typeof body.isBestSeller === 'boolean' ? { isBestSeller: body.isBestSeller } : {}),
      ...(typeof body.isNewArrival === 'boolean' ? { isNewArrival: body.isNewArrival } : {}),
      ...(typeof body.ingredients === 'string' ? { ingredients: body.ingredients } : {}),
      ...(typeof body.origin === 'string' ? { origin: body.origin } : {}),
      stockQuantity: nextStock,
      stockUnit: typeof body.stockUnit === 'string' && body.stockUnit.trim() ? body.stockUnit.trim() : cur.stockUnit || getDefaultStockUnit(nextCategory),
      isOutOfStock:
        typeof body.isOutOfStock === 'boolean'
          ? body.isOutOfStock || nextStock <= 0
          : nextStock <= 0,
      attributes: nextAttr,
      sweetnessLevel: nextAttr?.sweetness ?? cur.sweetnessLevel,
      caffeineScore: nextAttr?.strength ?? cur.caffeineScore,
      flavorTags: nextAttr?.flavorProfile ? [nextAttr.flavorProfile] : cur.flavorTags,
    };

    store.products[idx] = updated;
    persistStore(store);
    void upsertProductMysql(updated);
    invalidateRecommendationCache();
    auditAdminAction(req, 'UPDATE_PRODUCT', id);

    res.json({ ok: true, product: updated });
  });

  app.patch('/api/admin/products/:id/stock', requireAdminAuth, (req, res) => {
    const id = String(req.params.id || '').trim();
    const idx = store.products.findIndex((p) => p.id === id);
    if (idx < 0) {
      res.status(404).json({ error: 'Không tìm thấy sản phẩm.' });
      return;
    }

    const body = req.body || {};
    const action = String(body.action || 'set');
    const quantity = Math.max(0, Math.round(Number(body.quantity ?? 0)));
    const cur = store.products[idx];
    const currentStock = cur.stockQuantity ?? (cur.isOutOfStock ? 0 : 45);

    let nextStock = currentStock;
    if (action === 'add') nextStock = currentStock + quantity;
    else if (action === 'subtract') nextStock = Math.max(0, currentStock - quantity);
    else if (action === 'set') nextStock = quantity;
    else {
      res.status(400).json({ error: "action phải là 'add', 'subtract' hoặc 'set'." });
      return;
    }

    const nextOutOfStock = nextStock <= 0;
    const updated: Product = {
      ...cur,
      stockQuantity: nextStock,
      isOutOfStock: nextOutOfStock,
    };
    store.products[idx] = updated;
    persistStore(store);
    void updateProductStockMysql(id, nextStock, nextOutOfStock);
    invalidateRecommendationCache();
    auditAdminAction(req, `STOCK_${action.toUpperCase()}`, id);

    res.json({ ok: true, product: updated });
  });

  app.delete('/api/admin/products/:id', requireAdminAuth, (req, res) => {
    const id = String(req.params.id || '').trim();
    const idx = store.products.findIndex((p) => p.id === id);
    if (idx < 0) {
      res.status(404).json({ error: 'Không tìm thấy sản phẩm.' });
      return;
    }
    store.products.splice(idx, 1);
    persistStore(store);
    void deleteProductMysql(id);
    invalidateRecommendationCache();
    auditAdminAction(req, 'DELETE_PRODUCT', id);
    res.json({ ok: true, id });
  });

  // --- NHÓM 3: QUẢN LÝ KHUYẾN MÃI (/api/admin/promotions) ---
  app.get('/api/admin/promotions', requireAdminAuth, (_req, res) => {
    const promotions = store.promotions.map((pr) => {
      const usageCount = store.orders.filter(
        (o) =>
          o.status !== 'cancelled' &&
          (o.promotionId === pr.id ||
            (o.promotionCode && o.promotionCode.toUpperCase() === pr.code.toUpperCase()))
      ).length;
      return {
        ...pr,
        usageCount,
      };
    });
    res.json({ promotions });
  });

  app.post('/api/admin/promotions', requireAdminAuth, (req, res) => {
    const body = req.body || {};
    const name = String(body.name || '').trim();
    const code = String(body.code || '').trim().toUpperCase().replace(/\s+/g, '');
    const discountType: PromotionDiscountType =
      body.discountType === 'fixed' ? 'fixed' : 'percent';
    const discountValue = Math.max(1, Math.round(Number(body.discountValue || 0)));
    const minOrderValue = Math.max(0, Math.round(Number(body.minOrderValue || 0)));
    const maxDiscount =
      body.maxDiscount !== null && body.maxDiscount !== undefined && body.maxDiscount !== ''
        ? Math.max(0, Math.round(Number(body.maxDiscount)))
        : null;
    const startDate = String(body.startDate || '');
    const endDate = String(body.endDate || '');

    if (!name || !code || discountValue <= 0 || !startDate || !endDate) {
      res.status(400).json({ error: 'Vui lòng nhập đầy đủ tên, mã code, giá trị giảm và thời gian áp dụng.' });
      return;
    }
    if (discountType === 'percent' && discountValue > 100) {
      res.status(400).json({ error: 'Giảm giá theo % không thể vượt quá 100%.' });
      return;
    }
    if (store.promotions.some((p) => p.code.toUpperCase() === code)) {
      res.status(409).json({ error: `Mã khuyến mãi "${code}" đã tồn tại.` });
      return;
    }

    const created: PromotionRecord = {
      id: `promo-${Date.now().toString(36)}`,
      name,
      code,
      discountType,
      discountValue,
      minOrderValue,
      maxDiscount,
      startDate: new Date(startDate).toISOString(),
      endDate: new Date(endDate).toISOString(),
      isActive: typeof body.isActive === 'boolean' ? body.isActive : true,
      createdAt: new Date().toISOString(),
    };

    store.promotions = [created, ...store.promotions];
    persistStore(store);
    void upsertPromotionMysql(created);
    auditAdminAction(req, 'CREATE_PROMOTION', created.id);

    res.status(201).json({ ok: true, promotion: { ...created, usageCount: 0 } });
  });

  app.patch('/api/admin/promotions/:id', requireAdminAuth, (req, res) => {
    const id = String(req.params.id || '').trim();
    const idx = store.promotions.findIndex((p) => p.id === id);
    if (idx < 0) {
      res.status(404).json({ error: 'Không tìm thấy khuyến mãi.' });
      return;
    }

    const body = req.body || {};
    const cur = store.promotions[idx];
    const nextCode =
      typeof body.code === 'string' && body.code.trim()
        ? body.code.trim().toUpperCase().replace(/\s+/g, '')
        : cur.code;

    if (store.promotions.some((p) => p.id !== id && p.code.toUpperCase() === nextCode)) {
      res.status(409).json({ error: `Mã khuyến mãi "${nextCode}" đã tồn tại.` });
      return;
    }

    const updated: PromotionRecord = {
      ...cur,
      ...(typeof body.name === 'string' && body.name.trim() ? { name: body.name.trim() } : {}),
      code: nextCode,
      discountType:
        body.discountType === 'fixed' || body.discountType === 'percent'
          ? body.discountType
          : cur.discountType,
      discountValue:
        typeof body.discountValue === 'number' && body.discountValue > 0
          ? Math.round(body.discountValue)
          : cur.discountValue,
      minOrderValue:
        typeof body.minOrderValue === 'number' && body.minOrderValue >= 0
          ? Math.round(body.minOrderValue)
          : cur.minOrderValue,
      maxDiscount:
        body.maxDiscount === null
          ? null
          : typeof body.maxDiscount === 'number'
          ? Math.max(0, Math.round(body.maxDiscount))
          : cur.maxDiscount,
      startDate:
        typeof body.startDate === 'string' && body.startDate
          ? new Date(body.startDate).toISOString()
          : cur.startDate,
      endDate:
        typeof body.endDate === 'string' && body.endDate
          ? new Date(body.endDate).toISOString()
          : cur.endDate,
      isActive: typeof body.isActive === 'boolean' ? body.isActive : cur.isActive,
    };

    store.promotions[idx] = updated;
    persistStore(store);
    void upsertPromotionMysql(updated);
    auditAdminAction(req, 'UPDATE_PROMOTION', id);

    res.json({ ok: true, promotion: updated });
  });

  app.delete('/api/admin/promotions/:id', requireAdminAuth, (req, res) => {
    const id = String(req.params.id || '').trim();
    const idx = store.promotions.findIndex((p) => p.id === id);
    if (idx < 0) {
      res.status(404).json({ error: 'Không tìm thấy khuyến mãi.' });
      return;
    }
    store.promotions.splice(idx, 1);
    persistStore(store);
    void deletePromotionMysql(id);
    auditAdminAction(req, 'DELETE_PROMOTION', id);
    res.json({ ok: true, id });
  });

  // --- NHÓM 4: THỐNG KÊ & BIỂU ĐỒ (/api/admin/stats/*) ---
  const resolveOrderTimestamp = (order: Order): Date | null => {
    const fromLabel = parseOrderDate(order.date);
    if (fromLabel) return fromLabel;
    const firstTimeline = order.timeline?.[0]?.time;
    if (firstTimeline) {
      const dt = new Date(firstTimeline);
      if (!Number.isNaN(dt.getTime())) return dt;
    }
    return null;
  };

  const filterOrdersByStatsPeriod = (orders: Order[], period: StatsPeriod): Order[] => {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    const weekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6, 0, 0, 0, 0);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

    return orders.filter((o) => {
      const dt = resolveOrderTimestamp(o);
      if (!dt) return false;
      if (period === 'day') return dt >= todayStart && dt <= todayEnd;
      if (period === 'week') return dt >= weekStart && dt <= todayEnd;
      return dt >= monthStart && dt <= monthEnd;
    });
  };

  app.get('/api/admin/stats/overview', requireAdminAuth, (req, res) => {
    const rawPeriod = String(req.query.period || 'month');
    const period: StatsPeriod =
      rawPeriod === 'day' || rawPeriod === 'week' ? rawPeriod : 'month';

    const matched = filterOrdersByStatsPeriod(store.orders, period);
    const valid = matched.filter((o) => o.status !== 'cancelled');
    const totalRevenue = valid.reduce((sum, o) => sum + Number(o.total || 0), 0);
    const totalOrders = valid.length;
    const customerKeys = new Set(
      valid.map((o) => (o.recipientPhone || o.userId || o.recipientName).replace(/[\s.-]/g, ''))
    );
    const totalCustomers = customerKeys.size;
    const averageOrderValue = totalOrders > 0 ? Math.round(totalRevenue / totalOrders) : 0;

    const lowStockProducts = store.products
      .map(normalizeProductStock)
      .filter((p) => (p.stockQuantity ?? 0) <= 5)
      .sort((a, b) => (a.stockQuantity ?? 0) - (b.stockQuantity ?? 0))
      .map((p) => ({
        id: p.id,
        name: p.name,
        stockQuantity: p.stockQuantity ?? 0,
        stockUnit: p.stockUnit || getDefaultStockUnit(p.category),
        isOutOfStock: Boolean(p.isOutOfStock),
      }));

    res.json({
      period,
      totalRevenue,
      totalOrders,
      totalCustomers,
      averageOrderValue,
      lowStockProducts,
    });
  });

  app.get('/api/admin/stats/category-pie', requireAdminAuth, (req, res) => {
    const rawPeriod = String(req.query.period || 'month');
    const period: StatsPeriod =
      rawPeriod === 'day' || rawPeriod === 'week' ? rawPeriod : 'month';
    const valid = filterOrdersByStatsPeriod(store.orders, period).filter(
      (o) => o.status !== 'cancelled'
    );

    const prodMap = new Map(store.products.map((p) => [p.id, p]));
    const catTotals: Record<ProductCategory, { label: string; value: number; quantity: number }> = {
      drinks: { label: 'Trà & Đồ uống', value: 0, quantity: 0 },
      pastries: { label: 'Bánh ngọt', value: 0, quantity: 0 },
      'tea-gifts': { label: 'Trà khô & Quà tặng', value: 0, quantity: 0 },
      accessories: { label: 'Phụ kiện', value: 0, quantity: 0 },
    };

    for (const order of valid) {
      for (const item of order.items) {
        const prod = prodMap.get(item.productId);
        const cat: ProductCategory = prod?.category || 'drinks';
        const lineRevenue = Number(item.unitPrice || 0) * Number(item.quantity || 1);
        catTotals[cat].value += lineRevenue;
        catTotals[cat].quantity += Number(item.quantity || 1);
      }
    }

    const totalValue = Object.values(catTotals).reduce((s, c) => s + c.value, 0);
    const data = (Object.entries(catTotals) as Array<[ProductCategory, { label: string; value: number; quantity: number }]>)
      .filter(([, info]) => info.value > 0 || info.quantity > 0)
      .map(([categoryKey, info]) => ({
        category: info.label,
        categoryKey,
        value: info.value,
        quantity: info.quantity,
        percent: totalValue > 0 ? Math.round((info.value / totalValue) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.value - a.value);

    res.json({ period, totalValue, data });
  });

  app.get('/api/admin/stats/revenue-chart', requireAdminAuth, (req, res) => {
    const rawPeriod = String(req.query.period || 'month');
    const period: StatsPeriod =
      rawPeriod === 'day' || rawPeriod === 'week' ? rawPeriod : 'month';
    const valid = filterOrdersByStatsPeriod(store.orders, period).filter(
      (o) => o.status !== 'cancelled'
    );
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');

    if (period === 'day') {
      const slots = [
        { label: '08-10h', start: 0, end: 10 },
        { label: '10-12h', start: 10, end: 12 },
        { label: '12-14h', start: 12, end: 14 },
        { label: '14-16h', start: 14, end: 16 },
        { label: '16-18h', start: 16, end: 18 },
        { label: '18-20h', start: 18, end: 20 },
        { label: '20-23h', start: 20, end: 24 },
      ].map((s) => ({ ...s, revenue: 0, orders: 0 }));

      for (const ord of valid) {
        const dt = resolveOrderTimestamp(ord);
        if (!dt) continue;
        const hr = dt.getHours();
        const slot = slots.find((s) => hr >= s.start && hr < s.end) || slots[slots.length - 1];
        slot.revenue += Number(ord.total || 0);
        slot.orders += 1;
      }

      res.json({
        period,
        data: slots.map((s) => ({ date: s.label, revenue: s.revenue, orders: s.orders })),
      });
      return;
    }

    if (period === 'week') {
      const buckets: Array<{ key: string; date: string; revenue: number; orders: number }> = [];
      for (let offset = 6; offset >= 0; offset--) {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
        const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
        buckets.push({
          key,
          date: `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`,
          revenue: 0,
          orders: 0,
        });
      }
      const bucketMap = new Map(buckets.map((b) => [b.key, b]));
      for (const ord of valid) {
        const dt = resolveOrderTimestamp(ord);
        if (!dt) continue;
        const key = `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
        const target = bucketMap.get(key);
        if (target) {
          target.revenue += Number(ord.total || 0);
          target.orders += 1;
        }
      }
      res.json({
        period,
        data: buckets.map(({ date, revenue, orders }) => ({ date, revenue, orders })),
      });
      return;
    }

    // month: mỗi ngày trong tháng hiện tại cho tới hôm nay
    const daysSoFar = now.getDate();
    const monthBuckets: Array<{ day: number; date: string; revenue: number; orders: number }> = [];
    for (let day = 1; day <= daysSoFar; day++) {
      monthBuckets.push({
        day,
        date: `${pad(day)}/${pad(now.getMonth() + 1)}`,
        revenue: 0,
        orders: 0,
      });
    }
    const dayMap = new Map(monthBuckets.map((b) => [b.day, b]));
    for (const ord of valid) {
      const dt = resolveOrderTimestamp(ord);
      if (!dt) continue;
      const target = dayMap.get(dt.getDate());
      if (target) {
        target.revenue += Number(ord.total || 0);
        target.orders += 1;
      }
    }
    res.json({
      period,
      data: monthBuckets.map(({ date, revenue, orders }) => ({ date, revenue, orders })),
    });
  });

  app.get('/api/admin/stats/order-status', requireAdminAuth, (_req, res) => {
    const enriched = store.orders.map((o) => ({
      ...o,
      timeline: ensureOrderTimeline(o),
    }));

    const isScheduledOrder = (o: Order) =>
      o.status !== 'cancelled' &&
      o.status !== 'completed' &&
      o.status !== 'delivered' &&
      Boolean(o.deliverySpeedNote && o.deliverySpeedNote.toLowerCase().includes('đặt giao sau'));

    const incoming = enriched.filter(
      (o) => !isScheduledOrder(o) && (o.status === 'pending' || o.status === 'confirmed')
    );
    const preparing = enriched.filter(
      (o) => !isScheduledOrder(o) && (o.status === 'preparing' || o.status === 'ready')
    );
    const delivering = enriched.filter(
      (o) => !isScheduledOrder(o) && (o.status === 'delivering' || o.status === 'arrived')
    );
    const scheduled = enriched.filter(isScheduledOrder);

    res.json({
      pending: enriched.filter((o) => o.status === 'pending').length,
      confirmed: enriched.filter((o) => o.status === 'confirmed').length,
      preparing: enriched.filter((o) => o.status === 'preparing').length,
      ready: enriched.filter((o) => o.status === 'ready').length,
      delivering: enriched.filter((o) => o.status === 'delivering').length,
      arrived: enriched.filter((o) => o.status === 'arrived').length,
      completed: enriched.filter((o) => o.status === 'completed' || o.status === 'delivered').length,
      cancelled: enriched.filter((o) => o.status === 'cancelled').length,
      scheduled: scheduled.length,
      groups: {
        incoming: incoming.slice(0, 6),
        preparing: preparing.slice(0, 6),
        delivering: delivering.slice(0, 6),
        scheduled: scheduled.slice(0, 6),
      },
    });
  });

  // --- NHÓM 5: QUẢN LÝ ĐƠN HÀNG (/api/admin/orders) ---
  app.get('/api/admin/orders', requireAdminAuth, (req, res) => {
    const statusParam = String(req.query.status || 'all').trim();
    const searchParam = String(req.query.search || '').trim().toLowerCase();

    const filtered = store.orders
      .filter((o) => {
        if (statusParam !== 'all') {
          if (statusParam === 'completed') {
            if (o.status !== 'completed' && o.status !== 'delivered') return false;
          } else if (o.status !== statusParam) {
            return false;
          }
        }
        if (searchParam) {
          const hay = `${o.id} ${o.recipientName} ${o.recipientPhone} ${o.deliveryAddress}`.toLowerCase();
          if (!hay.includes(searchParam)) return false;
        }
        return true;
      })
      .map((o) => ({
        ...o,
        timeline: ensureOrderTimeline(o),
      }));

    res.json({ orders: filtered, total: filtered.length });
  });

  app.get('/api/admin/orders/:id', requireAdminAuth, (req, res) => {
    const rawId = decodeURIComponent(String(req.params.id || '')).trim();
    const normalizedLookup = rawId.replace(/^#/, '').toLowerCase();
    const found = store.orders.find(
      (o) =>
        o.id.toLowerCase() === rawId.toLowerCase() ||
        o.id.replace(/^#/, '').toLowerCase() === normalizedLookup
    );
    if (!found) {
      res.status(404).json({ error: 'Không tìm thấy đơn hàng.' });
      return;
    }
    res.json({
      order: {
        ...found,
        timeline: ensureOrderTimeline(found),
      },
    });
  });

  app.patch('/api/admin/orders/:id/cancel', requireAdminAuth, (req, res) => {
    const rawId = decodeURIComponent(String(req.params.id || '')).trim();
    const normalizedLookup = rawId.replace(/^#/, '').toLowerCase();
    const orderIdx = store.orders.findIndex(
      (o) =>
        o.id.toLowerCase() === rawId.toLowerCase() ||
        o.id.replace(/^#/, '').toLowerCase() === normalizedLookup
    );
    if (orderIdx < 0) {
      res.status(404).json({ error: 'Không tìm thấy đơn hàng cần hủy.' });
      return;
    }

    const reason = String(req.body?.reason || '').trim() || 'Quản trị viên hủy đơn';
    const currentOrder = store.orders[orderIdx];
    const adminSession = (req as Request & { staffSession?: StaffSessionPayload }).staffSession;
    const actorName = adminSession?.name || 'Quản Trị Viên DAU';
    const actorId = adminSession?.id || 'adm-01';

    const nextTimeline = [
      ...ensureOrderTimeline(currentOrder),
      {
        status: 'cancelled' as OrderStatus,
        time: new Date().toISOString(),
        message: `Admin đã hủy đơn — Lý do: ${reason}`,
        staffName: actorName,
      },
    ];

    const updatedOrder: Order = {
      ...currentOrder,
      status: 'cancelled',
      statusLabel: ORDER_STATUS_META.cancelled.label,
      cancelReason: reason,
      timeline: nextTimeline,
    };

    store.orders[orderIdx] = updatedOrder;
    persistStore(store);
    void updateOrderStatusMysql(
      updatedOrder.id,
      'cancelled',
      currentOrder.staffId || actorId,
      currentOrder.staffName || actorName,
      nextTimeline,
      { cancelReason: reason }
    );
    auditAdminAction(req, 'CANCEL_ORDER', updatedOrder.id);

    res.json({ ok: true, order: updatedOrder });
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

  // Lấy danh sách sản phẩm hiện tại (bao gồm stockQuantity / isOutOfStock mới nhất từ server)
  app.get('/api/products', (_req, res) => {
    res.json({ products: store.products.map(normalizeProductStock) });
  });

  // Đồng bộ catalog sản phẩm, đơn hàng và danh sách/hồ sơ người dùng lên Backend (giữ trạng thái đơn & tồn kho server làm chuẩn)
  app.post('/api/recommend/sync', (req, res) => {
    const body = req.body || {};
    if (Array.isArray(body.products) && body.products.length > 0) {
      const serverProdMap = new Map(store.products.map((p) => [p.id, p]));
      for (const incomingProd of body.products as Product[]) {
        if (!incomingProd || !incomingProd.id) continue;
        if (!serverProdMap.has(incomingProd.id)) {
          serverProdMap.set(incomingProd.id, normalizeProductStock(incomingProd));
        }
      }
      store.products = Array.from(serverProdMap.values());
    }
    if (Array.isArray(body.orders) && body.orders.length > 0) {
      const serverOrderMap = new Map(store.orders.map((o) => [o.id, o]));
      for (const incomingOrd of body.orders as Order[]) {
        if (!incomingOrd || !incomingOrd.id) continue;
        if (!serverOrderMap.has(incomingOrd.id)) {
          serverOrderMap.set(incomingOrd.id, incomingOrd);
        }
      }
      store.orders = Array.from(serverOrderMap.values());
    }
    if (Array.isArray(body.users) && body.users.length > 0) {
      const serverUserMap = new Map(store.users.map((u) => [u.id, u]));
      for (const u of body.users as ManagedCustomerRecord[]) {
        if (!u || !u.id) continue;
        const prev = serverUserMap.get(u.id);
        serverUserMap.set(u.id, prev ? { ...prev, ...u } : u);
      }
      store.users = Array.from(serverUserMap.values());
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
      store.products,
      Array.isArray(body.users) ? body.users : undefined,
      body.activeUser
    );
    invalidateRecommendationCache();
    res.json({ ok: true });
  });

  // 4. GET /api/recommend/home - Xử lý toàn bộ Gợi ý Trang chủ (Context-Aware + Cache TTL 5 phút + Pagination + Cold-Start Fallback)
  app.get('/api/recommend/home', (req, res) => {
    try {
      const reqStart = performance.now();
      const timeContext = getTimeContext(new Date());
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
          : matchedCustomer?.tasteTags ||
            (matchedCustomer ? [] : isMember && userId === 'cus-01' ? INITIAL_USER_PROFILE.tasteTags : []);

      const resolvedPrefs =
        parsedPrefs ||
        matchedCustomer?.tastePreferences ||
        (matchedCustomer
          ? undefined
          : isMember && userId === 'cus-01'
          ? INITIAL_USER_PROFILE.tastePreferences
          : undefined);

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

      const userSwipeLikesCount = store.interactions.filter(
        (ev) => ev.user_id === actorId && ev.action === 'like'
      ).length;

      const isColdStartSkip =
        isMember &&
        !targetUser.tastePreferences &&
        targetUser.tasteTags.length === 0 &&
        userOrders.length === 0 &&
        userSwipeLikesCount < 5;

      const cacheKey = `${actorId}|${isMember}|${timeContext.period}|${targetUser.tasteTags.join(
        ','
      )}|${JSON.stringify(targetUser.tastePreferences || {})}|${limit}|${offset}|${isColdStartSkip}`;

      const cachedEntry = recommendationCache.get(cacheKey);
      if (cachedEntry && cachedEntry.expiry > Date.now()) {
        const responseTimeMs = Math.round((performance.now() - reqStart) * 100) / 100;
        res.json({
          ...cachedEntry.data,
          timeContext,
          cached: true,
          responseTimeMs,
        });
        return;
      }

      const activeProducts = store.products.filter((p) => !p.isOutOfStock);

      // Dữ liệu Guest: Best-seller (ưu tiên nhẹ các món hợp khung giờ), Món mới & 4 món Khám phá đa dạng hương vị
      const bestSellers = [...activeProducts]
        .filter((p) => p.isBestSeller)
        .sort(
          (a, b) =>
            Number(matchesTimeContextProduct(b, timeContext.period)) -
            Number(matchesTimeContextProduct(a, timeContext.period))
        )
        .slice(0, 4);
      const newArrivals = activeProducts.filter((p) => p.isNewArrival).slice(0, 4);
      const sessionInteractions = store.interactions.filter((ev) => ev.user_id === actorId);
      const guestDiverseFlavors = getGuestHomeRecommendations(
        activeProducts,
        sessionInteractions,
        store.orders,
        store.settings
      );

      // Dữ liệu Member: Món quen từ đơn hàng + Khuyến nghị Hybrid (có boost theo timeContext) hoặc Cold Start Fallback theo Khung giờ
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
          ).sort(
            (a, b) =>
              Number(matchesTimeContextProduct(b.product, timeContext.period)) -
                Number(matchesTimeContextProduct(a.product, timeContext.period)) ||
              b.hybridScore - a.hybridScore
          )
        : rankProductsForUser(
            activeProducts,
            targetUser,
            userOrders,
            store.orders,
            store.settings,
            store.interactions,
            {
              excludeProductIdsForDiversity: purchasedIds,
              timePeriod: timeContext.period,
            }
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
          timeContextMatch: Boolean(
            r.timeContextMatch ?? matchesTimeContextProduct(r.product, timeContext.period)
          ),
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
        timeContextMatch: Boolean(
          r.timeContextMatch ?? matchesTimeContextProduct(r.product, timeContext.period)
        ),
      }));

      const payload = {
        actorId,
        isMember,
        timeContext,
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
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Lỗi máy chủ khi tải gợi ý trang chủ.',
      });
    }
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

  // 6. GET /api/recommend/menu (và alias /api/menu/recommendations) - Gợi ý thông minh theo Thời gian thực cho Thực đơn
  const buildDynamicMenuReasonLine = (
    product: Product,
    period: TimeContextPeriod,
    idx: number
  ): string => {
    const attr = getProductAttributes(product);
    const nameLower = product.name.toLowerCase();
    const sweet = product.sweetnessLevel ?? attr.sweetness;
    const sour = product.sournessLevel ?? (attr.flavorProfile === 'Trái cây' ? 4 : 1);

    const periodPhrase =
      period === 'morning'
        ? 'khởi đầu ngày mới hứng khởi'
        : period === 'afternoon'
        ? 'giải nhiệt giữa trưa nắng'
        : period === 'evening'
        ? 'buổi chiều thư thái'
        : 'buổi tối nhẹ nhàng';

    const candidates: string[] = [];

    if (product.category === 'pastries' || attr.flavorProfile === 'Bánh ngọt') {
      if (nameLower.includes('flan') || nameLower.includes('tiramisu')) {
        candidates.push(
          `Kết cấu mềm mịn tan nhẹ, nâng niu vị giác cho ${periodPhrase}`,
          `Vị béo dịu thanh tao, lý tưởng để nhâm nhi chậm rãi lúc này`,
          `Ngọt thanh vừa vặn, cân bằng trọn vẹn khi dùng kèm trà mộc`
        );
      } else {
        candidates.push(
          `Chút ngọt ngào giòn xốp để nạp lại năng lượng cho ${periodPhrase}`,
          `Bánh mộc nướng mới ít ngọt, tròn vị khi nhâm nhi cùng tách trà`,
          `Hương bơ thơm dịu tự nhiên, tiếp thêm cảm hứng cho ${periodPhrase}`
        );
      }
    } else if (attr.flavorProfile === 'Trái cây' || sour >= 3) {
      candidates.push(
        `Vị chua thanh nhẹ nhàng giúp đánh thức vị giác trong ${periodPhrase}`,
        `Cốt trà ủ lạnh hòa quyện trái cây chín mọng mát lành, thanh dịu`,
        `Hậu vị tươi mát tự nhiên, cực hợp để làm mới tinh thần lúc này`
      );
    } else if (!attr.hasCaffeine || attr.flavorProfile === 'Thảo mộc') {
      candidates.push(
        `Thả lỏng tâm trí với hương thơm thảo mộc dịu êm, không caffeine`,
        `Êm dịu cho giấc ngủ và dạ dày, lý tưởng cho ${periodPhrase}`,
        `Vị thanh lành tự nhiên từ hoa mộc và hạt rang giúp cân bằng cơ thể`
      );
    } else if (attr.flavorProfile === 'Cà phê') {
      candidates.push(
        `Hương rang mộc Cầu Đất đậm đà giúp tỉnh táo tinh thần suốt ${periodPhrase}`,
        `Chiết xuất chậm giữ trọn hậu ngọt tự nhiên, không gắt cổ`,
        `Cân bằng tinh tế giữa vị đắng nhẹ và lớp kem sánh mịn`
      );
    } else if (
      attr.flavorProfile === 'Sữa hạt' ||
      attr.flavorProfile === 'Cacao & Matcha' ||
      nameLower.includes('sữa')
    ) {
      candidates.push(
        `Vị trà hòa sữa thanh béo cân bằng, không ngấy cho ${periodPhrase}`,
        `Sữa hạt dịu nhẹ quyện cùng hương trà mộc, êm ái và giàu chiều sâu`,
        `Lựa chọn chiều chuộng vị giác với độ ngọt dịu ${sweet <= 2 ? 'thanh nhẹ' : 'vừa vặn'}`
      );
    } else {
      candidates.push(
        `Nốt trà cao nguyên thanh khiết, hậu ngọt sâu lắng cho ${periodPhrase}`,
        `Ủ lạnh chậm rãi để giữ trọn hương thơm nguyên bản của lá trà`,
        `Thanh tao, ít ngọt và dễ chịu cho khoảnh khắc sống chậm`
      );
    }

    const seed =
      product.id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0) + idx;
    return candidates[seed % candidates.length];
  };

  const handleMenuRecommendRequest = (req: Request, res: Response) => {
    try {
      const reqStart = performance.now();
      const timeContext = getTimeContext(new Date());
      const userId = String(req.query.userId || '').trim();
      const sessionId = String(req.query.sessionId || '').trim();
      const type = String(req.query.type || 'primary').trim() === 'similar' ? 'similar' : 'primary';

      const isMember = Boolean(userId && !userId.startsWith('dau_sess_'));
      const actorId = isMember ? userId : sessionId || 'dau_sess_anonymous';

      const matchedCustomer = isMember
        ? store.users.find((c) => c.id === userId)
        : undefined;
      const seededCustomer = isMember
        ? INITIAL_MANAGED_CUSTOMERS.find((c) => c.id === userId)
        : undefined;

      const resolvedTags = Array.isArray(matchedCustomer?.tasteTags)
        ? matchedCustomer.tasteTags
        : seededCustomer?.tasteTags || (userId === 'cus-01' ? INITIAL_USER_PROFILE.tasteTags : []);
      const resolvedPrefs =
        matchedCustomer?.tastePreferences !== undefined
          ? matchedCustomer.tastePreferences
          : Array.isArray(matchedCustomer?.tasteTags) && matchedCustomer.tasteTags.length === 0
          ? undefined
          : seededCustomer?.tastePreferences ||
            (userId === 'cus-01' ? INITIAL_USER_PROFILE.tastePreferences : undefined);

      const cacheKey = `${actorId}|menu_rec|${timeContext.period}|${type}|${isMember}|${resolvedTags.join(
        ','
      )}|${JSON.stringify(resolvedPrefs || {})}`;
      const cachedEntry = recommendationCache.get(cacheKey);
      if (cachedEntry && cachedEntry.expiry > Date.now()) {
        const responseTimeMs = Math.round((performance.now() - reqStart) * 100) / 100;
        res.json({
          ...cachedEntry.data,
          timeContext,
          cached: true,
          responseTimeMs,
        });
        return;
      }

      const activeProducts = store.products.filter((p) => !p.isOutOfStock);

      if (!isMember) {
        if (type === 'similar') {
          res.json({
            actorId,
            isMember: false,
            mode: 'guest_hidden',
            timeContext,
            items: [],
            cached: false,
            responseTimeMs: Math.round((performance.now() - reqStart) * 100) / 100,
          });
          return;
        }

        const bestsellerCounts = new Map<string, number>();
        for (const p of activeProducts) {
          const ctxBoost = matchesTimeContextProduct(p, timeContext.period) ? 65 : 0;
          bestsellerCounts.set(
            p.id,
            (p.isBestSeller ? 100 : 0) + (p.reviewCount || 0) * 0.25 + ctxBoost
          );
        }
        for (const ord of store.orders) {
          if (ord.status === 'cancelled') continue;
          for (const it of ord.items) {
            bestsellerCounts.set(
              it.productId,
              (bestsellerCounts.get(it.productId) || 0) + it.quantity * 5
            );
          }
        }

        // Sắp xếp các món phù hợp khung giờ lên đầu, sau đó theo điểm bán chạy
        const guestBestSellers = [...activeProducts]
          .filter((p) => p.category === 'drinks' || p.category === 'pastries')
          .sort((a, b) => {
            const aMatch = Number(matchesTimeContextProduct(a, timeContext.period));
            const bMatch = Number(matchesTimeContextProduct(b, timeContext.period));
            if (bMatch !== aMatch) return bMatch - aMatch;
            return (bestsellerCounts.get(b.id) || 0) - (bestsellerCounts.get(a.id) || 0);
          })
          .slice(0, 5)
          .map((product, idx) => {
            return {
              product,
              matchPercent: undefined,
              dynamicTag: product.isBestSeller
                ? 'Bestseller'
                : product.isNewArrival
                ? 'Món mới'
                : undefined,
              reasonLine: buildDynamicMenuReasonLine(product, timeContext.period, idx),
            };
          });

        const payload = {
          actorId,
          isMember: false,
          mode: 'guest_bestseller',
          timeContext,
          items: guestBestSellers,
        };
        recommendationCache.set(cacheKey, {
          data: payload,
          expiry: Date.now() + CACHE_TTL_MS,
        });
        res.json({
          ...payload,
          cached: false,
          responseTimeMs: Math.round((performance.now() - reqStart) * 100) / 100,
        });
        return;
      }

      const targetUser: UserProfile = {
        ...INITIAL_USER_PROFILE,
        id: actorId,
        isSignedIn: true,
        name: matchedCustomer?.name || INITIAL_USER_PROFILE.name,
        tasteTags: resolvedTags,
        tastePreferences: resolvedPrefs,
      };

      const userOrders = store.orders.filter(
        (o) =>
          o.status !== 'cancelled' &&
          (o.userId === userId || (matchedCustomer && o.userId === matchedCustomer.id))
      );

      const purchasedMap = new Map<string, number>();
      userOrders.forEach((order) => {
        order.items.forEach((item) => {
          purchasedMap.set(item.productId, (purchasedMap.get(item.productId) || 0) + item.quantity);
        });
      });
      const purchasedIds = new Set(purchasedMap.keys());

      const userSwipeLikesCount = store.interactions.filter(
        (ev) => ev.user_id === actorId && ev.action === 'like'
      ).length;

      const isColdStartSkip =
        !targetUser.tastePreferences &&
        targetUser.tasteTags.length === 0 &&
        userOrders.length === 0 &&
        userSwipeLikesCount < 5;

      const ranked = isColdStartSkip
        ? getColdStartFallbackRecommendations(
            activeProducts,
            store.orders,
            store.interactions,
            new Date(),
            12
          )
        : rankProductsForUser(
            activeProducts,
            targetUser,
            userOrders,
            store.orders,
            store.settings,
            store.interactions,
            {
              excludeProductIdsForDiversity: purchasedIds,
              timePeriod: timeContext.period,
            }
          );

      if (type === 'similar') {
        let seedProductId = '';
        if (purchasedMap.size > 0) {
          seedProductId = Array.from(purchasedMap.entries()).sort((a, b) => b[1] - a[1])[0][0];
        }
        if (!seedProductId) {
          const recentInteraction = store.interactions.find(
            (ev) =>
              ev.user_id === actorId &&
              ev.action !== 'dislike' &&
              activeProducts.some((p) => p.id === ev.product_id)
          );
          if (recentInteraction) {
            seedProductId = recentInteraction.product_id;
          }
        }
        const anchorProduct =
          activeProducts.find((p) => p.id === seedProductId) ||
          ranked[0]?.product ||
          activeProducts[0];

        const similarList = anchorProduct
          ? getSimilarProductsByAlgorithm(
              anchorProduct,
              activeProducts,
              store.orders,
              store.settings,
              10,
              store.interactions
            )
          : [];

        const pickedIds = new Set<string>();
        const exploreItems: Array<{
          product: Product;
          matchPercent: number;
          dynamicTag: string;
          reasonLine: string;
        }> = [];

        for (const item of similarList) {
          if (exploreItems.length >= 4) break;
          if (purchasedIds.has(item.product.id) || pickedIds.has(item.product.id)) continue;
          pickedIds.add(item.product.id);
          exploreItems.push({
            product: item.product,
            matchPercent: item.matchPercent,
            dynamicTag: item.matchPercent >= 82 ? `Hợp gu ${item.matchPercent}%` : 'Khám phá mới',
            reasonLine: item.reasonLine,
          });
        }

        if (exploreItems.length < 4) {
          for (const item of ranked) {
            if (exploreItems.length >= 4) break;
            if (
              pickedIds.has(item.product.id) ||
              item.product.id === anchorProduct?.id ||
              (item.product.category !== 'drinks' && item.product.category !== 'pastries')
            ) {
              continue;
            }
            pickedIds.add(item.product.id);
            exploreItems.push({
              product: item.product,
              matchPercent: item.matchPercent,
              dynamicTag: 'Khám phá mới',
              reasonLine: item.reasonLine,
            });
          }
        }

        const payload = {
          actorId,
          isMember: true,
          mode: 'member_similar',
          timeContext,
          userName: targetUser.name,
          anchorProductName: anchorProduct?.name,
          items: exploreItems,
        };
        recommendationCache.set(cacheKey, {
          data: payload,
          expiry: Date.now() + CACHE_TTL_MS,
        });
        res.json({
          ...payload,
          cached: false,
          responseTimeMs: Math.round((performance.now() - reqStart) * 100) / 100,
        });
        return;
      }

      const primaryPool = ranked.filter(
        (r) => r.product.category === 'drinks' || r.product.category === 'pastries'
      );
      const sourcePool = [...(primaryPool.length >= 4 ? primaryPool : ranked)].sort((a, b) => {
        const aCtx = Number(
          a.timeContextMatch ?? matchesTimeContextProduct(a.product, timeContext.period)
        );
        const bCtx = Number(
          b.timeContextMatch ?? matchesTimeContextProduct(b.product, timeContext.period)
        );
        if (bCtx !== aCtx) return bCtx - aCtx;
        return b.hybridScore - a.hybridScore;
      });

      const primaryItems = sourcePool.slice(0, 5).map((r, idx) => ({
        product: r.product,
        matchPercent: r.matchPercent,
        dynamicTag: isColdStartSkip
          ? r.product.isBestSeller
            ? 'Bestseller'
            : 'Khám phá mới'
          : `Hợp gu ${r.matchPercent}%`,
        reasonLine: isColdStartSkip
          ? buildDynamicMenuReasonLine(r.product, timeContext.period, idx)
          : r.reasonLine,
      }));

      const payload = {
        actorId,
        isMember: true,
        mode: isColdStartSkip ? 'member_cold_start' : 'member_taste',
        timeContext,
        userName: targetUser.name,
        items: primaryItems,
      };
      recommendationCache.set(cacheKey, {
        data: payload,
        expiry: Date.now() + CACHE_TTL_MS,
      });
      res.json({
        ...payload,
        cached: false,
        responseTimeMs: Math.round((performance.now() - reqStart) * 100) / 100,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Lỗi máy chủ khi tải gợi ý thực đơn.',
      });
    }
  };

  app.get('/api/recommend/menu', handleMenuRecommendRequest);
  app.get('/api/menu/recommendations', handleMenuRecommendRequest);

  // 7. GET /api/recommend/cross-sell/:productId - Gợi ý mua kèm từ order_items (MySQL + Fallback thông minh)
  app.get('/api/recommend/cross-sell/:productId', async (req, res) => {
    try {
      const productId = String(req.params.productId || '').trim();
      const limit = Math.min(6, Math.max(1, Number(req.query.limit) || 3));
      const target = store.products.find((p) => p.id === productId);
      if (!target) {
        res.status(404).json({ error: 'Không tìm thấy sản phẩm' });
        return;
      }

      const activeProducts = store.products.filter(
        (p) => !p.isOutOfStock && p.id !== productId
      );
      const pickedIds = new Set<string>();
      const results: Array<{
        product: Product;
        pairCount: number;
        isFallback: boolean;
        reason: string;
      }> = [];

      // 7a. Truy vấn bảng order_items trong MySQL bằng prepared statement (nếu đang kết nối)
      const mysqlPairs = await queryCrossSellProductsMysql(productId, limit);
      for (const row of mysqlPairs) {
        if (results.length >= limit) break;
        const prod = activeProducts.find((p) => p.id === row.productId);
        if (!prod || pickedIds.has(prod.id)) continue;
        pickedIds.add(prod.id);
        results.push({
          product: prod,
          pairCount: row.pairCount,
          isFallback: false,
          reason: `Thường được đặt chung (${row.pairCount} đơn)`,
        });
      }

      // 7b. Bổ sung từ bộ nhớ đơn hàng in-memory (khi chạy offline JSON fallback hoặc dữ liệu mới)
      if (results.length < limit) {
        const freqMap = new Map<string, number>();
        for (const ord of store.orders) {
          if (ord.status === 'cancelled') continue;
          const pids = Array.from(new Set(ord.items.map((it) => it.productId)));
          if (!pids.includes(productId)) continue;
          for (const otherId of pids) {
            if (otherId === productId) continue;
            freqMap.set(otherId, (freqMap.get(otherId) || 0) + 1);
          }
        }

        const sortedMem = Array.from(freqMap.entries()).sort((a, b) => b[1] - a[1]);
        for (const [otherId, freq] of sortedMem) {
          if (results.length >= limit) break;
          if (pickedIds.has(otherId)) continue;
          const prod = activeProducts.find((p) => p.id === otherId);
          if (!prod) continue;
          pickedIds.add(prod.id);
          results.push({
            product: prod,
            pairCount: freq,
            isFallback: false,
            reason: `Khách thường mua chung (${freq} lần)`,
          });
        }
      }

      // 7c. Fallback thông minh nếu dữ liệu order_items chưa đủ:
      // Ưu tiên pairings trực tiếp -> Trà đi kèm Bánh ngọt -> Cùng category
      if (results.length < limit) {
        const pairingCandidates = (target.pairings || [])
          .map((pid) => activeProducts.find((p) => p.id === pid))
          .filter((p): p is Product => Boolean(p));

        const complementaryCategory =
          target.category === 'drinks'
            ? activeProducts.filter((p) => p.category === 'pastries')
            : target.category === 'pastries'
            ? activeProducts.filter((p) => p.category === 'drinks')
            : [];

        const sameCategory = activeProducts
          .filter((p) => p.category === target.category)
          .sort(
            (a, b) =>
              Number(Boolean(b.isBestSeller)) - Number(Boolean(a.isBestSeller)) ||
              b.rating - a.rating
          );

        const fallbackPool = [
          ...pairingCandidates,
          ...complementaryCategory,
          ...sameCategory,
          ...activeProducts,
        ];

        for (const cand of fallbackPool) {
          if (results.length >= limit) break;
          if (pickedIds.has(cand.id)) continue;
          pickedIds.add(cand.id);
          results.push({
            product: cand,
            pairCount: 0,
            isFallback: true,
            reason:
              cand.category === 'pastries' && target.category === 'drinks'
                ? 'Bánh thủ công dùng kèm hoàn hảo với trà'
                : cand.category === 'drinks' && target.category === 'pastries'
                ? 'Thức uống cân bằng vị bánh ngọt'
                : 'Cùng danh mục được yêu thích',
          });
        }
      }

      res.json({
        productId,
        items: results.slice(0, limit),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Lỗi máy chủ khi tải gợi ý mua kèm.',
      });
    }
  });

  // 8. GET /api/recommend/swipe-deck - Lấy bộ thẻ vuốt đa dạng tương phản để giải quyết Cold Start
  app.get('/api/recommend/swipe-deck', async (req, res) => {
    try {
      const limit = Math.min(20, Math.max(1, Number(req.query.limit) || 10));
      const userId = String(req.query.userId || '').trim();
      const sessionId = String(req.query.sessionId || '').trim();
      const actorId = userId && !userId.startsWith('dau_sess_') ? userId : sessionId || '';

      const interactedIds = new Set<string>();
      if (actorId) {
        store.interactions.forEach((ev) => {
          if (ev.user_id === actorId && (ev.action === 'like' || ev.action === 'dislike')) {
            interactedIds.add(ev.product_id);
          }
        });
        const mysqlIds = await querySwipeInteractedIdsMysql(actorId);
        mysqlIds.forEach((id) => interactedIds.add(id));
      }

      const activePool = store.products.filter(
        (p) => !p.isOutOfStock && (p.category === 'drinks' || p.category === 'pastries')
      );
      const freshPool = activePool.filter((p) => !interactedIds.has(p.id));
      const sourcePool = freshPool.length >= Math.min(6, limit) ? freshPool : activePool;

      // Sắp xếp xen kẽ các nhóm vị giác tương phản: Ngọt / Ít ngọt / Đậm Caffeine / Thảo mộc / Trái cây / Bánh
      const enriched = sourcePool.map((p) => {
        const attr = getProductAttributes(p);
        const sweet = p.sweetnessLevel ?? attr.sweetness;
        const strength = p.caffeineScore ?? attr.strength;
        return { p, attr, sweet, strength };
      });

      const pickBucket = (predicate: (x: (typeof enriched)[number]) => boolean) =>
        enriched.filter(predicate).sort(() => Math.random() - 0.5);

      const buckets = [
        pickBucket((x) => x.attr.flavorProfile === 'Trái cây'),
        pickBucket((x) => x.attr.flavorProfile === 'Cà phê' || x.strength >= 4),
        pickBucket((x) => !x.attr.hasCaffeine || x.attr.flavorProfile === 'Thảo mộc'),
        pickBucket((x) => x.sweet <= 2 && x.attr.flavorProfile === 'Trà nguyên bản'),
        pickBucket((x) => x.sweet >= 4 || x.attr.flavorProfile === 'Cacao & Matcha'),
        pickBucket((x) => x.p.category === 'pastries'),
      ];

      const deck: Product[] = [];
      const picked = new Set<string>();
      let round = 0;

      while (deck.length < limit && round < 10) {
        let addedInRound = false;
        for (const bucket of buckets) {
          if (deck.length >= limit) break;
          const next = bucket.find((item) => !picked.has(item.p.id));
          if (next) {
            picked.add(next.p.id);
            deck.push(next.p);
            addedInRound = true;
          }
        }
        if (!addedInRound) break;
        round += 1;
      }

      if (deck.length < limit) {
        const leftovers = [...sourcePool]
          .filter((p) => !picked.has(p.id))
          .sort(() => Math.random() - 0.5);
        for (const p of leftovers) {
          if (deck.length >= limit) break;
          picked.add(p.id);
          deck.push(p);
        }
      }

      res.json({
        actorId,
        totalAvailable: sourcePool.length,
        items: deck.map((product) => {
          const attr = getProductAttributes(product);
          return {
            product,
            attributes: {
              strength: product.caffeineScore ?? attr.strength,
              sweetness: product.sweetnessLevel ?? attr.sweetness,
              flavorProfile: attr.flavorProfile,
              hasCaffeine: attr.hasCaffeine,
            },
          };
        }),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Lỗi máy chủ khi tải bộ thẻ khám phá gu.',
      });
    }
  });

  // 9. GET /api/recommend/for-you - Trang Dành riêng cho bạn kèm Explainable AI (XAI) & phân trang
  app.get('/api/recommend/for-you', (req, res) => {
    try {
      const reqStart = performance.now();
      const timeContext = getTimeContext(new Date());
      const userId = String(req.query.userId || '').trim();
      const sessionId = String(req.query.sessionId || '').trim();
      const parsedPrefs = parsePrefsParam(req.query.prefs);

      const rawLimit = Number(req.query.limit);
      const rawOffset = Number(req.query.offset);
      const limit = Math.min(24, Math.max(1, Number.isFinite(rawLimit) ? Math.floor(rawLimit) : 10));
      const offset = Math.max(0, Number.isFinite(rawOffset) ? Math.floor(rawOffset) : 0);

      const isMember = Boolean(userId && !userId.startsWith('dau_sess_'));
      const actorId = isMember ? userId : sessionId || 'dau_sess_anonymous';

      const matchedCustomer = isMember
        ? store.users.find((c) => c.id === userId)
        : undefined;
      const seededCustomer = isMember
        ? INITIAL_MANAGED_CUSTOMERS.find((c) => c.id === userId)
        : undefined;

      const resolvedTags = Array.isArray(matchedCustomer?.tasteTags)
        ? matchedCustomer.tasteTags
        : seededCustomer?.tasteTags || (userId === 'cus-01' ? INITIAL_USER_PROFILE.tasteTags : []);

      const resolvedPrefs =
        parsedPrefs ||
        matchedCustomer?.tastePreferences ||
        sessionTastePrefsMap.get(actorId) ||
        seededCustomer?.tastePreferences ||
        (userId === 'cus-01' ? INITIAL_USER_PROFILE.tastePreferences : undefined);

      const targetUser: UserProfile = {
        ...INITIAL_USER_PROFILE,
        id: actorId,
        isSignedIn: isMember,
        name: matchedCustomer?.name || seededCustomer?.name || INITIAL_USER_PROFILE.name,
        tasteTags: resolvedTags,
        tastePreferences: resolvedPrefs,
      };

      const cacheKey = `${actorId}|for_you|${timeContext.period}|${isMember}|${resolvedTags.join(
        ','
      )}|${JSON.stringify(resolvedPrefs || {})}|${limit}|${offset}`;

      const cachedEntry = recommendationCache.get(cacheKey);
      if (cachedEntry && cachedEntry.expiry > Date.now()) {
        res.json({
          ...cachedEntry.data,
          timeContext,
          cached: true,
          responseTimeMs: Math.round((performance.now() - reqStart) * 100) / 100,
        });
        return;
      }

      const activeProducts = store.products.filter((p) => !p.isOutOfStock);
      const userOrders = isMember
        ? store.orders.filter(
            (o) =>
              o.status !== 'cancelled' &&
              (o.userId === userId || (matchedCustomer && o.userId === matchedCustomer.id))
          )
        : [];

      const ranked = rankProductsForUser(
        activeProducts,
        targetUser,
        userOrders,
        store.orders,
        store.settings,
        store.interactions,
        {
          timePeriod: timeContext.period,
        }
      );

      const total = ranked.length;
      const pagedItems: ForYouRecommendationItem[] = ranked
        .slice(offset, offset + limit)
        .map((r) => ({
          product: r.product,
          matchPercent: r.matchPercent,
          reasons: buildXaiReasonsForResult(r, targetUser, store.settings),
        }));

      const payload = {
        actorId,
        isMember,
        timeContext,
        appliedPreferences: resolvedPrefs || null,
        items: pagedItems,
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

      res.json({
        ...payload,
        cached: false,
        responseTimeMs: Math.round((performance.now() - reqStart) * 100) / 100,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Lỗi máy chủ khi tải gợi ý cá nhân hóa.',
      });
    }
  });

  // 10. GET /api/recommend/recently-viewed - Lấy tối đa 5 sản phẩm người dùng vừa xem/click gần nhất
  app.get('/api/recommend/recently-viewed', async (req, res) => {
    try {
      const userId = String(req.query.userId || '').trim();
      const sessionId = String(req.query.sessionId || '').trim();
      const rawLimit = Number(req.query.limit);
      const limit = Math.min(12, Math.max(1, Number.isFinite(rawLimit) ? Math.floor(rawLimit) : 5));

      const isMember = Boolean(userId && !userId.startsWith('dau_sess_'));
      const actorId = isMember ? userId : sessionId || '';

      if (!actorId) {
        res.json({ actorId: '', items: [] });
        return;
      }

      const activeMap = new Map(
        store.products.filter((p) => !p.isOutOfStock).map((p) => [p.id, p])
      );

      // Kết hợp hành vi in-memory mới nhất và truy vấn MySQL prepared statement
      const seenIds = new Set<string>();
      const orderedIds: string[] = [];

      const memoryRecent = store.interactions
        .filter(
          (ev) =>
            ev.user_id === actorId &&
            (ev.action === 'view' || ev.action === 'click')
        )
        .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));

      for (const ev of memoryRecent) {
        if (seenIds.has(ev.product_id) || !activeMap.has(ev.product_id)) continue;
        seenIds.add(ev.product_id);
        orderedIds.push(ev.product_id);
        if (orderedIds.length >= limit) break;
      }

      if (orderedIds.length < limit) {
        const mysqlIds = await queryRecentlyViewedMysql(actorId, limit * 2);
        for (const pid of mysqlIds) {
          if (seenIds.has(pid) || !activeMap.has(pid)) continue;
          seenIds.add(pid);
          orderedIds.push(pid);
          if (orderedIds.length >= limit) break;
        }
      }

      const items = orderedIds
        .map((id) => activeMap.get(id))
        .filter((p): p is Product => Boolean(p));

      res.json({
        actorId,
        items,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Lỗi máy chủ khi tải lịch sử xem gần đây.',
      });
    }
  });

  // 11. GET /api/recommend/trending - Top 4 sản phẩm được mua nhiều nhất trong 24 giờ qua
  app.get('/api/recommend/trending', async (req, res) => {
    try {
      const rawLimit = Number(req.query.limit);
      const limit = Math.min(12, Math.max(1, Number.isFinite(rawLimit) ? Math.floor(rawLimit) : 4));

      const activeProducts = store.products.filter((p) => !p.isOutOfStock);
      const activeMap = new Map(activeProducts.map((p) => [p.id, p]));
      const cutoffMs = Date.now() - 24 * 3600 * 1000;

      const mysqlCounts = await queryTrending24hMysql(limit * 2);
      const memCounts = new Map<string, number>();

      for (const ev of store.interactions) {
        if (ev.action !== 'purchase') continue;
        const ts = Date.parse(ev.timestamp);
        if (!Number.isNaN(ts) && ts >= cutoffMs) {
          memCounts.set(ev.product_id, (memCounts.get(ev.product_id) || 0) + 1);
        }
      }

      const combinedCountMap = new Map<string, number>();
      for (const row of mysqlCounts) {
        combinedCountMap.set(
          row.productId,
          Math.max(row.purchaseCount, memCounts.get(row.productId) || 0)
        );
      }
      memCounts.forEach((cnt, pid) => {
        if (!combinedCountMap.has(pid)) {
          combinedCountMap.set(pid, cnt);
        }
      });

      const items: TrendingProductItem[] = [];
      const pickedIds = new Set<string>();

      const sorted24h = Array.from(combinedCountMap.entries()).sort((a, b) => b[1] - a[1]);
      for (const [pid, count] of sorted24h) {
        if (items.length >= limit) break;
        const prod = activeMap.get(pid);
        if (!prod || pickedIds.has(pid)) continue;
        pickedIds.add(pid);
        items.push({
          product: prod,
          purchaseCount24h: count,
          isFallback: false,
        });
      }

      // Fallback thông minh từ đơn hàng gần nhất / Best-seller nếu dữ liệu 24h chưa đủ 4 món
      if (items.length < limit) {
        const orderFreq = new Map<string, number>();
        for (const ord of store.orders) {
          if (ord.status === 'cancelled') continue;
          for (const it of ord.items) {
            orderFreq.set(it.productId, (orderFreq.get(it.productId) || 0) + it.quantity);
          }
        }

        const fallbackCandidates = [...activeProducts]
          .filter((p) => !pickedIds.has(p.id) && (p.category === 'drinks' || p.category === 'pastries'))
          .sort(
            (a, b) =>
              (orderFreq.get(b.id) || 0) - (orderFreq.get(a.id) || 0) ||
              Number(Boolean(b.isBestSeller)) - Number(Boolean(a.isBestSeller)) ||
              b.reviewCount - a.reviewCount
          );

        for (const prod of fallbackCandidates) {
          if (items.length >= limit) break;
          pickedIds.add(prod.id);
          items.push({
            product: prod,
            purchaseCount24h: orderFreq.get(prod.id) || 0,
            isFallback: true,
          });
        }
      }

      res.json({ items: items.slice(0, limit) });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Lỗi máy chủ khi tải xu hướng hôm nay.',
      });
    }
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
