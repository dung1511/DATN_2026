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
  Order,
  Product,
  UserProfile,
} from './src/types';
import { INITIAL_USER_PROFILE, PRODUCTS } from './src/data/dauData';
import {
  buildSeededStoreOrders,
  INITIAL_MANAGED_CUSTOMERS,
  normalizePhoneDigits,
} from './src/data/adminConfig';
import {
  buildInitialInteractions,
  computeRecommendationAnalytics,
  DEFAULT_ALGORITHM_SETTINGS,
  getSimilarProductsByAlgorithm,
  rankProductsForUser,
} from './src/utils/recommendationEngine';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DB_FILE_PATH = '/tmp/dau_recommendation_db.json';

interface RecommendationStore {
  settings: AlgorithmSettings;
  interactions: InteractionEvent[];
  products: Product[];
  orders: Order[];
}

function loadOrInitStore(): RecommendationStore {
  const seededOrders = buildSeededStoreOrders();
  const fallback: RecommendationStore = {
    settings: DEFAULT_ALGORITHM_SETTINGS,
    interactions: buildInitialInteractions(PRODUCTS, seededOrders),
    products: PRODUCTS,
    orders: seededOrders,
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

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;
  const store = loadOrInitStore();

  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'dau-recommendation-api' });
  });

  // 1. POST /api/interactions - Lưu thao tác người dùng (view, click, add_to_cart, purchase)
  app.post('/api/interactions', (req, res) => {
    const body = req.body || {};
    const product_id = String(body.product_id || '').trim();
    const action = body.action as InteractionAction;
    const source = (body.source as InteractionSource) || 'menu';
    const user_id = String(body.user_id || 'guest').trim() || 'guest';
    const is_recommended = Boolean(body.is_recommended);

    if (!product_id || !VALID_ACTIONS.has(action)) {
      res.status(400).json({
        error: 'Thiếu product_id hoặc action không hợp lệ (view|click|add_to_cart|purchase)',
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

    store.interactions = [event, ...store.interactions].slice(0, 1500);
    persistStore(store);

    res.status(201).json({
      ok: true,
      event,
      total: store.interactions.length,
    });
  });

  // 2. GET /api/interactions - Trả danh sách hành vi & thống kê CTR / Conversion
  app.get('/api/interactions', (req, res) => {
    const limit = Math.min(500, Math.max(10, Number(req.query.limit) || 100));
    const analytics = computeRecommendationAnalytics(store.interactions, store.products);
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
    res.json({ ok: true, settings: store.settings });
  });

  // Đồng bộ catalog sản phẩm / đơn hàng từ Admin console
  app.post('/api/recommend/sync', (req, res) => {
    const body = req.body || {};
    if (Array.isArray(body.products) && body.products.length > 0) {
      store.products = body.products;
    }
    if (Array.isArray(body.orders) && body.orders.length > 0) {
      store.orders = body.orders;
    }
    persistStore(store);
    res.json({ ok: true });
  });

  // 4. GET /api/recommend/home - Gợi ý cá nhân hóa cho Trang chủ theo trọng số thuật toán
  app.get('/api/recommend/home', (req, res) => {
    const userId = String(req.query.userId || '').trim();
    const rawTags = String(req.query.tags || '').trim();
    const parsedTags = rawTags
      ? rawTags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
      : [];

    const matchedCustomer = userId
      ? INITIAL_MANAGED_CUSTOMERS.find(
          (c) => normalizePhoneDigits(c.phone) === normalizePhoneDigits(userId)
        )
      : undefined;

    const targetUser: UserProfile = {
      ...INITIAL_USER_PROFILE,
      isSignedIn: Boolean(userId && userId !== 'guest'),
      phone: userId || INITIAL_USER_PROFILE.phone,
      name: matchedCustomer?.name || INITIAL_USER_PROFILE.name,
      tasteTags:
        parsedTags.length > 0
          ? parsedTags
          : matchedCustomer?.tasteTags || INITIAL_USER_PROFILE.tasteTags,
    };

    const userOrders = targetUser.isSignedIn
      ? store.orders.filter(
          (o) =>
            normalizePhoneDigits(o.recipientPhone) ===
            normalizePhoneDigits(targetUser.phone)
        )
      : [];

    const activeProducts = store.products.filter((p) => !p.isOutOfStock);
    const ranked = rankProductsForUser(
      activeProducts,
      targetUser,
      userOrders,
      store.orders,
      store.settings
    );

    res.json({
      settings: store.settings,
      modules: store.settings.homeModules,
      bestSellers: activeProducts.filter((p) => p.isBestSeller).slice(0, 4),
      newArrivals: activeProducts.filter((p) => p.isNewArrival).slice(0, 4),
      tasteMatched: ranked.slice(0, 8).map((r) => ({
        productId: r.product.id,
        name: r.product.name,
        matchPercent: r.matchPercent,
        hybridScore: Math.round(r.hybridScore * 1000) / 1000,
        cosineScore: Math.round(r.cosineScore * 1000) / 1000,
        collabScore: Math.round(r.collabScore * 1000) / 1000,
        bestsellerScore: Math.round(r.bestsellerScore * 1000) / 1000,
        dynamicTag: r.dynamicTag,
        reasonLine: r.reasonLine,
      })),
    });
  });

  // 5. GET /api/recommend/similar/:productId - Món tương tự dựa trên Cosine Similarity + Collaborative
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
      limit
    );

    res.json({
      productId,
      similar: similar.map((item) => ({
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
