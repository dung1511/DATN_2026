import 'dotenv/config';
import crypto from 'node:crypto';
import express, { NextFunction, Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ABAlgorithmType,
  ABDailyTrendPoint,
  ABGroupMetrics,
  ABTestingConfig,
  ABTestingStatsResponse,
  AccountStatus,
  AlgorithmSettings,
  AppNotification,
  ExperimentGroup,
  ForYouRecommendationItem,
  InteractionAction,
  InteractionEvent,
  InteractionSource,
  ManagedCustomerRecord,
  NotificationAudience,
  NotificationSeverity,
  NotificationType,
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
  ViolationLog,
} from './src/types';
import { INITIAL_USER_PROFILE, PRODUCTS } from './src/data/dauData';
import {
  getCrossSellSuggestions,
  TimeSlotKey,
} from './src/utils/crossSell';
import {
  buildSeededStoreOrders,
  INITIAL_MANAGED_CUSTOMERS,
  parseOrderDate,
} from './src/data/adminConfig';
import {
  AnalyticsWindowPeriod,
  buildInitialInteractions,
  buildXaiReasonsForResult,
  computeBestsellerScoreMap,
  computeRecommendationAnalytics,
  DEFAULT_ALGORITHM_SETTINGS,
  getColdStartFallbackRecommendations,
  getGuestHomeRecommendations,
  getProductAttributes,
  getSimilarProductsByAlgorithm,
  inferTasteProfileFromLikes,
  matchesTimeContextProduct,
  mergeAndDeduplicateInteractions,
  RankedProductResult,
  rankProductsForUser,
  TastePriorityDimension,
  UserSegmentAnalyticsFilter,
} from './src/utils/recommendationEngine';
import {
  deleteProductMysql,
  deletePromotionMysql,
  deleteStaffMysql,
  getMysqlStatus,
  getUserViolationLogsMysql,
  hashPassword,
  initMysqlStore,
  insertInteractionMysql,
  insertInteractionsBatchMysql,
  insertNotificationMysql,
  insertOrderMysql,
  markAllNotificationsReadMysql,
  markNotificationReadMysql,
  mergeGuestInteractionsMysql,
  queryABTestingStatsMysql,
  queryCrossSellFallbackMysql,
  queryCrossSellProductsMysql,
  queryRecentlyViewedMysql,
  querySwipeInteractedIdsMysql,
  queryTrending24hMysql,
  recordUserViolationMysql,
  saveABTestingConfigMysql,
  saveAlgorithmSettingsMysql,
  syncCatalogToMysql,
  unlockUserAccountMysql,
  updateOrderPaymentMysql,
  updateOrderStatusMysql,
  updateProductStockMysql,
  updateUsersExperimentGroupMysql,
  upsertCustomerUserMysql,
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

function shuffleNearTieGroups<T>(items: T[], getScore: (item: T) => number, tolerance = 3): T[] {
  const shuffled = [...items];
  for (let start = 0; start < shuffled.length; ) {
    let end = start + 1;
    while (
      end < shuffled.length &&
      Math.abs(getScore(shuffled[end]) - getScore(shuffled[start])) <= tolerance
    ) {
      end += 1;
    }
    for (let i = end - 1; i > start; i -= 1) {
      const swapIndex = start + Math.floor(Math.random() * (i - start + 1));
      [shuffled[i], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[i]];
    }
    start = end;
  }
  return shuffled;
}

function interleaveSerendipity<T extends { product: Product }>(
  ranked: T[],
  limit: number,
  discoveryCount = 2
): T[] {
  if (ranked.length <= discoveryCount || limit <= discoveryCount) {
    return ranked.slice(0, limit);
  }
  const counts = new Map<ProductCategory, number>();
  for (const item of ranked.slice(0, limit)) {
    counts.set(item.product.category, (counts.get(item.product.category) || 0) + 1);
  }
  const dominantCategory = Array.from(counts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!dominantCategory) return ranked.slice(0, limit);

  const discoveries = ranked
    .filter((item) => item.product.category !== dominantCategory)
    .slice(0, discoveryCount);
  if (discoveries.length < discoveryCount) return ranked.slice(0, limit);

  const discoveryIds = new Set(discoveries.map((item) => item.product.id));
  const mainItems = ranked
    .filter((item) => !discoveryIds.has(item.product.id))
    .slice(0, limit - discoveries.length);
  if (mainItems.length + discoveries.length < limit) {
    const included = new Set([...mainItems, ...discoveries].map((item) => item.product.id));
    for (const item of ranked) {
      if (mainItems.length + discoveries.length >= limit) break;
      if (!included.has(item.product.id)) {
        mainItems.push(item);
        included.add(item.product.id);
      }
    }
  }

  const result: T[] = [];
  let discoveryIndex = 0;
  for (let index = 0; index < mainItems.length; index += 1) {
    result.push(mainItems[index]);
    if ((index === 2 || index === 6) && discoveryIndex < discoveries.length) {
      result.push(discoveries[discoveryIndex]);
      discoveryIndex += 1;
    }
  }
  while (discoveryIndex < discoveries.length) {
    result.push(discoveries[discoveryIndex]);
    discoveryIndex += 1;
  }
  return result.slice(0, limit);
}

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

const DEFAULT_AB_TESTING_CONFIG: ABTestingConfig = {
  isActive: false,
  groupAAlgorithm: 'hybrid',
  groupBAlgorithm: 'bestseller_only',
  splitRatio: 50,
};

interface RecommendationStore {
  settings: AlgorithmSettings;
  abTestingConfig: ABTestingConfig;
  interactions: InteractionEvent[];
  products: Product[];
  orders: Order[];
  users: ManagedCustomerRecord[];
  violationLogs: ViolationLog[];
  notifications: AppNotification[];
  staffMembers: StaffRecordInternal[];
  promotions: PromotionRecord[];
  staffCredentialHash?: string;
  adminCredentialHash?: string;
}

function buildDefaultNotifications(): AppNotification[] {
  const now = Date.now();
  return [
    {
      id: 'notif-seed-1',
      userId: 'cus-01',
      title: 'Ưu đãi thành viên DAU Club',
      message: 'Mã giảm giá 20% cho đơn hàng tiếp theo của bạn — nhập mã DAUCLUB10 hoặc DAUXANH15.',
      type: 'promo',
      severity: 'info',
      audience: 'customer',
      promoCode: 'DAUCLUB10',
      isRead: false,
      createdAt: new Date(now - 5 * 60 * 1000).toISOString(),
    },
    {
      id: 'notif-seed-2',
      userId: 'cus-01',
      title: 'Đơn hàng #DAU1024 đã giao thành công',
      message: 'Cảm ơn bạn đã thưởng thức Trà đào cam sả cùng DAU Tea!',
      type: 'order',
      severity: 'info',
      audience: 'customer',
      orderId: '#DAU1024',
      isRead: true,
      createdAt: new Date(now - 2 * 60 * 60 * 1000).toISOString(),
    },
    {
      id: 'notif-seed-staff-1',
      userId: 'ROLE_STAFF',
      title: 'Ca làm việc đã sẵn sàng',
      message: 'Kiểm tra tab Pha chế & Giao hàng để nhận đơn mới nhanh nhất.',
      type: 'order',
      severity: 'info',
      audience: 'staff',
      isRead: false,
      createdAt: new Date(now - 15 * 60 * 1000).toISOString(),
    },
    {
      id: 'notif-seed-admin-1',
      userId: 'ROLE_ADMIN',
      title: 'Hệ thống DAU Tea đang hoạt động ổn định',
      message: 'Theo dõi đơn hàng, tồn kho và cảnh báo tín nhiệm trực tiếp tại đây.',
      type: 'order',
      severity: 'info',
      audience: 'admin',
      isRead: false,
      createdAt: new Date(now - 20 * 60 * 1000).toISOString(),
    },
  ];
}

function pushNotificationToStore(
  store: RecommendationStore,
  params: {
    userId: string;
    title: string;
    message: string;
    type: NotificationType;
    severity?: NotificationSeverity;
    audience?: NotificationAudience;
    orderId?: string | null;
    promoCode?: string | null;
    isRead?: boolean;
  }
): AppNotification {
  const createdAt = new Date().toISOString();
  const notif: AppNotification = {
    id: `notif-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    userId: params.userId,
    title: params.title,
    message: params.message,
    type: params.type,
    severity: params.severity || 'info',
    audience: params.audience || 'customer',
    orderId: params.orderId ?? null,
    promoCode: params.promoCode ?? null,
    isRead: Boolean(params.isRead),
    createdAt,
  };
  store.notifications = [notif, ...store.notifications].slice(0, 1000);
  void insertNotificationMysql({
    ...params,
    createdAt,
  }).then((mysqlId) => {
    if (mysqlId) {
      notif.id = mysqlId;
    }
  });
  return notif;
}

function normalizeCustomerReputation(user: ManagedCustomerRecord): ManagedCustomerRecord {
  const violationCount = Math.max(0, Number(user.violationCount ?? 0));
  const rawAccountStatus = user.accountStatus;
  let accountStatus: AccountStatus =
    rawAccountStatus === 'suspended' || rawAccountStatus === 'warning' || rawAccountStatus === 'active'
      ? rawAccountStatus
      : user.status === 'locked'
      ? 'suspended'
      : 'active';
  if (violationCount >= 3 && accountStatus === 'active') {
    accountStatus = 'suspended';
  }
  return {
    ...user,
    violationCount,
    accountStatus,
    status: accountStatus === 'suspended' ? 'locked' : 'active',
  };
}

const SESSION_SIGNING_KEY =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

const PENDING_TIMEOUT_MINUTES = Math.max(
  1,
  Number.parseInt(process.env.PENDING_TIMEOUT_MINUTES || '10', 10) || 10
);
const ORDER_STAGE_TIMEOUT_MINUTES: Partial<Record<OrderStatus, number>> = {
  pending: PENDING_TIMEOUT_MINUTES,
  confirmed: 15,
  preparing: 20,
  ready: 10,
  delivering: 30,
  arrived: 15,
};
const DELAY_TRACKED_STATUSES = new Set<OrderStatus>([
  'preparing',
  'delivering',
  'arrived',
]);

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

function safeEqualString(aStr: string, bStr: string): boolean {
  if (!aStr || !bStr) return false;
  const a = Buffer.from(aStr);
  const b = Buffer.from(bStr);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function sanitizeOrderForPublicResponse(order: Order): Order {
  const { trackingToken: _omitted, ...rest } = order;
  return rest;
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
    abTestingConfig: DEFAULT_AB_TESTING_CONFIG,
    interactions: buildInitialInteractions(normalizedProducts, seededOrders),
    products: normalizedProducts,
    orders: seededOrders,
    users: INITIAL_MANAGED_CUSTOMERS.map(normalizeCustomerReputation),
    violationLogs: [],
    notifications: buildDefaultNotifications(),
    staffMembers: buildDefaultStaffMembers(),
    promotions: buildDefaultPromotions(),
  };

  try {
    if (fs.existsSync(DB_FILE_PATH)) {
      const raw = fs.readFileSync(DB_FILE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<RecommendationStore>;
      const defaultProdMap = new Map<string, Product>(
        normalizedProducts.map((p) => [p.id, p])
      );

      const loadedProducts: Product[] =
        Array.isArray(parsed.products) && parsed.products.length > 0
          ? parsed.products.map((prod) => {
              const normalized = normalizeProductStock(prod);
              const def = defaultProdMap.get(normalized.id);
              if (!def) return normalized;

              const shouldUpdateImage =
                def.image.startsWith('/images/') &&
                (!normalized.image ||
                  normalized.image.includes('lh3.googleusercontent.com'));

              const shouldUpdateGallery =
                Array.isArray(def.gallery) &&
                (!Array.isArray(normalized.gallery) ||
                  normalized.gallery.some((g) =>
                    g.includes('lh3.googleusercontent.com')
                  ));

              return {
                ...normalized,
                image: shouldUpdateImage ? def.image : normalized.image,
                gallery: shouldUpdateGallery ? def.gallery : normalized.gallery,
              };
            })
          : fallback.products;

      const prodImageLookup = new Map<string, string>(
        loadedProducts.map((p) => [p.id, p.image])
      );

      const loadedOrders: Order[] =
        Array.isArray(parsed.orders) && parsed.orders.length > 0
          ? parsed.orders.map((ord) => ({
              ...ord,
              items: Array.isArray(ord.items)
                ? ord.items.map((it) => {
                    const latestImg = prodImageLookup.get(it.productId);
                    if (
                      latestImg &&
                      (!it.image || it.image.includes('lh3.googleusercontent.com'))
                    ) {
                      return { ...it, image: latestImg };
                    }
                    return it;
                  })
                : [],
            }))
          : fallback.orders;

      return {
        settings: parsed.settings || fallback.settings,
        abTestingConfig: parsed.abTestingConfig || fallback.abTestingConfig,
        interactions:
          Array.isArray(parsed.interactions) && parsed.interactions.length > 0
            ? parsed.interactions
            : fallback.interactions,
        products: loadedProducts,
        orders: loadedOrders,
        users:
          Array.isArray(parsed.users) && parsed.users.length > 0
            ? parsed.users.map(normalizeCustomerReputation)
            : fallback.users,
        violationLogs: Array.isArray(parsed.violationLogs) ? parsed.violationLogs : [],
        notifications:
          Array.isArray(parsed.notifications) && parsed.notifications.length > 0
            ? parsed.notifications
            : fallback.notifications,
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

function getOrderStageStartedAt(order: Order): number | null {
  const timeline = ensureOrderTimeline(order);
  for (let index = timeline.length - 1; index >= 0; index -= 1) {
    const entry = timeline[index];
    if (entry.status !== order.status || entry.systemAlert) continue;
    const timestamp = Date.parse(entry.time);
    if (Number.isFinite(timestamp)) return timestamp;
  }

  if (order.status === 'pending' && order.createdAt) {
    const createdAt = Date.parse(order.createdAt);
    return Number.isFinite(createdAt) ? createdAt : null;
  }
  return null;
}

async function checkStuckOrders(store: RecommendationStore): Promise<number> {
  const now = Date.now();
  const updatedOrders: Order[] = [];

  for (let index = 0; index < store.orders.length; index += 1) {
    const order = store.orders[index];
    const timeoutMinutes = ORDER_STAGE_TIMEOUT_MINUTES[order.status];
    if (!timeoutMinutes) continue;

    const stageStartedAt = getOrderStageStartedAt(order);
    if (stageStartedAt === null || now - stageStartedAt < timeoutMinutes * 60 * 1000) {
      continue;
    }

    const timestamp = new Date(now).toISOString();
    const timeline = ensureOrderTimeline(order);
    let updatedOrder: Order;

    // Pending quá 10 phút: hủy vì cửa hàng chưa xác nhận.
    if (order.status === 'pending') {
      const message = 'Tự động hủy do quán không phản hồi quá 10 phút';
      updatedOrder = {
        ...order,
        status: 'cancelled',
        statusLabel: ORDER_STATUS_META.cancelled.label,
        cancelReason: message,
        isDelayed: false,
        timeline: [...timeline, { status: 'cancelled', time: timestamp, message }],
      };
    // Confirmed quá 15 phút: hủy và ghi log ID nhân viên phụ trách.
    } else if (order.status === 'confirmed') {
      const message = 'Tự động hủy do quán không bắt đầu pha chế sau 15 phút';
      updatedOrder = {
        ...order,
        status: 'cancelled',
        statusLabel: ORDER_STATUS_META.cancelled.label,
        cancelReason: message,
        isDelayed: false,
        timeline: [...timeline, { status: 'cancelled', time: timestamp, message }],
      };
      console.warn(
        `[ORDER-TIMEOUT] Hủy đơn ${order.id} sau 15 phút chưa pha chế; staffId=${order.staffId || 'unknown'}`
      );
    // Preparing quá 20 phút: đánh dấu trễ một lần, không đổi trạng thái.
    } else if (order.status === 'preparing' && !order.isDelayed) {
      const message = 'Pha chế quá lâu, Admin đã được báo';
      updatedOrder = {
        ...order,
        isDelayed: true,
        timeline: [...timeline, {
          status: 'preparing',
          time: timestamp,
          message,
          systemAlert: true,
        }],
      };
    // Ready quá 10 phút: hủy vì chưa có nhân viên giao hàng.
    } else if (order.status === 'ready') {
      const message = 'Tự động hủy do không có nhân viên giao hàng sau 10 phút';
      updatedOrder = {
        ...order,
        status: 'cancelled',
        statusLabel: ORDER_STATUS_META.cancelled.label,
        cancelReason: message,
        isDelayed: false,
        timeline: [...timeline, { status: 'cancelled', time: timestamp, message }],
      };
    // Delivering quá 30 phút: đánh dấu trễ một lần, không đổi trạng thái.
    } else if (order.status === 'delivering' && !order.isDelayed) {
      const message = 'Giao hàng quá lâu, Admin đã được báo';
      updatedOrder = {
        ...order,
        isDelayed: true,
        timeline: [...timeline, {
          status: 'delivering',
          time: timestamp,
          message,
          systemAlert: true,
        }],
      };
    // Arrived quá 15 phút: đánh dấu trễ một lần, không đổi trạng thái.
    } else if (order.status === 'arrived' && !order.isDelayed) {
      const message = 'Khách chưa nhận hàng, shipper đang chờ';
      updatedOrder = {
        ...order,
        isDelayed: true,
        timeline: [...timeline, {
          status: 'arrived',
          time: timestamp,
          message,
          systemAlert: true,
        }],
      };
    } else {
      continue;
    }

    store.orders[index] = updatedOrder;
    updatedOrders.push(updatedOrder);

    if (updatedOrder.isDelayed && updatedOrder.status !== 'cancelled') {
      pushNotificationToStore(store, {
        userId: 'ROLE_ADMIN',
        title: `Cảnh báo đơn trễ ${updatedOrder.id}`,
        message: `Đơn ${updatedOrder.id} (${updatedOrder.recipientName}) đang xử lý chậm ở trạng thái "${ORDER_STATUS_META[updatedOrder.status]?.label || updatedOrder.status}".`,
        type: 'alert',
        severity: 'warning',
        audience: 'admin',
        orderId: updatedOrder.id,
      });
      pushNotificationToStore(store, {
        userId: 'ROLE_STAFF',
        title: `Đơn ${updatedOrder.id} đang trễ tiến độ`,
        message: `Vui lòng kiểm tra và cập nhật tiến độ cho đơn ${updatedOrder.id}.`,
        type: 'alert',
        severity: 'warning',
        audience: 'staff',
        orderId: updatedOrder.id,
      });
    } else if (updatedOrder.status === 'cancelled') {
      if (updatedOrder.userId) {
        pushNotificationToStore(store, {
          userId: updatedOrder.userId,
          title: `Đơn hàng ${updatedOrder.id} đã tự động hủy`,
          message: updatedOrder.cancelReason || 'Đơn hàng đã tự động hủy do quá thời gian xử lý.',
          type: 'order',
          severity: 'warning',
          audience: 'customer',
          orderId: updatedOrder.id,
        });
      }
      pushNotificationToStore(store, {
        userId: 'ROLE_ADMIN',
        title: `Đơn ${updatedOrder.id} tự động hủy quá hạn`,
        message: updatedOrder.cancelReason || 'Đơn hàng quá thời gian chờ xử lý.',
        type: 'alert',
        severity: 'warning',
        audience: 'admin',
        orderId: updatedOrder.id,
      });
    }
  }

  if (updatedOrders.length === 0) return 0;
  persistStore(store);
  await Promise.all(
    updatedOrders.map((order) =>
      updateOrderStatusMysql(
        order.id,
        order.status,
        order.staffId || '',
        order.staffName || '',
        order.timeline || [],
        {
          cancelReason: order.cancelReason,
          isDelayed: Boolean(order.isDelayed),
        }
      )
    )
  );
  return updatedOrders.length;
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
    greeting: 'Chào buổi tối! Thư thái cùng hương trà mộc',
    title: 'Thư thái cùng hương trà mộc',
    subtitle: 'Ưu tiên trà thảo mộc, sữa hạt êm dịu và đồ uống ít hoặc không caffeine.',
    suggestTags: ['caffeine <= 2', 'không caffeine', 'thảo mộc'],
    hour,
  };
}

function parsePrefsParam(raw: unknown): TastePreferences | undefined {
  if (!raw) return undefined;
  let parsed: unknown = raw;
  try {
    if (typeof raw === 'string') parsed = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (typeof parsed !== 'object' || parsed === null) return undefined;
  const prefs = parsed as Partial<TastePreferences>;
  try {
    if (
      typeof prefs.caffeineStrength === 'number' &&
      Number.isFinite(prefs.caffeineStrength) &&
      typeof prefs.sweetness === 'number' &&
      Number.isFinite(prefs.sweetness) &&
      typeof prefs.sourness === 'number' &&
      Number.isFinite(prefs.sourness) &&
      (prefs.milkType === 'none' || prefs.milkType === 'dairy' || prefs.milkType === 'plant')
    ) {
      return {
        caffeineStrength: Math.min(5, Math.max(1, Math.round(prefs.caffeineStrength))) as 1 | 2 | 3 | 4 | 5,
        sweetness: Math.min(5, Math.max(1, Math.round(prefs.sweetness))) as 1 | 2 | 3 | 4 | 5,
        sourness: Math.min(5, Math.max(1, Math.round(prefs.sourness))) as 1 | 2 | 3 | 4 | 5,
        milkType: prefs.milkType,
      };
    }
  } catch {
    return undefined;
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
    if (mysqlState.users) store.users = mysqlState.users.map(normalizeCustomerReputation);
    if (mysqlState.violationLogs) store.violationLogs = mysqlState.violationLogs;
    if (mysqlState.notifications && mysqlState.notifications.length > 0) {
      store.notifications = mysqlState.notifications;
    }
    if (mysqlState.orders) store.orders = mysqlState.orders;
    if (mysqlState.interactions) store.interactions = mysqlState.interactions;
    if (mysqlState.settings) store.settings = mysqlState.settings;
    if (mysqlState.abTestingConfig) store.abTestingConfig = mysqlState.abTestingConfig;
    if (mysqlState.staffMembers && mysqlState.staffMembers.length > 0) {
      store.staffMembers = mysqlState.staffMembers;
    }
    if (mysqlState.promotions && mysqlState.promotions.length > 0) {
      store.promotions = mysqlState.promotions;
    }
    persistStore(store);
  }

  let isCheckingStuckOrders = false;
  const runStuckOrderCheck = async () => {
    if (isCheckingStuckOrders) return;
    isCheckingStuckOrders = true;
    try {
      const updatedCount = await checkStuckOrders(store);
      if (updatedCount > 0) {
        console.log(`[ORDER-TIMEOUT] Đã xử lý ${updatedCount} đơn quá hạn`);
      }
    } catch (error) {
      console.error('[ORDER-TIMEOUT] Không thể quét đơn quá hạn:', error);
    } finally {
      isCheckingStuckOrders = false;
    }
  };

  // Start one scan immediately, then scan asynchronously once per minute.
  void runStuckOrderCheck();
  setInterval(() => void runStuckOrderCheck(), 60 * 1000);

  const VALID_AB_ALGORITHMS = new Set<ABAlgorithmType>([
    'hybrid',
    'bestseller_only',
    'content_only',
    'collab_only',
  ]);
  const sessionExperimentMap = new Map<string, ExperimentGroup>();
  const abImpressionThrottle = new Map<string, number>();

  const resolveExperimentVariant = (
    actorId: string,
    isMember: boolean
  ): ExperimentGroup => {
    if (!store.abTestingConfig.isActive) return 'control';
    if (!actorId) return 'control';

    if (isMember) {
      const userIdx = store.users.findIndex((u) => u.id === actorId);
      if (userIdx >= 0) {
        const existing = store.users[userIdx].experimentGroup;
        if (existing === 'A' || existing === 'B') return existing;
        const assigned: ExperimentGroup =
          Math.random() * 100 < store.abTestingConfig.splitRatio ? 'A' : 'B';
        store.users[userIdx] = { ...store.users[userIdx], experimentGroup: assigned };
        persistStore(store);
        void updateUsersExperimentGroupMysql([{ userId: actorId, group: assigned }]);
        return assigned;
      }
    }

    const cachedSess = sessionExperimentMap.get(actorId);
    if (cachedSess === 'A' || cachedSess === 'B') return cachedSess;
    const assignedSess: ExperimentGroup =
      Math.random() * 100 < store.abTestingConfig.splitRatio ? 'A' : 'B';
    sessionExperimentMap.set(actorId, assignedSess);
    return assignedSess;
  };

  const getAlgorithmForVariant = (variant: ExperimentGroup): ABAlgorithmType => {
    if (variant === 'A') return store.abTestingConfig.groupAAlgorithm;
    if (variant === 'B') return store.abTestingConfig.groupBAlgorithm;
    return 'hybrid';
  };

  const getEffectiveSettingsForABAlgorithm = (
    algo: ABAlgorithmType
  ): AlgorithmSettings => {
    if (algo === 'bestseller_only') {
      return {
        ...store.settings,
        contentWeight: 0,
        collabWeight: 0,
        bestsellerWeight: 100,
      };
    }
    if (algo === 'content_only') {
      return {
        ...store.settings,
        contentWeight: 100,
        collabWeight: 0,
        bestsellerWeight: 0,
      };
    }
    if (algo === 'collab_only') {
      return {
        ...store.settings,
        contentWeight: 0,
        collabWeight: 100,
        bestsellerWeight: 0,
      };
    }
    return store.settings;
  };

  const rankProductsWithABAlgorithm = (
    algo: ABAlgorithmType,
    activeProducts: Product[],
    targetUser: UserProfile,
    userOrders: Order[],
    options?: {
      excludeProductIdsForDiversity?: Set<string>;
      timePeriod?: TimeContextPeriod;
      priorityDimension?: TastePriorityDimension;
      randomizeTies?: boolean;
    }
  ): RankedProductResult[] => {
    if (algo === 'bestseller_only' && !targetUser.tastePreferences) {
      const bestMap = computeBestsellerScoreMap(
        activeProducts,
        store.orders,
        store.interactions
      );
      return [...activeProducts]
        .map((product) => {
          const bestsellerScore = bestMap.get(product.id) || 0;
          const timeContextMatch = options?.timePeriod
            ? matchesTimeContextProduct(product, options.timePeriod)
            : false;
          const matchPercent = Math.min(
            98,
            Math.max(52, Math.round(52 + bestsellerScore * 42))
          );
          return {
            product,
            cosineScore: 0,
            collabScore: 0,
            bestsellerScore,
            hybridScore: bestsellerScore,
            matchPercent,
            purchaseCountByUser: 0,
            dynamicTag: product.isBestSeller ? ('Món quen' as const) : null,
            reasonLine: 'Món bán chạy được khách hàng lựa chọn nhiều nhất',
            timeContextMatch,
          };
        })
        .sort(
          (a, b) =>
            b.bestsellerScore - a.bestsellerScore ||
            Number(Boolean(b.product.isBestSeller)) -
              Number(Boolean(a.product.isBestSeller)) ||
            b.product.reviewCount - a.product.reviewCount
        );
    }

    return rankProductsForUser(
      activeProducts,
      targetUser,
      userOrders,
      store.orders,
      getEffectiveSettingsForABAlgorithm(algo),
      store.interactions,
      options
    );
  };

  const recordABImpression = (
    actorId: string,
    productId: string | undefined,
    source: InteractionSource,
    variant: ExperimentGroup
  ) => {
    if (!store.abTestingConfig.isActive) return;
    if (variant !== 'A' && variant !== 'B') return;
    if (!actorId || !productId) return;

    const throttleKey = `${actorId}|${source}|${variant}`;
    const now = Date.now();
    const lastTs = abImpressionThrottle.get(throttleKey) || 0;
    if (now - lastTs < 8000) return;
    abImpressionThrottle.set(throttleKey, now);

    const ev: InteractionEvent = {
      id: `int-ab-${now}-${Math.floor(Math.random() * 1000)}`,
      user_id: actorId,
      product_id: productId,
      action: 'view',
      source,
      is_recommended: true,
      experiment_variant: variant,
      timestamp: new Date(now).toISOString(),
    };
    store.interactions = [ev, ...store.interactions].slice(0, 3000);
    persistStore(store);
    void insertInteractionMysql(ev);
  };

  const allowedCorsOrigins = String(process.env.CORS_ORIGIN || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.use((req: Request, res: Response, next: NextFunction) => {
    const requestOrigin = String(req.headers.origin || '').trim();
    const allowAll = allowedCorsOrigins.length === 0 || allowedCorsOrigins.includes('*');

    if (allowAll) {
      res.setHeader('Access-Control-Allow-Origin', requestOrigin || '*');
    } else if (requestOrigin && allowedCorsOrigins.includes(requestOrigin)) {
      res.setHeader('Access-Control-Allow-Origin', requestOrigin);
      res.setHeader('Vary', 'Origin');
    }

    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-Requested-With, x-staff-passcode, x-admin-passcode'
    );
    if (requestOrigin) {
      res.setHeader('Access-Control-Allow-Credentials', 'true');
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'dau-recommendation-api',
      storage: getMysqlStatus()
        ? `mysql:${process.env.DB_NAME || 'datn'}`
        : 'json_fallback',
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
      const rawVariant = String(body.experiment_variant || '').trim();
      const isMember = !user_id.startsWith('dau_sess_');
      const experiment_variant: ExperimentGroup =
        rawVariant === 'A' || rawVariant === 'B' || rawVariant === 'control'
          ? rawVariant
          : resolveExperimentVariant(user_id, isMember);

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
        experiment_variant,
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
      const rawVar = String(item.experiment_variant || '').trim();
      const isMember = !user_id.startsWith('dau_sess_');
      const experiment_variant: ExperimentGroup =
        rawVar === 'A' || rawVar === 'B' || rawVar === 'control'
          ? rawVar
          : resolveExperimentVariant(user_id, isMember);

      validEvents.push({
        id: `int-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
        user_id,
        product_id,
        action,
        source: VALID_SOURCES.has(source) ? source : 'home_recommend',
        is_recommended: Boolean(item.is_recommended),
        experiment_variant,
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

  const SUSPENDED_ACCOUNT_ERROR_MSG =
    'Tài khoản của bạn đã bị khóa do vi phạm chính sách nhận hàng nhiều lần. Vui lòng liên hệ hotline để được hỗ trợ.';

  const normalizePhoneNumber = (raw: unknown): string =>
    String(raw || '')
      .replace(/[\s.-]/g, '')
      .trim();

  const findCustomerUser = (
    userId?: string | null,
    phone?: string | null
  ): ManagedCustomerRecord | undefined => {
    const cleanId = String(userId || '').trim();
    const cleanPhone = normalizePhoneNumber(phone);
    if (cleanId) {
      const byId = store.users.find((u) => u.id === cleanId);
      if (byId) return byId;
    }
    if (cleanPhone) {
      const byPhone = store.users.find(
        (u) => normalizePhoneNumber(u.phone) === cleanPhone
      );
      if (byPhone) return byPhone;
    }
    return undefined;
  };

  interface AccountStatusCheckContext {
    user?: ManagedCustomerRecord;
    accountStatus: AccountStatus;
    violationCount: number;
  }

  const checkAccountStatus = (options?: { blockSuspended?: boolean }) => {
    const blockSuspended = options?.blockSuspended !== false;
    return (req: Request, res: Response, next: NextFunction) => {
      const body = (req.body || {}) as Record<string, unknown>;
      const userId = String(
        req.params?.userId || body.userId || req.query?.userId || ''
      ).trim();
      const phone = normalizePhoneNumber(
        body.phone || body.recipientPhone || req.query?.phone || ''
      );

      const matched = findCustomerUser(userId, phone);
      const accountStatus: AccountStatus = matched
        ? matched.accountStatus || (matched.status === 'locked' ? 'suspended' : 'active')
        : 'active';
      const violationCount = Math.max(0, Number(matched?.violationCount ?? 0));

      (req as Request & { accountCheck?: AccountStatusCheckContext }).accountCheck = {
        user: matched,
        accountStatus,
        violationCount,
      };

      if (blockSuspended && accountStatus === 'suspended') {
        res.status(403).json({
          error: SUSPENDED_ACCOUNT_ERROR_MSG,
          code: 'ACCOUNT_SUSPENDED',
          accountStatus: 'suspended',
          violationCount,
        });
        return;
      }

      next();
    };
  };

  const VALID_VIOLATION_TYPES = new Set<string>([
    'not_received',
    'no_answer',
    'cancelled_too_much',
    'other',
  ]);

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
    const envPass = process.env.STAFF_PASSCODE?.trim() || '151204';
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

  // 1c-customer-auth. POST /api/auth/login & GET /api/users/:userId/status
  app.post('/api/auth/login', checkAccountStatus({ blockSuspended: true }), (req, res) => {
    const body = req.body || {};
    const phone = normalizePhoneNumber(body.phone);
    const provider = body.provider ? String(body.provider) : 'phone';
    const isNewRegistration = Boolean(body.isNewRegistration);
    const requestedName = String(body.name || '').trim();

    if (provider === 'phone' && !/^0\d{9}$/.test(phone)) {
      res.status(400).json({
        error: 'Số điện thoại không hợp lệ — vui lòng nhập đúng 10 chữ số (VD: 0908123456).',
      });
      return;
    }

    const accountCheck = (req as Request & { accountCheck?: AccountStatusCheckContext }).accountCheck;
    let customer =
      accountCheck?.user ||
      findCustomerUser(
        provider !== 'phone' && !phone ? 'cus-01' : undefined,
        phone || (provider !== 'phone' ? '0908123456' : '')
      );

    if (!customer) {
      const newUserId =
        phone === '0908123456'
          ? 'cus-01'
          : `usr-${Date.now()}`;
      customer = normalizeCustomerReputation({
        id: newUserId,
        name:
          requestedName ||
          (phone === '0908123456' ? INITIAL_USER_PROFILE.name : 'Thành viên DAU'),
        phone: phone || '0908123456',
        email: 'member@dau.vn',
        tier: 'Thành viên DAU Mới',
        points: isNewRegistration ? 50 : 0,
        status: 'active',
        violationCount: 0,
        accountStatus: 'active',
        joinedDate: new Date().toLocaleDateString('vi-VN'),
        favoriteDrink: 'Chưa đặt món',
        tasteTags: [],
        role: 'customer',
      });
      store.users = [customer, ...store.users];
      persistStore(store);
      void upsertCustomerUserMysql(customer);
    }

    const normalized = normalizeCustomerReputation(customer);
    if (normalized.accountStatus === 'suspended') {
      res.status(403).json({
        error: SUSPENDED_ACCOUNT_ERROR_MSG,
        code: 'ACCOUNT_SUSPENDED',
        accountStatus: 'suspended',
        violationCount: normalized.violationCount ?? 3,
      });
      return;
    }

    const warningMessage =
      normalized.accountStatus === 'warning'
        ? `Cảnh báo: Bạn đã có ${normalized.violationCount ?? 1} lần vi phạm chính sách nhận hàng. Tài khoản sẽ bị khóa nếu vi phạm lần thứ 3.`
        : null;

    res.json({
      ok: true,
      user: normalized,
      accountWarning: warningMessage,
    });
  });

  app.get('/api/users/:userId/status', (req, res) => {
    const rawUserId = decodeURIComponent(String(req.params.userId || '')).trim();
    const phone = normalizePhoneNumber(req.query.phone);
    const matched = findCustomerUser(rawUserId, phone);
    if (!matched) {
      res.json({
        userId: rawUserId,
        violationCount: 0,
        accountStatus: 'active' as AccountStatus,
        status: 'active' as const,
        warningMessage: null,
      });
      return;
    }
    const normalized = normalizeCustomerReputation(matched);
    const violationCount = normalized.violationCount ?? 0;
    const accountStatus = normalized.accountStatus ?? 'active';
    res.json({
      userId: normalized.id,
      violationCount,
      accountStatus,
      status: normalized.status,
      warningMessage:
        accountStatus === 'warning'
          ? `Cảnh báo: Bạn đã có ${violationCount} lần vi phạm chính sách nhận hàng. Tài khoản sẽ bị khóa nếu vi phạm lần thứ 3.`
          : accountStatus === 'suspended'
          ? SUSPENDED_ACCOUNT_ERROR_MSG
          : null,
    });
  });

  // 1d. POST /api/orders - Tạo đơn hàng mới (hỗ trợ cả Thành viên và Khách vãng lai với user_id = null)
  app.post('/api/orders', checkAccountStatus({ blockSuspended: true }), (req, res) => {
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

    const recipientName = String(incoming.recipientName || '').trim();
    const recipientPhone = normalizePhoneNumber(incoming.recipientPhone || '');
    const deliveryAddress = String(incoming.deliveryAddress || '').trim();
    const paymentMethod = String(incoming.paymentMethod || 'Tiền mặt khi nhận hàng').trim();
    const recipientEmail = String(incoming.recipientEmail || '').trim();
    const isVnPay = paymentMethod.toLowerCase().includes('vnpay');

    if (recipientName.length < 2) {
      res.status(400).json({ error: 'Vui lòng nhập họ tên người nhận hợp lệ.' });
      return;
    }
    if (!/^0\d{9}$/.test(recipientPhone)) {
      res.status(400).json({ error: 'Số điện thoại nhận hàng phải gồm đúng 10 chữ số.' });
      return;
    }
    if (deliveryAddress.length < 4) {
      res.status(400).json({ error: 'Vui lòng nhập địa chỉ giao hàng đầy đủ.' });
      return;
    }
    if (isVnPay && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
      res.status(400).json({ error: 'Vui lòng nhập Email hợp lệ để nhận hóa đơn VNPay.' });
      return;
    }

    const accountCheck = (req as Request & { accountCheck?: AccountStatusCheckContext }).accountCheck;
    const isExplicitGuest =
      Boolean(incoming.isGuestOrder) ||
      incoming.userId === null ||
      incoming.userId === undefined ||
      String(incoming.userId || '').trim() === '';
    const resolvedCustomer = isExplicitGuest
      ? undefined
      : accountCheck?.user || findCustomerUser(incoming.userId, recipientPhone);
    const resolvedUserId = isExplicitGuest
      ? null
      : String(incoming.userId || resolvedCustomer?.id || '').trim() || null;
    const resolvedGuestSessionId = isExplicitGuest
      ? String(incoming.guestSessionId || '').trim() || null
      : null;

    const nowIso = new Date().toISOString();
    const generatedTrackingToken = crypto.randomBytes(16).toString('hex');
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
      userId: resolvedUserId,
      guestSessionId: resolvedGuestSessionId,
      isGuestOrder: resolvedUserId === null,
      trackingToken: generatedTrackingToken,
      recipientName,
      recipientPhone,
      recipientEmail: recipientEmail || null,
      deliveryAddress,
      paymentMethod,
      paymentStatus: 'unpaid',
      paymentStatusLabel: 'Chưa thanh toán',
      createdAt: nowIso,
      pendingTimeoutMinutes: PENDING_TIMEOUT_MINUTES,
      promotionId: incoming.promotionId ?? null,
      promotionCode: incoming.promotionCode ?? null,
      stockDeducted: false,
      status: 'pending',
      statusLabel: ORDER_STATUS_META.pending.label,
      timeline: initialTimeline,
    };

    const existingOrder = store.orders.find((o) => o.id === normalizedOrder.id);
    if (!existingOrder) {
      store.orders = [normalizedOrder, ...store.orders];

      if (normalizedOrder.userId) {
        pushNotificationToStore(store, {
          userId: normalizedOrder.userId,
          title: `Đơn hàng ${normalizedOrder.id} đã được tiếp nhận`,
          message: 'Đơn hàng của bạn đã gửi đến quán và đang chờ nhân viên xác nhận.',
          type: 'order',
          severity: 'info',
          audience: 'customer',
          orderId: normalizedOrder.id,
        });
      }
      pushNotificationToStore(store, {
        userId: 'ROLE_STAFF',
        title: `Đơn hàng mới ${normalizedOrder.id}`,
        message: `${normalizedOrder.recipientName}${normalizedOrder.userId ? '' : ' (Khách vãng lai)'} vừa đặt ${normalizedOrder.items.length} món (${normalizedOrder.total.toLocaleString('vi-VN')}đ).`,
        type: 'order',
        severity: 'info',
        audience: 'staff',
        orderId: normalizedOrder.id,
      });
      pushNotificationToStore(store, {
        userId: 'ROLE_ADMIN',
        title: `Đơn hàng mới ${normalizedOrder.id}`,
        message: `${normalizedOrder.userId ? 'Khách' : 'Khách vãng lai'} ${normalizedOrder.recipientName} đặt đơn ${normalizedOrder.total.toLocaleString('vi-VN')}đ.`,
        type: 'order',
        severity: 'info',
        audience: 'admin',
        orderId: normalizedOrder.id,
      });

      persistStore(store);
      void insertOrderMysql(normalizedOrder);
      console.log(
        `🔔 [THÔNG BÁO] Đơn hàng mới ${normalizedOrder.id} từ ${normalizedOrder.recipientName} (user_id=${normalizedOrder.userId ?? 'NULL'})`
      );
    }

    const cacheActorId = normalizedOrder.userId || normalizedOrder.guestSessionId;
    if (cacheActorId) {
      invalidateRecommendationCache(cacheActorId);
    }

    const warningMsg =
      accountCheck?.accountStatus === 'warning'
        ? `Cảnh báo: Bạn đã có ${accountCheck.violationCount} lần vi phạm chính sách nhận hàng. Vui lòng nhận hàng đúng hẹn để tránh bị khóa tài khoản.`
        : null;

    const finalOrder = existingOrder || normalizedOrder;
    res.status(201).json({
      ok: true,
      orderId: finalOrder.id,
      trackingToken: finalOrder.trackingToken || generatedTrackingToken,
      order: finalOrder,
      totalOrders: store.orders.length,
      accountStatus: accountCheck?.accountStatus || 'active',
      violationCount: accountCheck?.violationCount || 0,
      accountWarning: warningMsg,
    });
  });

  // 1e. GET /api/orders & GET /api/orders/:orderId - Tra cứu danh sách đơn và chi tiết + timeline realtime
  const isAuthorizedOrderViewer = (
    req: Request,
    order: Order,
    providedToken: string,
    providedUserId: string,
    providedPhone: string
  ): { authorized: boolean; reason?: string } => {
    const authHeader = String(req.headers.authorization || '');
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const staffSession = bearer ? verifyStaffToken(bearer) : null;
    if (staffSession) {
      return { authorized: true };
    }

    if (providedToken) {
      if (order.trackingToken && safeEqualString(providedToken, order.trackingToken)) {
        return { authorized: true };
      }
      return {
        authorized: false,
        reason: 'Mã xác thực theo dõi đơn hàng không hợp lệ hoặc đã hết hạn.',
      };
    }

    if (order.isGuestOrder || !order.userId) {
      return {
        authorized: false,
        reason: 'Vui lòng mở đúng liên kết theo dõi đơn hàng để xem chi tiết.',
      };
    }

    if (providedUserId && order.userId === providedUserId) {
      return { authorized: true };
    }
    const normOrderPhone = normalizePhoneNumber(order.recipientPhone || '');
    const normProvidedPhone = normalizePhoneNumber(providedPhone);
    if (normProvidedPhone && normOrderPhone && normProvidedPhone === normOrderPhone) {
      return { authorized: true };
    }

    return {
      authorized: false,
      reason: 'Bạn không có quyền truy cập chi tiết đơn hàng này.',
    };
  };

  app.get('/api/orders', (_req, res) => {
    void runStuckOrderCheck();
    const enriched = store.orders.map((o) =>
      sanitizeOrderForPublicResponse({
        ...o,
        pendingTimeoutMinutes: PENDING_TIMEOUT_MINUTES,
        createdAt: o.createdAt || (
          ensureOrderTimeline(o).find((entry) => entry.status === 'pending')?.time ||
          o.date
        ),
        timeline: ensureOrderTimeline(o),
      })
    );
    res.json({ orders: enriched, total: enriched.length });
  });

  app.get('/api/orders/:orderId', (req, res) => {
    void runStuckOrderCheck();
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

    const token = String(req.query.token || '').trim();
    const userId = String(req.query.userId || '').trim();
    const phone = String(req.query.phone || '').trim();
    const authCheck = isAuthorizedOrderViewer(req, found, token, userId, phone);
    if (!authCheck.authorized) {
      res.status(403).json({ error: authCheck.reason || 'Không có quyền truy cập đơn hàng này.' });
      return;
    }

    res.json({
      order: sanitizeOrderForPublicResponse({
        ...found,
        pendingTimeoutMinutes: PENDING_TIMEOUT_MINUTES,
        createdAt: found.createdAt || (
          ensureOrderTimeline(found).find((entry) => entry.status === 'pending')?.time ||
          found.date
        ),
        timeline: ensureOrderTimeline(found),
      }),
    });
  });

  const handleCustomerSelfCancel = (req: Request, res: Response) => {
    const rawId = decodeURIComponent(String(req.params.orderId || '')).trim();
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

    const currentOrder = store.orders[orderIdx];
    const token = String(req.body?.token || req.query?.token || '').trim();
    const userId = String(req.body?.userId || req.query?.userId || '').trim();
    const phone = String(req.body?.phone || req.query?.phone || '').trim();
    const authCheck = isAuthorizedOrderViewer(req, currentOrder, token, userId, phone);
    if (!authCheck.authorized) {
      res.status(403).json({
        error: authCheck.reason || 'Bạn không có quyền hủy đơn hàng này.',
      });
      return;
    }

    if (currentOrder.status !== 'pending') {
      res.status(409).json({
        error:
          'Đơn hàng đã được quán xác nhận hoặc đang xử lý, không thể tự hủy. Vui lòng gọi 1900 6868 để được hỗ trợ.',
      });
      return;
    }

    const reason =
      String(req.body?.reason || '')
        .trim()
        .slice(0, 200) || 'Khách hàng chủ động hủy đơn trước khi quán xác nhận';
    const nowIso = new Date().toISOString();
    const nextTimeline: OrderTimelineEntry[] = [
      ...ensureOrderTimeline(currentOrder),
      {
        status: 'cancelled',
        time: nowIso,
        message: `Khách hàng đã hủy đơn — Lý do: ${reason}`,
      },
    ];

    const updatedOrder: Order = {
      ...currentOrder,
      status: 'cancelled',
      statusLabel: ORDER_STATUS_META.cancelled.label,
      cancelReason: reason,
      isDelayed: false,
      timeline: nextTimeline,
    };

    store.orders[orderIdx] = updatedOrder;
    if (updatedOrder.userId) {
      pushNotificationToStore(store, {
        userId: updatedOrder.userId,
        title: `Đã hủy đơn hàng ${updatedOrder.id}`,
        message: `Lý do: ${reason}`,
        type: 'order',
        severity: 'warning',
        audience: 'customer',
        orderId: updatedOrder.id,
      });
    }
    pushNotificationToStore(store, {
      userId: 'ROLE_STAFF',
      title: `Khách đã hủy đơn ${updatedOrder.id}`,
      message: `${updatedOrder.recipientName} vừa tự hủy đơn khi đang chờ xác nhận. Lý do: ${reason}`,
      type: 'order',
      severity: 'warning',
      audience: 'staff',
      orderId: updatedOrder.id,
    });
    pushNotificationToStore(store, {
      userId: 'ROLE_ADMIN',
      title: `Khách đã hủy đơn ${updatedOrder.id}`,
      message: `${updatedOrder.recipientName} đã hủy đơn ${updatedOrder.id}.`,
      type: 'order',
      severity: 'warning',
      audience: 'admin',
      orderId: updatedOrder.id,
    });

    persistStore(store);
    void updateOrderStatusMysql(
      updatedOrder.id,
      'cancelled',
      currentOrder.staffId || '',
      currentOrder.staffName || '',
      nextTimeline,
      { cancelReason: reason, isDelayed: false }
    );

    res.json({
      ok: true,
      order: sanitizeOrderForPublicResponse(updatedOrder),
    });
  };

  app.post('/api/orders/:orderId/cancel', handleCustomerSelfCancel);
  app.patch('/api/orders/:orderId/cancel', handleCustomerSelfCancel);

  // ============================================================================
  // 1e-bis. VNPAY SANDBOX PAYMENT APIs (Tạo URL thanh toán + Xác thực Return/IPN)
  // ============================================================================
  const formatVnPayDate = (d: Date): string => {
    const vn = new Date(d.getTime() + 7 * 60 * 60 * 1000);
    const pad = (n: number) => String(n).padStart(2, '0');
    return (
      `${vn.getUTCFullYear()}${pad(vn.getUTCMonth() + 1)}${pad(vn.getUTCDate())}` +
      `${pad(vn.getUTCHours())}${pad(vn.getUTCMinutes())}${pad(vn.getUTCSeconds())}`
    );
  };

  const formatVnPayReadableTime = (raw: string): string => {
    if (!/^\d{14}$/.test(raw)) return raw || '';
    const y = raw.slice(0, 4);
    const m = raw.slice(4, 6);
    const d = raw.slice(6, 8);
    const hh = raw.slice(8, 10);
    const mm = raw.slice(10, 12);
    const ss = raw.slice(12, 14);
    return `${hh}:${mm}:${ss} - ${d}/${m}/${y}`;
  };

  const buildSortedVnpSignData = (rawParams: Record<string, string>): string => {
    const keys = Object.keys(rawParams)
      .filter((k) => {
        if (!k || k === 'vnp_SecureHash' || k === 'vnp_SecureHashType') return false;
        const val = rawParams[k];
        return val !== undefined && val !== null && val !== '';
      })
      .sort();
    return keys
      .map(
        (k) =>
          `${encodeURIComponent(k)}=${encodeURIComponent(rawParams[k]).replace(/%20/g, '+')}`
      )
      .join('&');
  };

  const signVnpSha512 = (signData: string, secret: string): string =>
    crypto
      .createHmac('sha512', secret)
      .update(Buffer.from(signData, 'utf-8'))
      .digest('hex');

  const getVnPayConfig = () => {
    const tmnCode = String(process.env.VNP_TMN_CODE || '').trim();
    const hashSecret = String(process.env.VNP_HASH_SECRET || '').trim();
    const vnpUrl =
      String(process.env.VNP_URL || '').trim() ||
      'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html';
    const isRealSandbox = Boolean(tmnCode && hashSecret);
    const isSandboxGateway = !isRealSandbox || vnpUrl.toLowerCase().includes('sandbox');
    return {
      tmnCode,
      hashSecret,
      vnpUrl,
      isRealSandbox,
      isSandboxGateway,
      effectiveSecret: hashSecret || SESSION_SIGNING_KEY,
    };
  };

  const resolveRequestOrigin = (req: Request): string => {
    const protoHeader = String(req.headers['x-forwarded-proto'] || req.protocol || 'http')
      .split(',')[0]
      .trim();
    const hostHeader = String(req.headers['x-forwarded-host'] || req.get('host') || 'localhost:3000')
      .split(',')[0]
      .trim();
    const safeProto = protoHeader === 'https' ? 'https' : 'http';
    return `${safeProto}://${hostHeader}`;
  };

  const createSandboxPreviewSig = (orderId: string, txnRef: string, amountVnd: number): string =>
    crypto
      .createHmac('sha256', SESSION_SIGNING_KEY)
      .update(`${orderId}|${txnRef}|${amountVnd}`)
      .digest('hex');

  const resolveVnpayErrorMessage = (code: string): string => {
    switch (code) {
      case '07':
        return 'Trừ tiền thành công nhưng giao dịch bị nghi ngờ (liên quan tới lừa đảo, giao dịch bất thường).';
      case '09':
        return 'Thẻ/Tài khoản chưa đăng ký dịch vụ InternetBanking tại ngân hàng.';
      case '10':
        return 'Khách hàng xác thực thông tin thẻ/tài khoản không đúng quá 3 lần.';
      case '11':
        return 'Đã hết hạn chờ thanh toán. Vui lòng thực hiện lại giao dịch.';
      case '12':
        return 'Thẻ/Tài khoản của khách hàng đang bị khóa.';
      case '13':
        return 'Quý khách nhập sai mật khẩu xác thực giao dịch (OTP).';
      case '24':
        return 'Khách hàng đã hủy giao dịch thanh toán VNPay.';
      case '51':
        return 'Tài khoản của quý khách không đủ số dư để thực hiện giao dịch.';
      case '65':
        return 'Tài khoản của quý khách đã vượt quá hạn mức giao dịch trong ngày.';
      case '75':
        return 'Ngân hàng thanh toán đang bảo trì.';
      case '79':
        return 'Quý khách nhập sai mật khẩu thanh toán quá số lần quy định.';
      default:
        return `Giao dịch thanh toán VNPay không thành công (Mã phản hồi: ${code || 'UNKNOWN'}).`;
    }
  };

  app.post('/api/payment/create_payment_url', (req, res) => {
    const rawOrderId = String(req.body?.orderId || '').trim();
    const token = String(req.body?.token || '').trim();
    const userId = String(req.body?.userId || '').trim();
    const phone = String(req.body?.phone || '').trim();
    const bankCode = String(req.body?.bankCode || '').trim();
    const inIframe = Boolean(req.body?.inIframe);

    if (!rawOrderId) {
      res.status(400).json({ ok: false, error: 'Thiếu mã đơn hàng để tạo thanh toán VNPay.' });
      return;
    }

    const normalizedLookup = rawOrderId.replace(/^#/, '').toLowerCase();
    const orderIdx = store.orders.findIndex(
      (o) =>
        o.id.toLowerCase() === rawOrderId.toLowerCase() ||
        o.id.replace(/^#/, '').toLowerCase() === normalizedLookup
    );
    if (orderIdx < 0) {
      res.status(404).json({ ok: false, error: 'Không tìm thấy đơn hàng.' });
      return;
    }

    const order = store.orders[orderIdx];
    const authCheck = isAuthorizedOrderViewer(req, order, token, userId, phone);
    if (!authCheck.authorized) {
      res.status(403).json({
        ok: false,
        error: authCheck.reason || 'Bạn không có quyền thanh toán đơn hàng này.',
      });
      return;
    }

    if (order.status === 'cancelled') {
      res.status(409).json({ ok: false, error: 'Đơn hàng đã bị hủy, không thể thanh toán.' });
      return;
    }
    if (order.paymentStatus === 'paid') {
      res.status(409).json({ ok: false, error: 'Đơn hàng này đã được thanh toán trước đó.' });
      return;
    }

    const amountVnd = Math.max(1000, Math.round(Number(order.total) || 0));
    const cleanRefPrefix = order.id.replace(/[^A-Za-z0-9]/g, '') || 'DAUORDER';
    const txnRef = `${cleanRefPrefix}_${Date.now()}`;
    store.orders[orderIdx] = {
      ...order,
      vnpayTxnRef: txnRef,
      paymentStatus: 'unpaid',
      paymentStatusLabel: 'Chờ thanh toán VNPay',
    };
    persistStore(store);
    void updateOrderPaymentMysql(order.id, {
      paymentStatus: 'unpaid',
      vnpayTxnRef: txnRef,
    });

    const cfg = getVnPayConfig();
    const requestOrigin = resolveRequestOrigin(req);
    const envReturnUrl = String(process.env.VNP_RETURN_URL || '').trim();
    const hasStaleNgrokReturn = /ngrok/i.test(envReturnUrl);
    const returnUrl =
      envReturnUrl && !hasStaleNgrokReturn
        ? envReturnUrl
        : `${requestOrigin}/payment/vnpay-return`;

    const useEmbeddedSandbox =
      !cfg.isRealSandbox ||
      (cfg.isSandboxGateway && (inIframe || hasStaleNgrokReturn));

    if (!useEmbeddedSandbox) {
      const forwardedIp = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
      const clientIp = forwardedIp || req.socket.remoteAddress || '127.0.0.1';
      const vnpParams: Record<string, string> = {
        vnp_Version: '2.1.0',
        vnp_Command: 'pay',
        vnp_TmnCode: cfg.tmnCode,
        vnp_Locale: 'vn',
        vnp_CurrCode: 'VND',
        vnp_TxnRef: txnRef,
        vnp_OrderInfo: `Thanh toan don hang ${cleanRefPrefix} tai DAU Tea`,
        vnp_OrderType: 'other',
        vnp_Amount: String(amountVnd * 100),
        vnp_ReturnUrl: returnUrl,
        vnp_IpAddr: clientIp === '::1' ? '127.0.0.1' : clientIp,
        vnp_CreateDate: formatVnPayDate(new Date()),
      };
      if (bankCode) {
        vnpParams.vnp_BankCode = bankCode;
      }

      const signData = buildSortedVnpSignData(vnpParams);
      const secureHash = signVnpSha512(signData, cfg.hashSecret);
      const paymentUrl = `${cfg.vnpUrl}?${signData}&vnp_SecureHash=${secureHash}`;

      res.json({
        ok: true,
        mode: 'vnpay_sandbox',
        paymentUrl,
        txnRef,
        orderId: order.id,
        amount: amountVnd,
      });
      return;
    }

    // Chế độ VNPay Sandbox tích hợp (hoạt động ổn định trong iframe / preview / khi chưa trỏ domain công khai)
    const sig = createSandboxPreviewSig(order.id, txnRef, amountVnd);
    const previewQuery = new URLSearchParams({
      orderId: order.id,
      txnRef,
      amount: String(amountVnd),
      sig,
    });
    if (order.recipientEmail) {
      previewQuery.set('email', order.recipientEmail);
    }

    res.json({
      ok: true,
      mode: 'local_sandbox_preview',
      paymentUrl: `/vnpay-sandbox?${previewQuery.toString()}`,
      txnRef,
      orderId: order.id,
      amount: amountVnd,
    });
  });

  app.post('/api/payment/sandbox_complete', (req, res) => {
    const cfg = getVnPayConfig();
    if (!cfg.isSandboxGateway) {
      res.status(400).json({
        ok: false,
        error: 'Hệ thống đang dùng cổng VNPay Production, không hỗ trợ mô phỏng Sandbox.',
      });
      return;
    }

    const orderId = String(req.body?.orderId || '').trim();
    const txnRef = String(req.body?.txnRef || '').trim();
    const amountVnd = Math.round(Number(req.body?.amount) || 0);
    const sig = String(req.body?.sig || '').trim();
    const bankCode = String(req.body?.bankCode || 'NCB').trim() || 'NCB';
    const outcome = String(req.body?.outcome || 'success').trim();

    const expectedSig = createSandboxPreviewSig(orderId, txnRef, amountVnd);
    if (!orderId || !txnRef || !amountVnd || !safeEqualString(sig, expectedSig)) {
      res.status(403).json({
        ok: false,
        error: 'Phiên giao dịch VNPay Sandbox không hợp lệ hoặc đã bị chỉnh sửa.',
      });
      return;
    }

    const responseCode = outcome === 'success' ? '00' : '24';
    const payDate = formatVnPayDate(new Date());
    const transactionNo = outcome === 'success' ? `${Math.floor(14000000 + Math.random() * 85000000)}` : '0';
    const cleanPrefix = orderId.replace(/[^A-Za-z0-9]/g, '') || 'DAUORDER';

    const returnParams: Record<string, string> = {
      vnp_Amount: String(amountVnd * 100),
      vnp_BankCode: bankCode,
      vnp_BankTranNo: outcome === 'success' ? `VNP${Date.now().toString().slice(-8)}` : '',
      vnp_CardType: 'ATM',
      vnp_OrderInfo: `Thanh toan don hang ${cleanPrefix} tai DAU Tea`,
      vnp_PayDate: payDate,
      vnp_ResponseCode: responseCode,
      vnp_TmnCode: cfg.tmnCode || 'SANDBOX_PREVIEW',
      vnp_TransactionNo: transactionNo,
      vnp_TransactionStatus: responseCode,
      vnp_TxnRef: txnRef,
    };

    const signData = buildSortedVnpSignData(returnParams);
    const secureHash = signVnpSha512(signData, cfg.effectiveSecret);

    res.json({
      ok: true,
      returnUrl: `/payment/vnpay-return?${signData}&vnp_SecureHash=${secureHash}`,
    });
  });

  const handleVnpayCallback = (req: Request, res: Response, isIpn: boolean) => {
    const cfg = getVnPayConfig();
    const rawParams: Record<string, string> = {};
    for (const [k, v] of Object.entries(req.query)) {
      if (k.startsWith('vnp_') && typeof v === 'string') {
        rawParams[k] = v;
      }
    }

    const receivedHash = rawParams.vnp_SecureHash || '';
    const signData = buildSortedVnpSignData(rawParams);
    const computedHash = signVnpSha512(signData, cfg.effectiveSecret);

    if (!receivedHash || !safeEqualString(receivedHash.toLowerCase(), computedHash.toLowerCase())) {
      if (isIpn) {
        res.json({ RspCode: '97', Message: 'Invalid Checksum' });
      } else {
        res.status(400).json({
          ok: false,
          success: false,
          error: 'Chữ ký số VNPay (vnp_SecureHash) không hợp lệ. Giao dịch bị từ chối.',
        });
      }
      return;
    }

    const txnRef = rawParams.vnp_TxnRef || '';
    const vnpAmount = Number(rawParams.vnp_Amount || 0);
    const responseCode = rawParams.vnp_ResponseCode || '';
    const transactionStatus = rawParams.vnp_TransactionStatus || responseCode;
    const transactionNo = rawParams.vnp_TransactionNo || '';
    const payDate = rawParams.vnp_PayDate || formatVnPayDate(new Date());
    const bankCode = rawParams.vnp_BankCode || '';

    const txnOrderPrefix = txnRef.split('_')[0]?.toLowerCase() || '';
    const orderIdx = store.orders.findIndex(
      (o) =>
        (o.vnpayTxnRef && o.vnpayTxnRef === txnRef) ||
        (txnOrderPrefix && o.id.replace(/[^A-Za-z0-9]/g, '').toLowerCase() === txnOrderPrefix)
    );

    if (orderIdx < 0) {
      if (isIpn) {
        res.json({ RspCode: '01', Message: 'Order not found' });
      } else {
        res.status(404).json({
          ok: false,
          success: false,
          error: 'Không tìm thấy đơn hàng tương ứng với mã giao dịch VNPay.',
        });
      }
      return;
    }

    const currentOrder = store.orders[orderIdx];
    const expectedVnpAmount = Math.max(1000, Math.round(Number(currentOrder.total) || 0)) * 100;
    if (!Number.isFinite(vnpAmount) || vnpAmount !== expectedVnpAmount) {
      if (isIpn) {
        res.json({ RspCode: '04', Message: 'Invalid amount' });
      } else {
        res.status(400).json({
          ok: false,
          success: false,
          error: 'Số tiền thanh toán từ VNPay không khớp với giá trị đơn hàng.',
        });
      }
      return;
    }

    const isSuccess = responseCode === '00' && transactionStatus === '00';
    const alreadyPaid = currentOrder.paymentStatus === 'paid';
    const nowIso = new Date().toISOString();

    let updatedOrder = currentOrder;
    if (isSuccess && !alreadyPaid) {
      const emailPart = currentOrder.recipientEmail
        ? ` — Hóa đơn đã được gửi đến email ${currentOrder.recipientEmail}`
        : '';
      const nextTimeline: OrderTimelineEntry[] = [
        ...ensureOrderTimeline(currentOrder),
        {
          status: currentOrder.status,
          time: nowIso,
          message: `Thanh toán VNPay thành công (Mã GD: ${transactionNo || txnRef})${emailPart}`,
        },
      ];
      updatedOrder = {
        ...currentOrder,
        paymentStatus: 'paid',
        paymentStatusLabel: 'Đã thanh toán',
        vnpayTransactionNo: transactionNo || txnRef,
        vnpayTxnRef: txnRef,
        vnpayPayDate: payDate,
        vnpayBankCode: bankCode || 'VNPAY',
        vnpayResponseCode: '00',
        invoiceEmailSent: Boolean(currentOrder.recipientEmail),
        timeline: nextTimeline,
      };
      store.orders[orderIdx] = updatedOrder;

      pushNotificationToStore(store, {
        userId: 'ROLE_STAFF',
        title: `Đơn ${updatedOrder.id} đã thanh toán VNPay`,
        message: `Khách ${updatedOrder.recipientName} đã thanh toán ${updatedOrder.total.toLocaleString('vi-VN')}đ qua VNPay (Mã GD: ${transactionNo || txnRef}).`,
        type: 'order',
        severity: 'info',
        audience: 'staff',
        orderId: updatedOrder.id,
      });
      if (updatedOrder.userId) {
        pushNotificationToStore(store, {
          userId: updatedOrder.userId,
          title: `Thanh toán VNPay thành công (${updatedOrder.id})`,
          message: updatedOrder.recipientEmail
            ? `Hóa đơn giao dịch ${transactionNo || txnRef} đã được gửi tới ${updatedOrder.recipientEmail}.`
            : `Giao dịch ${transactionNo || txnRef} đã được xác nhận.`,
          type: 'order',
          severity: 'info',
          audience: 'customer',
          orderId: updatedOrder.id,
        });
      }

      persistStore(store);
      void updateOrderPaymentMysql(updatedOrder.id, {
        paymentStatus: 'paid',
        vnpayTransactionNo: updatedOrder.vnpayTransactionNo,
        vnpayTxnRef: updatedOrder.vnpayTxnRef,
        vnpayPayDate: updatedOrder.vnpayPayDate,
        vnpayBankCode: updatedOrder.vnpayBankCode,
        vnpayResponseCode: '00',
        timeline: nextTimeline,
      });
    } else if (!isSuccess && !alreadyPaid && currentOrder.paymentStatus !== 'failed') {
      const failReason = resolveVnpayErrorMessage(responseCode);
      const nextTimeline: OrderTimelineEntry[] = [
        ...ensureOrderTimeline(currentOrder),
        {
          status: currentOrder.status,
          time: nowIso,
          message: `Thanh toán VNPay thất bại: ${failReason}`,
        },
      ];
      updatedOrder = {
        ...currentOrder,
        paymentStatus: 'failed',
        paymentStatusLabel: 'Thanh toán thất bại',
        vnpayTransactionNo: transactionNo || null,
        vnpayTxnRef: txnRef,
        vnpayPayDate: payDate,
        vnpayBankCode: bankCode || null,
        vnpayResponseCode: responseCode,
        timeline: nextTimeline,
      };
      store.orders[orderIdx] = updatedOrder;
      persistStore(store);
      void updateOrderPaymentMysql(updatedOrder.id, {
        paymentStatus: 'failed',
        vnpayTransactionNo: updatedOrder.vnpayTransactionNo,
        vnpayTxnRef: updatedOrder.vnpayTxnRef,
        vnpayPayDate: updatedOrder.vnpayPayDate,
        vnpayBankCode: updatedOrder.vnpayBankCode,
        vnpayResponseCode: responseCode,
        timeline: nextTimeline,
      });
    }

    if (isIpn) {
      res.json({ RspCode: '00', Message: 'Confirm Success' });
      return;
    }

    const emailNotice =
      isSuccess && updatedOrder.recipientEmail
        ? `Hóa đơn đã được gửi đến email của bạn (${updatedOrder.recipientEmail}).`
        : null;

    res.json({
      ok: true,
      success: isSuccess,
      order: sanitizeOrderForPublicResponse(updatedOrder),
      trackingToken: updatedOrder.trackingToken || null,
      transactionNo: updatedOrder.vnpayTransactionNo || transactionNo || txnRef,
      txnRef,
      amount: updatedOrder.total,
      payDate,
      formattedPayDate: formatVnPayReadableTime(payDate),
      bankCode: updatedOrder.vnpayBankCode || bankCode || 'VNPAY',
      responseCode,
      message: isSuccess
        ? 'Thanh toán thành công qua cổng VNPay Sandbox.'
        : resolveVnpayErrorMessage(responseCode),
      invoiceEmail: updatedOrder.recipientEmail || null,
      emailNotice,
    });
  };

  app.get('/api/payment/vnpay_return', (req, res) => {
    const acceptHeader = String(req.headers.accept || '');
    const isBrowserNavigation =
      acceptHeader.includes('text/html') && !acceptHeader.includes('application/json');
    if (isBrowserNavigation) {
      const qs = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
      res.redirect(`/payment/vnpay-return${qs}`);
      return;
    }
    handleVnpayCallback(req, res, false);
  });

  app.get('/api/payment/vnpay_ipn', (req, res) => {
    handleVnpayCallback(req, res, true);
  });

  // 1f. STAFF APIs: GET /api/staff/orders, GET /api/staff/notifications, PATCH /api/staff/orders/:orderId/status
  app.get('/api/staff/orders', requireStaffAuth, (req, res) => {
    void runStuckOrderCheck();
    const rawTab = String(req.query.tab || 'barista');
    const tab =
      rawTab === 'delivery'
        ? 'delivery'
        : rawTab === 'cancelled'
        ? 'cancelled'
        : 'barista';
    const reportedOrderIds = new Set(
      store.violationLogs
        .map((v) => v.orderId)
        .filter((id): id is string => Boolean(id))
    );
    const matching = store.orders
      .filter((o) => {
        if (tab === 'barista') return isBaristaStatus(o.status);
        if (tab === 'delivery') return isDeliveryStatus(o.status);
        return o.status === 'cancelled';
      })
      .map((o) => ({
        ...o,
        timeline: ensureOrderTimeline(o),
        violationReported: reportedOrderIds.has(o.id),
      }))
      .sort((a, b) => Number(Boolean(b.isDelayed)) - Number(Boolean(a.isDelayed)));

    const baristaCount = store.orders.filter((o) => isBaristaStatus(o.status)).length;
    const deliveryCount = store.orders.filter((o) => isDeliveryStatus(o.status)).length;
    const cancelledCount = store.orders.filter((o) => o.status === 'cancelled').length;

    res.json({
      tab,
      orders: matching,
      counts: {
        barista: baristaCount,
        delivery: deliveryCount,
        cancelled: cancelledCount,
      },
    });
  });

  app.get('/api/staff/notifications', requireStaffAuth, (_req, res) => {
    void runStuckOrderCheck();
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

  // 1f-notif. NOTIFICATION CENTER APIs (Phân quyền theo role: customer / staff / admin)
  const resolveNotificationContext = (req: Request): {
    authorized: boolean;
    audience: NotificationAudience;
    targetUserIds: string[];
    isGuest: boolean;
  } => {
    const requestedRole = String(req.query.role || req.body?.role || 'customer').trim();
    const rawUserId = String(req.query.userId || req.body?.userId || '').trim();
    const authHeader = String(req.headers.authorization || '');
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

    if (requestedRole === 'admin' || requestedRole === 'staff') {
      const session = bearer ? verifyStaffToken(bearer) : null;
      if (!session) {
        return { authorized: false, audience: requestedRole, targetUserIds: [], isGuest: false };
      }
      if (requestedRole === 'admin' && session.role !== 'admin') {
        return { authorized: false, audience: 'admin', targetUserIds: [], isGuest: false };
      }
      const roleBucket = requestedRole === 'admin' ? 'ROLE_ADMIN' : 'ROLE_STAFF';
      return {
        authorized: true,
        audience: requestedRole,
        targetUserIds: Array.from(new Set([roleBucket, session.id])),
        isGuest: false,
      };
    }

    const isGuest = !rawUserId || rawUserId.startsWith('dau_sess_');
    if (isGuest) {
      const guestBucket = rawUserId || 'GUEST_PUBLIC';
      return {
        authorized: true,
        audience: 'customer',
        targetUserIds: [guestBucket],
        isGuest: true,
      };
    }

    return {
      authorized: true,
      audience: 'customer',
      targetUserIds: [rawUserId],
      isGuest: false,
    };
  };

  app.get('/api/notifications', (req, res) => {
    const ctx = resolveNotificationContext(req);
    if (!ctx.authorized) {
      res.status(401).json({ error: 'Vui lòng đăng nhập nhân viên hoặc quản trị để xem thông báo này.' });
      return;
    }

    if (ctx.audience === 'customer') {
      const primaryUserId = ctx.targetUserIds[0];
      // Đảm bảo mỗi khách hàng / phiên khách có sẵn thông báo khuyến mãi đang hoạt động
      const hasAnyPromo = store.notifications.some(
        (n) =>
          (n.audience || 'customer') === 'customer' &&
          n.userId === primaryUserId &&
          n.type === 'promo'
      );
      if (!hasAnyPromo) {
        pushNotificationToStore(store, {
          userId: primaryUserId,
          title: 'Ưu đãi dành riêng cho bạn tại DAU Tea',
          message: 'Mã giảm giá 20% cho đơn hàng tiếp theo của bạn — nhập DAUCLUB10 hoặc DAUXANH15.',
          type: 'promo',
          severity: 'info',
          audience: 'customer',
          promoCode: 'DAUCLUB10',
        });
        persistStore(store);
      }
    }

    const matched = store.notifications
      .filter((n) => {
        const aud = n.audience || 'customer';
        if (aud !== ctx.audience) return false;
        if (!ctx.targetUserIds.includes(n.userId)) return false;
        if (ctx.isGuest && n.type !== 'promo') return false;
        return true;
      })
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .slice(0, 40);

    const unreadCount = matched.filter((n) => !n.isRead).length;
    res.json({
      notifications: matched,
      unreadCount,
      audience: ctx.audience,
    });
  });

  app.patch('/api/notifications/read-all', async (req, res) => {
    const ctx = resolveNotificationContext(req);
    if (!ctx.authorized) {
      res.status(401).json({ error: 'Không có quyền thực hiện thao tác này.' });
      return;
    }

    let updatedCount = 0;
    store.notifications = store.notifications.map((n) => {
      const aud = n.audience || 'customer';
      if (
        aud === ctx.audience &&
        ctx.targetUserIds.includes(n.userId) &&
        (!ctx.isGuest || n.type === 'promo') &&
        !n.isRead
      ) {
        updatedCount += 1;
        return { ...n, isRead: true };
      }
      return n;
    });

    if (updatedCount > 0) {
      persistStore(store);
      await markAllNotificationsReadMysql(ctx.targetUserIds, ctx.audience);
    }

    res.json({ ok: true, updatedCount });
  });

  app.patch('/api/notifications/:id/read', async (req, res) => {
    const ctx = resolveNotificationContext(req);
    if (!ctx.authorized) {
      res.status(401).json({ error: 'Không có quyền thực hiện thao tác này.' });
      return;
    }
    const targetId = decodeURIComponent(String(req.params.id || '')).trim();
    const idx = store.notifications.findIndex((n) => String(n.id) === targetId);
    if (idx < 0) {
      res.status(404).json({ error: 'Không tìm thấy thông báo.' });
      return;
    }

    const found = store.notifications[idx];
    const aud = found.audience || 'customer';
    if (aud !== ctx.audience || !ctx.targetUserIds.includes(found.userId)) {
      res.status(403).json({ error: 'Bạn không có quyền cập nhật thông báo này.' });
      return;
    }

    const updated: AppNotification = { ...found, isRead: true };
    store.notifications[idx] = updated;
    persistStore(store);
    await markNotificationReadMysql(found.id);

    res.json({ ok: true, notification: updated });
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
  const NEXT_STAFF_STATUSES: Partial<Record<OrderStatus, OrderStatus[]>> = {
    pending: ['confirmed', 'cancelled'],
    confirmed: ['preparing', 'cancelled'],
    preparing: ['ready', 'cancelled'],
    ready: ['delivering', 'cancelled'],
    delivering: ['arrived', 'cancelled'],
    arrived: ['completed', 'cancelled'],
  };

  app.patch('/api/staff/orders/:orderId/status', requireStaffAuth, (req, res) => {
    void runStuckOrderCheck();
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
    if (!NEXT_STAFF_STATUSES[currentOrder.status]?.includes(nextStatus)) {
      res.status(409).json({
        error: `Không thể chuyển đơn từ "${currentOrder.status}" sang "${nextStatus}".`,
      });
      return;
    }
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
      isDelayed: false,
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
        isDelayed: false,
      }
    );

    if (updatedOrder.userId) {
      invalidateRecommendationCache(updatedOrder.userId);
      const statusMessages: Partial<Record<OrderStatus, { title: string; message: string; severity?: NotificationSeverity }>> = {
        confirmed: {
          title: `Đơn hàng ${updatedOrder.id} đã được xác nhận`,
          message: `Nhân viên ${staffName} đã tiếp nhận đơn hàng của bạn.`,
        },
        preparing: {
          title: `Đơn hàng ${updatedOrder.id} đang được pha chế`,
          message: 'Barista DAU Tea đang chuẩn bị những ly trà tươi ngon cho bạn.',
        },
        ready: {
          title: `Đơn hàng ${updatedOrder.id} đã pha chế xong`,
          message: 'Đơn hàng đã sẵn sàng bàn giao cho nhân viên giao hàng.',
        },
        delivering: {
          title: `Đơn hàng ${updatedOrder.id} đang được giao đến bạn`,
          message: `Shipper đang trên đường giao tới ${updatedOrder.deliveryAddress}.`,
        },
        arrived: {
          title: `Shipper đã đến với đơn ${updatedOrder.id}`,
          message: 'Nhân viên giao hàng đang chờ bạn nhận món tại điểm giao.',
        },
        completed: {
          title: `Đơn hàng ${updatedOrder.id} đã hoàn thành`,
          message: 'Cảm ơn bạn đã tin yêu DAU Tea! Chúc bạn thưởng thức ngon miệng.',
        },
        cancelled: {
          title: `Đơn hàng ${updatedOrder.id} đã bị hủy`,
          message: updatedOrder.cancelReason
            ? `Lý do: ${updatedOrder.cancelReason}`
            : 'Đơn hàng đã được cập nhật sang trạng thái hủy.',
          severity: 'warning',
        },
      };
      const meta = statusMessages[nextStatus];
      if (meta) {
        pushNotificationToStore(store, {
          userId: updatedOrder.userId,
          title: meta.title,
          message: meta.message,
          type: 'order',
          severity: meta.severity || 'info',
          audience: 'customer',
          orderId: updatedOrder.id,
        });
        persistStore(store);
      }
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
    if (created.isActive) {
      const discountDesc =
        created.discountType === 'percent'
          ? `giảm ${created.discountValue}%`
          : `giảm ${created.discountValue.toLocaleString('vi-VN')}đ`;
      for (const cust of store.users.filter((u) => (u.role || 'customer') === 'customer')) {
        pushNotificationToStore(store, {
          userId: cust.id,
          title: `Khuyến mãi mới: ${created.name}`,
          message: `Nhập mã ${created.code} để được ${discountDesc} cho đơn hàng tiếp theo của bạn!`,
          type: 'promo',
          severity: 'info',
          audience: 'customer',
          promoCode: created.code,
        });
      }
    }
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
    const reportedOrderIds = new Set(
      store.violationLogs
        .map((v) => v.orderId)
        .filter((id): id is string => Boolean(id))
    );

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
        violationReported: reportedOrderIds.has(o.id),
      }));

    res.json({ orders: filtered, total: filtered.length });
  });

  app.get('/api/admin/orders/incidents', requireAdminAuth, (_req, res) => {
    void runStuckOrderCheck();
    const recentCutoff = Date.now() - 24 * 60 * 60 * 1000;
    const incidents = store.orders
      .filter((order) => {
        if (order.isDelayed) return true;
        if (order.status !== 'cancelled') return false;
        const timeoutEntry = ensureOrderTimeline(order).find((entry) =>
          entry.message.toLowerCase().includes('tự động hủy')
        );
        const timeoutAt = timeoutEntry ? Date.parse(timeoutEntry.time) : Number.NaN;
        return Number.isFinite(timeoutAt) && timeoutAt >= recentCutoff;
      })
      .map((order) => ({
        ...order,
        createdAt: order.createdAt || '',
        timeline: ensureOrderTimeline(order),
      }))
      .sort((a, b) => {
        if (Boolean(a.isDelayed) !== Boolean(b.isDelayed)) {
          return Number(Boolean(b.isDelayed)) - Number(Boolean(a.isDelayed));
        }
        const aLast = Date.parse(a.timeline[a.timeline.length - 1]?.time || '');
        const bLast = Date.parse(b.timeline[b.timeline.length - 1]?.time || '');
        return bLast - aLast;
      })
      .slice(0, 50);

    res.json({ incidents, total: incidents.length });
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
      isDelayed: false,
      timeline: nextTimeline,
    };

    store.orders[orderIdx] = updatedOrder;
    if (updatedOrder.userId) {
      pushNotificationToStore(store, {
        userId: updatedOrder.userId,
        title: `Đơn hàng ${updatedOrder.id} đã bị hủy`,
        message: `Lý do: ${reason}`,
        type: 'order',
        severity: 'warning',
        audience: 'customer',
        orderId: updatedOrder.id,
      });
    }
    persistStore(store);
    void updateOrderStatusMysql(
      updatedOrder.id,
      'cancelled',
      currentOrder.staffId || actorId,
      currentOrder.staffName || actorName,
      nextTimeline,
      { cancelReason: reason, isDelayed: false }
    );
    auditAdminAction(req, 'CANCEL_ORDER', updatedOrder.id);

    res.json({ ok: true, order: updatedOrder });
  });

  // --- NHÓM 5b: CẢNH BÁO TÍN NHIỆM & KHÓA/MỞ KHÓA TÀI KHOẢN (/api/admin/users/*) ---
  app.get('/api/admin/customers', requireAdminAuth, (_req, res) => {
    res.json({
      customers: store.users.map(normalizeCustomerReputation),
      total: store.users.length,
    });
  });

  app.get('/api/admin/users/:userId/violations', requireStaffAuth, async (req, res) => {
    const rawUserId = decodeURIComponent(String(req.params.userId || '')).trim();
    const targetUser = findCustomerUser(rawUserId);
    const resolvedId = targetUser?.id || rawUserId;

    const mysqlLogs = await getUserViolationLogsMysql(resolvedId);
    const localLogs = store.violationLogs.filter((v) => v.userId === resolvedId);
    const logs = mysqlLogs.length > 0 ? mysqlLogs : localLogs;

    res.json({
      userId: resolvedId,
      violationCount: targetUser?.violationCount ?? logs.length,
      accountStatus: targetUser?.accountStatus ?? 'active',
      violations: logs,
    });
  });

  app.post('/api/admin/users/:userId/report-violation', requireStaffAuth, async (req, res) => {
    const rawUserId = decodeURIComponent(String(req.params.userId || '')).trim();
    const body = (req.body || {}) as {
      order_id?: string;
      violation_type?: string;
      note?: string;
      phone?: string;
      recipient_name?: string;
    };

    const orderId = body.order_id ? String(body.order_id).trim() : null;
    const violationType = String(body.violation_type || '').trim();
    const note = String(body.note || '').trim().slice(0, 500);

    if (!VALID_VIOLATION_TYPES.has(violationType)) {
      res.status(400).json({
        error: 'Loại vi phạm không hợp lệ.',
      });
      return;
    }

    if (orderId) {
      const alreadyReported = store.violationLogs.some((v) => v.orderId === orderId);
      if (alreadyReported) {
        res.status(409).json({
          error: `Đơn hàng ${orderId} đã được báo cáo vi phạm trước đó.`,
        });
        return;
      }
    }

    const matchedOrder = orderId
      ? store.orders.find(
          (o) =>
            o.id === orderId ||
            o.id.replace(/^#/, '').toLowerCase() === orderId.replace(/^#/, '').toLowerCase()
        )
      : undefined;

    const lookupPhone = normalizePhoneNumber(
      body.phone || matchedOrder?.recipientPhone || ''
    );

    let targetUser = findCustomerUser(
      rawUserId && rawUserId !== 'unknown' ? rawUserId : matchedOrder?.userId,
      lookupPhone
    );

    // Nếu đơn đặt từ SĐT chưa có hồ sơ trong store.users, tự động tạo hồ sơ khách hàng theo SĐT để ghi nhận tín nhiệm
    if (!targetUser) {
      const generatedId =
        rawUserId && rawUserId !== 'unknown'
          ? rawUserId
          : matchedOrder?.userId || `usr-${lookupPhone || Date.now()}`;
      targetUser = normalizeCustomerReputation({
        id: generatedId,
        name:
          String(body.recipient_name || matchedOrder?.recipientName || 'Khách hàng DAU').trim(),
        phone: lookupPhone || '0900000000',
        email: 'khachhang@dau.vn',
        tier: 'Thành viên DAU Mới',
        points: 0,
        status: 'active',
        violationCount: 0,
        accountStatus: 'active',
        joinedDate: new Date().toLocaleDateString('vi-VN'),
        favoriteDrink: matchedOrder?.items?.[0]?.name || 'Trà Đào Cam Sả',
        tasteTags: [],
        role: 'customer',
      });
      store.users = [targetUser, ...store.users];
      await upsertCustomerUserMysql(targetUser);
    }

    const nextViolationCount = Math.max(0, Number(targetUser.violationCount ?? 0)) + 1;
    const nextAccountStatus: AccountStatus =
      nextViolationCount >= 3 ? 'suspended' : 'warning';

    const updatedUser: ManagedCustomerRecord = {
      ...targetUser,
      violationCount: nextViolationCount,
      accountStatus: nextAccountStatus,
      status: nextAccountStatus === 'suspended' ? 'locked' : 'active',
    };

    store.users = store.users.map((u) => (u.id === updatedUser.id ? updatedUser : u));

    const staffSession = (req as Request & { staffSession?: StaffSessionPayload }).staffSession;
    const mysqlLogId = await recordUserViolationMysql({
      userId: updatedUser.id,
      orderId: matchedOrder?.id || orderId,
      violationType,
      note,
      nextViolationCount,
      nextAccountStatus,
    });

    const newLog: ViolationLog = {
      id: mysqlLogId ?? `vio-${Date.now()}`,
      userId: updatedUser.id,
      orderId: matchedOrder?.id || orderId,
      violationType,
      note,
      reportedBy: staffSession?.name || staffSession?.id || 'Nhân viên DAU',
      createdAt: new Date().toISOString(),
    };

    store.violationLogs = [newLog, ...store.violationLogs].slice(0, 2000);

    if (nextAccountStatus === 'suspended') {
      pushNotificationToStore(store, {
        userId: updatedUser.id,
        title: 'Tài khoản của bạn đã bị khóa',
        message: `Tài khoản đã bị khóa do vi phạm chính sách nhận hàng ${nextViolationCount} lần. Vui lòng liên hệ hotline 1900 6868 để được hỗ trợ.`,
        type: 'alert',
        severity: 'danger',
        audience: 'customer',
        orderId: newLog.orderId,
      });
      pushNotificationToStore(store, {
        userId: 'ROLE_ADMIN',
        title: `Khóa tài khoản ${updatedUser.name}`,
        message: `Khách ${updatedUser.name} (${updatedUser.phone}) vừa chạm mốc ${nextViolationCount} lần vi phạm nhận hàng và đã bị khóa tự động.`,
        type: 'alert',
        severity: 'danger',
        audience: 'admin',
        orderId: newLog.orderId,
      });
    } else {
      pushNotificationToStore(store, {
        userId: updatedUser.id,
        title: `Cảnh báo tín nhiệm (Lần ${nextViolationCount}/3)`,
        message: `Cảnh báo: Bạn đã có ${nextViolationCount} lần vi phạm chính sách nhận hàng. Tài khoản sẽ bị khóa nếu vi phạm lần thứ 3.`,
        type: 'alert',
        severity: 'warning',
        audience: 'customer',
        orderId: newLog.orderId,
      });
    }

    persistStore(store);
    auditAdminAction(req, `REPORT_VIOLATION(${violationType})`, updatedUser.id);

    const statusNotice =
      nextAccountStatus === 'suspended'
        ? `Đã ghi nhận vi phạm lần ${nextViolationCount}. Tài khoản ${updatedUser.name} đã tự động chuyển sang trạng thái Đã khóa (Suspended).`
        : `Đã ghi nhận vi phạm lần ${nextViolationCount}. Tài khoản ${updatedUser.name} đang ở trạng thái Cảnh báo.`;

    res.status(201).json({
      ok: true,
      user: updatedUser,
      violationLog: newLog,
      message: statusNotice,
    });
  });

  app.post('/api/admin/users/:userId/unlock', requireAdminAuth, async (req, res) => {
    const rawUserId = decodeURIComponent(String(req.params.userId || '')).trim();
    const targetUser = findCustomerUser(rawUserId);
    if (!targetUser) {
      res.status(404).json({ error: 'Không tìm thấy tài khoản khách hàng cần mở khóa.' });
      return;
    }

    const unlockedUser: ManagedCustomerRecord = {
      ...targetUser,
      violationCount: 0,
      accountStatus: 'active',
      status: 'active',
    };

    store.users = store.users.map((u) => (u.id === unlockedUser.id ? unlockedUser : u));
    pushNotificationToStore(store, {
      userId: unlockedUser.id,
      title: 'Tài khoản đã được mở khóa',
      message: 'Quản trị viên đã mở khóa tài khoản của bạn và đặt lại số lần vi phạm về 0. Bạn có thể đặt hàng bình thường.',
      type: 'alert',
      severity: 'info',
      audience: 'customer',
    });
    persistStore(store);
    await unlockUserAccountMysql(unlockedUser.id);
    auditAdminAction(req, 'UNLOCK_CUSTOMER_ACCOUNT', unlockedUser.id);

    res.json({
      ok: true,
      user: unlockedUser,
      message: `Đã mở khóa tài khoản ${unlockedUser.name} và đặt lại số lần vi phạm về 0.`,
    });
  });

  // --- NHÓM 6: ĐO LƯỜNG THUẬT TOÁN A/B TESTING (/api/admin/ab-testing/*) ---
  const AB_ALGO_LABELS: Record<ABAlgorithmType, string> = {
    hybrid: 'Hybrid (Content + Collaborative + Bestseller)',
    bestseller_only: 'Chỉ Bestseller',
    content_only: 'Chỉ Content-based',
    collab_only: 'Chỉ Collaborative Filtering',
  };

  app.get('/api/admin/ab-testing/config', requireAdminAuth, (_req, res) => {
    const counts = { A: 0, B: 0, control: 0 };
    for (const u of store.users) {
      if (u.experimentGroup === 'A') counts.A += 1;
      else if (u.experimentGroup === 'B') counts.B += 1;
      else counts.control += 1;
    }
    res.json({
      config: store.abTestingConfig,
      assignmentCounts: counts,
    });
  });

  app.post('/api/admin/ab-testing/config', requireAdminAuth, (req, res) => {
    try {
      const body = req.body || {};
      const nextIsActive =
        typeof body.isActive === 'boolean'
          ? body.isActive
          : store.abTestingConfig.isActive;
      const nextGroupA = VALID_AB_ALGORITHMS.has(body.groupAAlgorithm)
        ? (body.groupAAlgorithm as ABAlgorithmType)
        : store.abTestingConfig.groupAAlgorithm;
      const nextGroupB = VALID_AB_ALGORITHMS.has(body.groupBAlgorithm)
        ? (body.groupBAlgorithm as ABAlgorithmType)
        : store.abTestingConfig.groupBAlgorithm;
      const rawSplit = Number(body.splitRatio ?? store.abTestingConfig.splitRatio);
      const nextSplit = Number.isFinite(rawSplit)
        ? Math.min(90, Math.max(10, Math.round(rawSplit)))
        : 50;
      const reassignAll = Boolean(body.reassignAll);

      const nextConfig: ABTestingConfig = {
        isActive: nextIsActive,
        groupAAlgorithm: nextGroupA,
        groupBAlgorithm: nextGroupB,
        splitRatio: nextSplit,
        updatedAt: new Date().toISOString(),
      };

      const assignments: Array<{ userId: string; group: ExperimentGroup }> = [];
      if (nextConfig.isActive) {
        store.users = store.users.map((u) => {
          const needsAssign =
            reassignAll || !u.experimentGroup || u.experimentGroup === 'control';
          if (!needsAssign) return u;
          const group: ExperimentGroup =
            Math.random() * 100 < nextConfig.splitRatio ? 'A' : 'B';
          assignments.push({ userId: u.id, group });
          return { ...u, experimentGroup: group };
        });

        if (reassignAll) {
          sessionExperimentMap.clear();
        }
      }

      store.abTestingConfig = nextConfig;
      persistStore(store);
      void saveABTestingConfigMysql(nextConfig);
      if (assignments.length > 0) {
        void updateUsersExperimentGroupMysql(assignments);
      }
      invalidateRecommendationCache();
      auditAdminAction(req, 'UPDATE_AB_TESTING_CONFIG', nextConfig.isActive ? 'ACTIVE' : 'PAUSED');

      const counts = { A: 0, B: 0, control: 0 };
      for (const u of store.users) {
        if (u.experimentGroup === 'A') counts.A += 1;
        else if (u.experimentGroup === 'B') counts.B += 1;
        else counts.control += 1;
      }

      res.json({
        ok: true,
        config: nextConfig,
        assignedUsersCount: assignments.length,
        assignmentCounts: counts,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Lỗi máy chủ khi lưu cấu hình A/B Testing.',
      });
    }
  });

  app.get('/api/admin/ab-testing/stats', requireAdminAuth, async (req, res) => {
    try {
      const rawPeriod = String(req.query.period || '7d').trim();
      const period: '7d' | '30d' | 'all' =
        rawPeriod === '30d' || rawPeriod === 'all' ? rawPeriod : '7d';

      const nowMs = Date.now();
      const daysWindow = period === '7d' ? 7 : period === '30d' ? 30 : null;
      const cutoffMs = daysWindow ? nowMs - daysWindow * 24 * 3600 * 1000 : 0;

      const userGroupLookup = new Map<string, ExperimentGroup>();
      let usersA = 0;
      let usersB = 0;
      for (const u of store.users) {
        const g = u.experimentGroup || 'control';
        userGroupLookup.set(u.id, g);
        if (g === 'A') usersA += 1;
        else if (g === 'B') usersB += 1;
      }
      sessionExperimentMap.forEach((g, sessId) => {
        if (!userGroupLookup.has(sessId)) {
          userGroupLookup.set(sessId, g);
          if (g === 'A') usersA += 1;
          else if (g === 'B') usersB += 1;
        }
      });

      const memStats: Record<
        'A' | 'B',
        { impressions: number; clicks: number; conversions: number; revenue: number }
      > = {
        A: { impressions: 0, clicks: 0, conversions: 0, revenue: 0 },
        B: { impressions: 0, clicks: 0, conversions: 0, revenue: 0 },
      };

      const dailyDaysCount = period === '7d' ? 7 : 14;
      const dailyMap = new Map<string, ABDailyTrendPoint>();
      const formatDayKey = (d: Date) =>
        `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;

      for (let i = dailyDaysCount - 1; i >= 0; i--) {
        const d = new Date(nowMs - i * 24 * 3600 * 1000);
        const key = formatDayKey(d);
        dailyMap.set(key, {
          date: key,
          revenueA: 0,
          revenueB: 0,
          clicksA: 0,
          clicksB: 0,
        });
      }

      for (const ev of store.interactions) {
        const variant = ev.experiment_variant;
        if (variant !== 'A' && variant !== 'B') continue;
        const ts = Date.parse(ev.timestamp);
        if (daysWindow && !Number.isNaN(ts) && ts < cutoffMs) continue;

        if (ev.action === 'view') {
          memStats[variant].impressions += 1;
        } else if (ev.action === 'click') {
          memStats[variant].clicks += 1;
          if (!Number.isNaN(ts)) {
            const dKey = formatDayKey(new Date(ts));
            const entry = dailyMap.get(dKey);
            if (entry) {
              if (variant === 'A') entry.clicksA += 1;
              else entry.clicksB += 1;
            }
          }
        } else if (ev.action === 'purchase') {
          memStats[variant].conversions += 1;
        }
      }

      for (const ord of store.orders) {
        if (ord.status === 'cancelled' || !ord.userId) continue;
        const variant = userGroupLookup.get(ord.userId);
        if (variant !== 'A' && variant !== 'B') continue;
        const parsedDt = parseOrderDate(ord.date);
        const ordMs = parsedDt ? parsedDt.getTime() : NaN;
        if (daysWindow && !Number.isNaN(ordMs) && ordMs < cutoffMs) continue;

        memStats[variant].revenue += Number(ord.total || 0);
        const dayKey = parsedDt ? formatDayKey(parsedDt) : formatDayKey(new Date(nowMs));
        const entry = dailyMap.get(dayKey);
        if (entry) {
          if (variant === 'A') entry.revenueA += Number(ord.total || 0);
          else entry.revenueB += Number(ord.total || 0);
        }
      }

      // Kết hợp số liệu truy vấn trực tiếp từ MySQL (nếu đang kết nối)
      const mysqlStats = await queryABTestingStatsMysql(period);
      const mergeBucket = (v: 'A' | 'B') => ({
        impressions: mysqlStats.connected
          ? Math.max(mysqlStats.variants[v].impressions, memStats[v].impressions)
          : memStats[v].impressions,
        clicks: mysqlStats.connected
          ? Math.max(mysqlStats.variants[v].clicks, memStats[v].clicks)
          : memStats[v].clicks,
        conversions: mysqlStats.connected
          ? Math.max(mysqlStats.variants[v].conversions, memStats[v].conversions)
          : memStats[v].conversions,
        revenue: mysqlStats.connected
          ? Math.max(mysqlStats.variants[v].revenue, memStats[v].revenue)
          : memStats[v].revenue,
      });

      const safePct = (num: number, den: number) =>
        den > 0 ? Math.round((num / den) * 1000) / 10 : 0;

      const rawA = mergeBucket('A');
      const rawB = mergeBucket('B');

      const groupA: ABGroupMetrics = {
        ...rawA,
        ctr: safePct(rawA.clicks, rawA.impressions),
        conversionRate: safePct(rawA.conversions, rawA.impressions),
        usersCount: usersA,
      };
      const groupB: ABGroupMetrics = {
        ...rawB,
        ctr: safePct(rawB.clicks, rawB.impressions),
        conversionRate: safePct(rawB.conversions, rawB.impressions),
        usersCount: usersB,
      };

      const safeLift = (valA: number, valB: number) => {
        if (valB > 0) return Math.round(((valA - valB) / valB) * 1000) / 10;
        if (valA > 0) return 100;
        return 0;
      };

      const ctrPercentDiff = safeLift(groupA.ctr, groupB.ctr);
      const conversionPercentDiff = safeLift(
        groupA.conversionRate,
        groupB.conversionRate
      );
      const revenuePercentDiff = safeLift(groupA.revenue, groupB.revenue);

      const hasEnoughData = groupA.impressions + groupB.impressions > 0;

      let summaryText = 'Hai nhóm đang có hiệu suất ngang bằng nhau';
      if (!hasEnoughData) {
        summaryText = 'Chưa có đủ dữ liệu để so sánh. Hãy bật A/B Testing và chờ thêm.';
      } else if (ctrPercentDiff > 0) {
        summaryText = `Nhóm A cao hơn ${ctrPercentDiff}% về CTR so với Nhóm B`;
      } else if (ctrPercentDiff < 0) {
        summaryText = `Nhóm B cao hơn ${Math.abs(ctrPercentDiff)}% về CTR so với Nhóm A`;
      }

      let conclusion =
        'Chưa có đủ dữ liệu để so sánh. Hãy bật A/B Testing và chờ thêm.';
      if (hasEnoughData) {
        const algoALabel = AB_ALGO_LABELS[store.abTestingConfig.groupAAlgorithm];
        const algoBLabel = AB_ALGO_LABELS[store.abTestingConfig.groupBAlgorithm];
        if (
          groupA.conversionRate > groupB.conversionRate ||
          (groupA.conversionRate === groupB.conversionRate &&
            groupA.ctr > groupB.ctr)
        ) {
          conclusion = `Nhóm A (${algoALabel}) đang hoạt động tốt hơn với CTR ${groupA.ctr}% và CR ${groupA.conversionRate}%, nên áp dụng cho toàn bộ người dùng.`;
        } else if (
          groupB.conversionRate > groupA.conversionRate ||
          (groupB.conversionRate === groupA.conversionRate &&
            groupB.ctr > groupA.ctr)
        ) {
          conclusion = `Nhóm B (${algoBLabel}) đang đạt kết quả nhỉnh hơn với CTR ${groupB.ctr}% và CR ${groupB.conversionRate}%, nên tiếp tục theo dõi trước khi mở rộng.`;
        } else {
          conclusion =
            'Hiệu quả CTR và Conversion Rate giữa Nhóm A và Nhóm B đang cân bằng — cần thêm lượt tương tác để đưa ra kết luận.';
        }
      }

      const responsePayload: ABTestingStatsResponse = {
        period,
        isActive: store.abTestingConfig.isActive,
        config: store.abTestingConfig,
        groupA,
        groupB,
        deltas: {
          ctrPercentDiff,
          conversionPercentDiff,
          revenuePercentDiff,
          summaryText,
        },
        dailyTrend: Array.from(dailyMap.values()),
        conclusion,
        hasEnoughData,
      };

      res.json(responsePayload);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Lỗi máy chủ khi thống kê A/B Testing.',
      });
    }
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

  // Lấy chi tiết một sản phẩm theo ID hoặc slug cho trang ProductDetailPage
  app.get('/api/products/:id', (req, res) => {
    const rawId = decodeURIComponent(String(req.params.id || '')).trim();
    const found = store.products.find((p) => p.id === rawId || p.slug === rawId);
    if (!found) {
      res.status(404).json({ error: 'Không tìm thấy sản phẩm.' });
      return;
    }
    res.json({ product: normalizeProductStock(found) });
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
        serverUserMap.set(
          u.id,
          prev
            ? {
                ...prev,
                ...u,
                // Trạng thái tín nhiệm & khóa tài khoản luôn lấy server làm chuẩn
                violationCount: prev.violationCount ?? 0,
                accountStatus: prev.accountStatus ?? 'active',
                status: prev.status ?? 'active',
              }
            : normalizeCustomerReputation(u)
        );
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

      const experimentVariant = resolveExperimentVariant(actorId, isMember);
      const algorithmUsed = getAlgorithmForVariant(experimentVariant);

      const cacheKey = `${actorId}|${isMember}|${experimentVariant}|${algorithmUsed}|${timeContext.period}|${targetUser.tasteTags.join(
        ','
      )}|${JSON.stringify(targetUser.tastePreferences || {})}|${limit}|${offset}|${isColdStartSkip}`;

      const cachedEntry = recommendationCache.get(cacheKey);
      if (cachedEntry && cachedEntry.expiry > Date.now()) {
        const cachedPayload = cachedEntry.data as {
          memberTasteRecommendations?: Array<{ product?: Product; score?: number }>;
          bestSellers?: Product[];
        };
        const variedMemberRecommendations = shuffleNearTieGroups(
          cachedPayload.memberTasteRecommendations || [],
          (item) => Number(item.score || 0)
        );
        const variedGuestFlavors = getGuestHomeRecommendations(
          store.products.filter((product) => !product.isOutOfStock),
          store.interactions.filter((event) => event.user_id === actorId),
          store.orders,
          store.settings
        );
        const firstRecId =
          cachedPayload.memberTasteRecommendations?.[0]?.product?.id ||
          cachedPayload.bestSellers?.[0]?.id;
        recordABImpression(actorId, firstRecId, 'home_recommend', experimentVariant);
        const responseTimeMs = Math.round((performance.now() - reqStart) * 100) / 100;
        res.json({
          ...cachedEntry.data,
          memberTasteRecommendations: variedMemberRecommendations,
          guestDiverseFlavors: variedGuestFlavors,
          timeContext,
          experimentVariant,
          algorithmUsed,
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
        .slice(0, 8);
      const newArrivals = activeProducts.filter((p) => p.isNewArrival).slice(0, 8);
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

      const ranked =
        algorithmUsed === 'bestseller_only'
          ? rankProductsWithABAlgorithm(
              'bestseller_only',
              activeProducts,
              targetUser,
              userOrders,
              { timePeriod: timeContext.period }
            )
          : isColdStartSkip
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
          : rankProductsWithABAlgorithm(
              algorithmUsed,
              activeProducts,
              targetUser,
              userOrders,
              {
                excludeProductIdsForDiversity: purchasedIds,
                timePeriod: timeContext.period,
                randomizeTies: true,
              }
            );

      const memberTastePool = interleaveSerendipity(ranked.filter(
        (r) =>
          (algorithmUsed === 'bestseller_only' || !purchasedIds.has(r.product.id)) &&
          (r.product.category === 'drinks' || r.product.category === 'pastries')
      ), ranked.length, 2);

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

      const firstRecId =
        pagedTasteRecommendations[0]?.product?.id || bestSellers[0]?.id;
      recordABImpression(actorId, firstRecId, 'home_recommend', experimentVariant);

      const payload = {
        actorId,
        isMember,
        experimentVariant,
        algorithmUsed,
        timeContext,
        coldStartMode:
          algorithmUsed === 'bestseller_only'
            ? 'ab_bestseller_only'
            : isColdStartSkip
            ? 'time_bestseller_fallback'
            : 'personalized',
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
    const limit = Math.min(10, Math.max(1, Number(req.query.limit) || 8));
    const offset = Math.max(0, Math.floor(Number(req.query.offset) || 0));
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
      40,
      store.interactions
    );

    const page = shuffleNearTieGroups(
      similar.slice(offset, offset + limit),
      (item) => item.matchPercent,
      2
    );
    res.json({
      productId,
      similar: page.map((item) => ({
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
      pagination: {
        total: similar.length,
        limit,
        offset,
        hasMore: offset + limit < similar.length,
      },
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

      const experimentVariant = resolveExperimentVariant(actorId, isMember);
      const algorithmUsed = getAlgorithmForVariant(experimentVariant);

      const cacheKey = `${actorId}|menu_rec|${experimentVariant}|${algorithmUsed}|${timeContext.period}|${type}|${isMember}|${resolvedTags.join(
        ','
      )}|${JSON.stringify(resolvedPrefs || {})}`;
      const cachedEntry = recommendationCache.get(cacheKey);
      if (cachedEntry && cachedEntry.expiry > Date.now()) {
        const cachedPayload = cachedEntry.data as { items?: Array<{ product?: Product }> };
        recordABImpression(
          actorId,
          cachedPayload.items?.[0]?.product?.id,
          'menu',
          experimentVariant
        );
        const responseTimeMs = Math.round((performance.now() - reqStart) * 100) / 100;
        res.json({
          ...cachedEntry.data,
          timeContext,
          experimentVariant,
          algorithmUsed,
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
            experimentVariant,
            algorithmUsed,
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

        recordABImpression(
          actorId,
          guestBestSellers[0]?.product?.id,
          'menu',
          experimentVariant
        );

        const payload = {
          actorId,
          isMember: false,
          experimentVariant,
          algorithmUsed,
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

      const ranked =
        algorithmUsed === 'bestseller_only'
          ? rankProductsWithABAlgorithm(
              'bestseller_only',
              activeProducts,
              targetUser,
              userOrders,
              { timePeriod: timeContext.period }
            )
          : isColdStartSkip
          ? getColdStartFallbackRecommendations(
              activeProducts,
              store.orders,
              store.interactions,
              new Date(),
              12
            )
          : rankProductsWithABAlgorithm(
              algorithmUsed,
              activeProducts,
              targetUser,
              userOrders,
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
        dynamicTag:
          algorithmUsed === 'bestseller_only' || isColdStartSkip
            ? r.product.isBestSeller
              ? 'Bestseller'
              : 'Khám phá mới'
            : `Hợp gu ${r.matchPercent}%`,
        reasonLine:
          algorithmUsed === 'bestseller_only' || isColdStartSkip
            ? buildDynamicMenuReasonLine(r.product, timeContext.period, idx)
            : r.reasonLine,
      }));

      recordABImpression(
        actorId,
        primaryItems[0]?.product?.id,
        'menu',
        experimentVariant
      );

      const payload = {
        actorId,
        isMember: true,
        experimentVariant,
        algorithmUsed,
        mode:
          algorithmUsed === 'bestseller_only'
            ? 'ab_bestseller_only'
            : isColdStartSkip
            ? 'member_cold_start'
            : 'member_taste',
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

  function getAllowedCrossSellCategories(category: ProductCategory): ProductCategory[] {
    if (category === 'drinks') return ['pastries', 'accessories'];
    if (category === 'pastries') return ['drinks'];
    if (category === 'tea-gifts') return ['accessories', 'pastries'];
    return ['tea-gifts', 'pastries'];
  }

  function scoreCrossSellFlavorMatch(
    target: Product,
    candidate: Product
  ): { score: number; traitLabel: string } {
    const targetAttr = getProductAttributes(target);
    const candAttr = getProductAttributes(candidate);
    const targetText = [
      target.name,
      target.shortDesc,
      ...(target.flavorTags || []),
      ...(target.tags || []),
      ...(target.subCategories || []),
    ]
      .join(' ')
      .toLowerCase();
    const candText = [
      candidate.name,
      candidate.shortDesc,
      ...(candidate.flavorTags || []),
      ...(candidate.tags || []),
      ...(candidate.subCategories || []),
    ]
      .join(' ')
      .toLowerCase();

    let score = 0;
    let traitLabel = '';

    // Ưu tiên Bánh ngọt hơn Phụ kiện khi món chính là Đồ uống (và không đưa voucher lên trên đồ ăn/trà cụ)
    if (target.category === 'drinks') {
      if (candidate.category === 'pastries') score += 14;
      if (candidate.id === 'voucher-e-gift-200k') score -= 40;
    } else if (target.category === 'tea-gifts' && candidate.category === 'accessories') {
      score += 10;
    }

    const isDirectPairing =
      Boolean(target.pairings?.includes(candidate.id)) ||
      Boolean(candidate.pairings?.includes(target.id));
    if (isDirectPairing) {
      score += 22;
    }

    const targetFlavorOnly = [
      target.name,
      target.shortDesc,
      ...(target.flavorTags || []),
      ...(target.tags || []),
    ]
      .join(' ')
      .toLowerCase();
    const candFlavorOnly = [
      candidate.name,
      candidate.shortDesc,
      ...(candidate.flavorTags || []),
      ...(candidate.tags || []),
    ]
      .join(' ')
      .toLowerCase();

    const targetHasMatcha =
      targetFlavorOnly.includes('matcha') || targetFlavorOnly.includes('trà xanh');
    const candHasMatcha =
      candFlavorOnly.includes('matcha') || candFlavorOnly.includes('trà xanh');
    if (targetHasMatcha && candHasMatcha) {
      score += 34;
      traitLabel = 'matcha thanh dịu';
    }

    const targetIsFruityOrSour =
      targetAttr.flavorProfile === 'Trái cây' || (target.sournessLevel ?? 1) >= 3;
    const candIsLightSweet =
      (candidate.sweetnessLevel ?? candAttr.sweetness) <= 2 ||
      candText.includes('ít ngọt') ||
      candText.includes('thanh');
    if (targetIsFruityOrSour && candIsLightSweet) {
      score += 28;
      if (!traitLabel) traitLabel = 'thanh mát ít ngọt';
    }

    const targetIsHerbal =
      targetAttr.flavorProfile === 'Thảo mộc' ||
      targetText.includes('quế') ||
      targetText.includes('hoa cúc') ||
      targetText.includes('gạo lứt');
    const candIsHerbalOrWarm =
      candText.includes('quế') ||
      candText.includes('chuối') ||
      candText.includes('thốt nốt') ||
      candText.includes('cốt dừa') ||
      candText.includes('trà mộc');
    if (targetIsHerbal && candIsHerbalOrWarm) {
      score += 26;
      if (!traitLabel) traitLabel = 'thảo mộc dịu ấm';
    }

    const targetIsCoffee = targetAttr.flavorProfile === 'Cà phê';
    if (targetIsCoffee && candidate.category === 'pastries') {
      if (
        candText.includes('bơ') ||
        candText.includes('tiramisu') ||
        candText.includes('hoa cúc') ||
        candText.includes('cốt dừa')
      ) {
        score += 26;
        if (!traitLabel) traitLabel = 'thơm béo dịu nhẹ';
      }
    }

    // Chiều ngược lại: Bánh ngọt -> Đồ uống
    if (target.category === 'pastries' && candidate.category === 'drinks') {
      if (targetHasMatcha && (candHasMatcha || candAttr.flavorProfile === 'Trà nguyên bản')) {
        score += 30;
        if (!traitLabel) traitLabel = 'trà thanh khiết';
      } else if (
        (targetText.includes('bơ') ||
          targetText.includes('cốt dừa') ||
          targetText.includes('kem') ||
          (target.creaminessLevel ?? 1) >= 4) &&
        (candAttr.flavorProfile === 'Trái cây' || (candidate.sournessLevel ?? 1) >= 3)
      ) {
        score += 28;
        if (!traitLabel) traitLabel = 'trái cây chua thanh';
      } else if (candAttr.flavorProfile === 'Trà nguyên bản') {
        score += 22;
        if (!traitLabel) traitLabel = 'trà mộc thanh tao';
      }
    }

    if (
      target.category === 'tea-gifts' &&
      (candText.includes('gốm') || candText.includes('trà cụ') || candText.includes('matcha'))
    ) {
      score += 24;
      if (!traitLabel) traitLabel = 'thủ công tinh tế';
    }

    // Khớp chung mức ngọt dịu hoặc ít đường
    if (!traitLabel && Math.abs((target.sweetnessLevel ?? targetAttr.sweetness) - (candidate.sweetnessLevel ?? candAttr.sweetness)) <= 1) {
      score += 18;
      traitLabel =
        (candidate.sweetnessLevel ?? candAttr.sweetness) <= 2
          ? 'thanh nhẹ ít ngọt'
          : 'ngọt dịu hài hòa';
    }

    if (!traitLabel && isDirectPairing) {
      traitLabel =
        candidate.category === 'pastries'
          ? 'giòn thơm dịu nhẹ'
          : candidate.category === 'drinks'
          ? 'thanh mát cân bằng'
          : 'tinh tế đồng điệu';
    }

    return { score, traitLabel };
  }

  // 7. GET /api/recommend/cross-sell/:productId - Gợi ý mua kèm từ order_items (SQL JOIN + Fallback tuyệt đối + Cart Exclusion)
  app.get('/api/recommend/cross-sell/:productId', async (req, res) => {
    try {
      const productId = String(req.params.productId || '').trim();
      const limit = Math.min(3, Math.max(1, Number(req.query.limit) || 3));
      const target = store.products.find(
        (p) => p.id === productId || p.slug === productId
      );

      const rawExcludeParam = req.query.excludeIds ?? req.query.cartProductIds ?? '';
      const rawExcludeList = Array.isArray(rawExcludeParam)
        ? rawExcludeParam.flatMap((v) => String(v).split(','))
        : String(rawExcludeParam).split(',');
      const excludeIds = Array.from(
        new Set(rawExcludeList.map((id) => id.trim()).filter(Boolean))
      );

      console.log('[Cross-Sell API] Incoming request:', {
        productId,
        excludeIds,
        limit,
        foundTarget: target ? `${target.name} (${target.category})` : null,
      });

      if (!target) {
        res.status(404).json({ error: 'Không tìm thấy sản phẩm' });
        return;
      }

      const excludedIds = new Set<string>([target.id, ...excludeIds]);
      const isProductInStock = (p: Product): boolean =>
        !p.isOutOfStock && (typeof p.stockQuantity !== 'number' || p.stockQuantity > 0);

      const allowedCategories = getAllowedCrossSellCategories(target.category);
      const eligibleProducts = store.products.filter(
        (p) =>
          isProductInStock(p) &&
          !excludedIds.has(p.id) &&
          allowedCategories.includes(p.category)
      );

      const pickedIds = new Set<string>();
      const results: Array<{
        product: Product;
        pairCount: number;
        isFallback: boolean;
        reason: string;
        reasonType: 'co_occurrence' | 'flavor_match' | 'bestseller';
      }> = [];

      // 7a. Bước 1 (Association Rules): Truy vấn SQL JOIN bảng order_items trong MySQL
      const mysqlPairs = await queryCrossSellProductsMysql(target.id, limit * 4, {
        allowedCategories,
        excludeIds,
      });
      const coOccurrenceFreq = new Map<string, number>();
      for (const row of mysqlPairs) {
        coOccurrenceFreq.set(
          row.productId,
          Math.max(coOccurrenceFreq.get(row.productId) || 0, row.pairCount)
        );
      }

      // Bổ sung / đối chiếu từ đơn hàng in-memory (khi chạy offline JSON fallback hoặc đơn mới tạo)
      for (const ord of store.orders) {
        if (ord.status === 'cancelled') continue;
        const pids = Array.from(new Set(ord.items.map((it) => it.productId)));
        if (!pids.includes(target.id)) continue;
        for (const otherId of pids) {
          if (otherId === target.id || excludedIds.has(otherId)) continue;
          const prod = eligibleProducts.find((p) => p.id === otherId);
          if (!prod) continue;
          coOccurrenceFreq.set(otherId, (coOccurrenceFreq.get(otherId) || 0) + 1);
        }
      }

      const sortedCoOccurrence = Array.from(coOccurrenceFreq.entries()).sort(
        (a, b) => b[1] - a[1]
      );
      for (const [otherId, freq] of sortedCoOccurrence) {
        if (results.length >= limit) break;
        if (pickedIds.has(otherId) || excludedIds.has(otherId)) continue;
        const prod = eligibleProducts.find((p) => p.id === otherId);
        if (!prod) continue;
        pickedIds.add(prod.id);
        results.push({
          product: prod,
          pairCount: freq,
          isFallback: false,
          reasonType: 'co_occurrence',
          reason: `Khách mua ${target.name} thường mua kèm món này`,
        });
      }

      // Nếu MySQL đang kết nối và kết quả mua chung chưa đủ -> truy vấn SQL fallback (danh mục bổ trợ / bestseller)
      if (results.length < limit) {
        const mysqlFallback = await queryCrossSellFallbackMysql(target.id, limit * 2, {
          allowedCategories,
          excludeIds,
        });
        for (const row of mysqlFallback) {
          if (results.length >= limit) break;
          if (pickedIds.has(row.productId) || excludedIds.has(row.productId)) continue;
          const prod = eligibleProducts.find((p) => p.id === row.productId);
          if (!prod) continue;
          const match = scoreCrossSellFlavorMatch(target, prod);
          pickedIds.add(prod.id);
          results.push({
            product: prod,
            pairCount: 0,
            isFallback: true,
            reasonType: match.traitLabel ? 'flavor_match' : 'bestseller',
            reason: match.traitLabel
              ? `Vị ${match.traitLabel} của món này kết hợp hoàn hảo với ${target.name}`
              : prod.category === 'pastries'
              ? 'Món bánh bán chạy nhất tuần này'
              : 'Sản phẩm bán chạy nhất tuần này',
          });
        }
      }

      // 7b. Bước 2 (Cold Start - Flavor & Attribute Matching trong danh mục bổ trợ)
      if (results.length < limit) {
        const flavorCandidates = eligibleProducts
          .filter((cand) => !pickedIds.has(cand.id))
          .map((cand) => ({
            product: cand,
            ...scoreCrossSellFlavorMatch(target, cand),
          }))
          .filter((item) => item.score >= 22 && item.traitLabel.length > 0)
          .sort(
            (a, b) =>
              b.score - a.score ||
              Number(Boolean(b.product.isBestSeller)) - Number(Boolean(a.product.isBestSeller)) ||
              b.product.rating - a.product.rating ||
              b.product.reviewCount - a.product.reviewCount
          );

        for (const item of flavorCandidates) {
          if (results.length >= limit) break;
          if (pickedIds.has(item.product.id)) continue;
          pickedIds.add(item.product.id);
          results.push({
            product: item.product,
            pairCount: 0,
            isFallback: true,
            reasonType: 'flavor_match',
            reason: `Vị ${item.traitLabel} của món này kết hợp hoàn hảo với ${target.name}`,
          });
        }
      }

      // 7c. Bước 3 (Bestseller Fallback trong danh mục hợp lệ)
      if (results.length < limit) {
        const bestsellerPool = eligibleProducts
          .filter((cand) => !pickedIds.has(cand.id))
          .sort((a, b) => {
            if (target.category === 'drinks') {
              const catDiff = Number(b.category === 'pastries') - Number(a.category === 'pastries');
              if (catDiff !== 0) return catDiff;
              const voucherDiff =
                Number(a.id === 'voucher-e-gift-200k') - Number(b.id === 'voucher-e-gift-200k');
              if (voucherDiff !== 0) return voucherDiff;
            }
            return (
              Number(Boolean(b.isBestSeller)) - Number(Boolean(a.isBestSeller)) ||
              b.reviewCount - a.reviewCount ||
              b.rating - a.rating
            );
          });

        for (const cand of bestsellerPool) {
          if (results.length >= limit) break;
          if (pickedIds.has(cand.id)) continue;
          pickedIds.add(cand.id);
          results.push({
            product: cand,
            pairCount: 0,
            isFallback: true,
            reasonType: 'bestseller',
            reason:
              cand.category === 'pastries'
                ? 'Món bánh bán chạy nhất tuần này'
                : cand.category === 'drinks'
                ? 'Thức uống bán chạy nhất tuần này'
                : cand.category === 'accessories'
                ? 'Phụ kiện được yêu thích nhất tuần này'
                : 'Sản phẩm bán chạy nhất tuần này',
          });
        }
      }

      // 7d. Bước 4 (Fallback tuyệt đối - Đảm bảo API KHÔNG BAO GIỜ trả về mảng rỗng)
      if (results.length === 0) {
        const globalFallbackPool = store.products
          .filter(
            (p) =>
              p.id !== target.id &&
              !excludedIds.has(p.id) &&
              isProductInStock(p) &&
              (target.category !== 'drinks' || p.category !== 'drinks')
          )
          .sort(
            (a, b) =>
              Number(Boolean(b.isBestSeller)) - Number(Boolean(a.isBestSeller)) ||
              b.reviewCount - a.reviewCount ||
              b.rating - a.rating
          );

        const secondaryPool =
          globalFallbackPool.length > 0
            ? globalFallbackPool
            : store.products
                .filter((p) => p.id !== target.id && !excludedIds.has(p.id) && isProductInStock(p))
                .sort(
                  (a, b) =>
                    Number(Boolean(b.isBestSeller)) - Number(Boolean(a.isBestSeller)) ||
                    b.rating - a.rating
                );

        const lastResortPool =
          secondaryPool.length > 0
            ? secondaryPool
            : store.products
                .filter((p) => p.id !== target.id && isProductInStock(p))
                .sort(
                  (a, b) =>
                    Number(Boolean(b.isBestSeller)) - Number(Boolean(a.isBestSeller)) ||
                    b.rating - a.rating
                );

        for (const cand of lastResortPool) {
          if (results.length >= limit) break;
          if (pickedIds.has(cand.id)) continue;
          pickedIds.add(cand.id);
          results.push({
            product: cand,
            pairCount: 0,
            isFallback: true,
            reasonType: 'bestseller',
            reason:
              cand.category === 'pastries'
                ? 'Món bánh bán chạy nhất tuần này'
                : 'Sản phẩm bán chạy được yêu thích nhất tuần này',
          });
        }
      }

      const finalItems = results.slice(0, limit);
      console.log('[Cross-Sell API] Returning items:', {
        productId: target.id,
        excludeIds,
        coOccurrenceMatches: sortedCoOccurrence.length,
        returnedCount: finalItems.length,
        items: finalItems.map((it) => ({
          id: it.product.id,
          name: it.product.name,
          category: it.product.category,
          reasonType: it.reasonType,
          reason: it.reason,
        })),
      });

      res.json({
        productId: target.id,
        targetName: target.name,
        items: finalItems,
      });
    } catch (err) {
      console.error('[Cross-Sell API] Error:', err);
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Lỗi máy chủ khi tải gợi ý mua kèm.',
      });
    }
  });

  // Cart recommendations are computed in memory so tab changes do not depend on MySQL latency.
  app.get('/api/recommend/cart-cross-sell', (req, res) => {
    try {
      const reqStart = performance.now();
      const rawIds = String(req.query.productIds || '')
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean)
        .slice(0, 20);
      const cartProducts = rawIds
        .map((id) => store.products.find((product) => product.id === id))
        .filter((product): product is Product => Boolean(product));
      const cartIds = new Set(cartProducts.map((product) => product.id));
      const allCartDrinks =
        cartProducts.length > 0 && cartProducts.every((product) => product.category === 'drinks');
      const allCartPastries =
        cartProducts.length > 0 && cartProducts.every((product) => product.category === 'pastries');
      const isCategoryAllowedForCart = (candidate: Product): boolean => {
        if (cartIds.has(candidate.id)) return false;
        if (allCartDrinks) {
          return candidate.category === 'pastries' || candidate.category === 'accessories';
        }
        if (allCartPastries) {
          return candidate.category === 'drinks';
        }
        return true;
      };

      const rawSlot = String(req.query.timeSlot || '');
      const validSlots: TimeSlotKey[] = ['morning', 'noon', 'afternoon', 'evening'];
      const timeSlot = validSlots.includes(rawSlot as TimeSlotKey)
        ? (rawSlot as TimeSlotKey)
        : undefined;
      const limit = Math.min(3, Math.max(2, Number(req.query.limit) || 3));
      const activeProducts = store.products.filter((product) => !product.isOutOfStock);
      const cartItems = cartProducts.map((product) => ({
        cartKey: product.id,
        productId: product.id,
        name: product.name,
        image: product.image,
        unitPrice: product.basePrice,
        quantity: 1,
      }));
      const scored = new Map<
        string,
        { product: Product; score: number; pairCount: number; reason: string; timeBadge?: string }
      >();

      for (const anchor of cartProducts) {
        const suggestions = getCrossSellSuggestions(
          anchor,
          cartItems,
          activeProducts,
          activeProducts.length,
          { timeSlot }
        );
        for (const suggestion of suggestions) {
          if (!isCategoryAllowedForCart(suggestion.product)) continue;
          const current = scored.get(suggestion.product.id);
          if (current) {
            current.score += suggestion.score;
          } else {
            scored.set(suggestion.product.id, {
              product: suggestion.product,
              score: suggestion.score,
              pairCount: 0,
              reason: suggestion.reason,
              timeBadge: suggestion.timeBadge,
            });
          }
        }
      }

      for (const order of store.orders) {
        if (order.status === 'cancelled') continue;
        const orderIds = Array.from(new Set(order.items.map((item) => item.productId)));
        const anchorsInOrder = orderIds.filter((id) => cartIds.has(id));
        if (anchorsInOrder.length === 0) continue;
        for (const productId of orderIds) {
          if (cartIds.has(productId)) continue;
          const product = activeProducts.find((item) => item.id === productId);
          if (!product || !isCategoryAllowedForCart(product)) continue;
          const anchorMatch = cartProducts.find((p) => anchorsInOrder.includes(p.id));
          const current = scored.get(productId) || {
            product,
            score: 0,
            pairCount: 0,
            reason: anchorMatch
              ? `Khách mua ${anchorMatch.name} thường mua kèm món này`
              : 'Thường được mua cùng các món trong giỏ',
          };
          current.pairCount += anchorsInOrder.length;
          current.score += anchorsInOrder.length * 8;
          scored.set(productId, current);
        }
      }

      const ranked = Array.from(scored.values()).sort((a, b) => b.score - a.score);
      for (let start = 0; start < ranked.length; ) {
        let end = start + 1;
        while (
          end < ranked.length &&
          ranked[start].score - ranked[end].score <= Math.max(1, ranked[start].score * 0.025)
        ) {
          end += 1;
        }
        for (let i = end - 1; i > start; i -= 1) {
          const swapIndex = start + Math.floor(Math.random() * (i - start + 1));
          [ranked[i], ranked[swapIndex]] = [ranked[swapIndex], ranked[i]];
        }
        start = end;
      }

      if (ranked.length === 0) {
        const fallbackCandidates = activeProducts
          .filter((p) => !cartIds.has(p.id) && isCategoryAllowedForCart(p))
          .sort(
            (a, b) =>
              Number(Boolean(b.isBestSeller)) - Number(Boolean(a.isBestSeller)) ||
              b.rating - a.rating
          );
        const finalFallback =
          fallbackCandidates.length > 0
            ? fallbackCandidates
            : activeProducts
                .filter((p) => !cartIds.has(p.id))
                .sort(
                  (a, b) =>
                    Number(Boolean(b.isBestSeller)) - Number(Boolean(a.isBestSeller)) ||
                    b.rating - a.rating
                );
        for (const p of finalFallback.slice(0, limit)) {
          ranked.push({
            product: p,
            score: 10,
            pairCount: 0,
            reason:
              p.category === 'pastries'
                ? 'Món bánh bán chạy nhất tuần này'
                : 'Sản phẩm bán chạy được yêu thích nhất tuần này',
            timeBadge: 'Bestseller',
          });
        }
      }

      const anchorLabel = cartProducts[cartProducts.length - 1]?.name;
      res.json({
        timeSlot: timeSlot || 'current',
        items: ranked.slice(0, limit).map(({ product, reason, score, pairCount, timeBadge }) => ({
          product,
          reason:
            pairCount > 0 && anchorLabel
              ? `Khách mua ${anchorLabel} thường mua kèm món này`
              : reason,
          score,
          pairCount,
          timeBadge,
        })),
        responseTimeMs: Math.round((performance.now() - reqStart) * 100) / 100,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Lỗi máy chủ khi tải gợi ý cho giỏ hàng.',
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

  // Personalized collection feeds use in-memory orders/interactions and remain cache-free
  // so near-equal candidates can vary between visits.
  app.get('/api/recommend/collections', (req, res) => {
    try {
      const reqStart = performance.now();
      const kind = String(req.query.kind || '');
      if (kind !== 'collaborative' && kind !== 'discovery') {
        res.status(400).json({ error: 'Loại bộ sưu tập không hợp lệ.' });
        return;
      }

      const userId = String(req.query.userId || '').trim();
      const sessionId = String(req.query.sessionId || '').trim();
      const parsedPrefs = parsePrefsParam(req.query.prefs);
      const isMember = Boolean(userId && !userId.startsWith('dau_sess_'));
      const actorId = isMember ? userId : sessionId || 'dau_sess_anonymous';
      const matchedCustomer = isMember
        ? store.users.find((customer) => customer.id === userId)
        : undefined;
      const seededCustomer = isMember
        ? INITIAL_MANAGED_CUSTOMERS.find((customer) => customer.id === userId)
        : undefined;
      const targetUser: UserProfile = {
        ...INITIAL_USER_PROFILE,
        id: actorId,
        isSignedIn: isMember,
        name: matchedCustomer?.name || seededCustomer?.name || INITIAL_USER_PROFILE.name,
        tasteTags:
          matchedCustomer?.tasteTags ||
          seededCustomer?.tasteTags ||
          (userId === 'cus-01' ? INITIAL_USER_PROFILE.tasteTags : []),
        tastePreferences:
          parsedPrefs ||
          matchedCustomer?.tastePreferences ||
          sessionTastePrefsMap.get(actorId) ||
          seededCustomer?.tastePreferences ||
          (userId === 'cus-01' ? INITIAL_USER_PROFILE.tastePreferences : undefined),
      };
      const userOrders = isMember
        ? store.orders.filter(
            (order) => order.status !== 'cancelled' && order.userId === userId
          )
        : [];
      const purchasedIds = new Set(
        userOrders.flatMap((order) => order.items.map((item) => item.productId))
      );
      const limit = Math.min(10, Math.max(1, Math.floor(Number(req.query.limit) || 10)));
      const offset = Math.max(0, Math.floor(Number(req.query.offset) || 0));
      const activeProducts = store.products.filter((product) => !product.isOutOfStock);
      const ranked = rankProductsForUser(
        activeProducts,
        targetUser,
        userOrders,
        store.orders,
        getEffectiveSettingsForABAlgorithm(getAlgorithmForVariant(resolveExperimentVariant(actorId, isMember))),
        store.interactions,
        { randomizeTies: true }
      );
      const candidates =
        kind === 'collaborative'
          ? [...ranked].sort(
              (a, b) =>
                b.collabScore - a.collabScore ||
                b.hybridScore - a.hybridScore ||
                a.product.id.localeCompare(b.product.id)
            )
          : ranked
              .filter((item) => !purchasedIds.has(item.product.id))
              .sort(
                (a, b) =>
                  b.cosineScore - a.cosineScore ||
                  b.hybridScore - a.hybridScore ||
                  a.product.id.localeCompare(b.product.id)
              );
      const collectionCandidates =
        kind === 'discovery'
          ? interleaveSerendipity(candidates, candidates.length, 2)
          : candidates;
      const pageCandidates = shuffleNearTieGroups(
        collectionCandidates.slice(offset, offset + limit),
        (item) => (kind === 'collaborative' ? item.collabScore : item.cosineScore),
        0.025
      );
      const items = pageCandidates.map((item) => ({
        product: item.product,
        matchPercent: item.matchPercent,
        score: kind === 'collaborative' ? item.collabScore : item.cosineScore,
        reasonLine: item.reasonLine,
      }));

      res.json({
        kind,
        items,
        pagination: {
          total: collectionCandidates.length,
          limit,
          offset,
          hasMore: offset + limit < collectionCandidates.length,
        },
        responseTimeMs: Math.round((performance.now() - reqStart) * 100) / 100,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Lỗi máy chủ khi tải bộ sưu tập gợi ý.',
      });
    }
  });

  // 9. GET /api/recommend/for-you - Trang Dành riêng cho bạn kèm Explainable AI (XAI) & phân trang
  const handleForYouRecommendations = (req: Request, res: Response) => {
    try {
      const reqStart = performance.now();
      const timeContext = getTimeContext(new Date());
      const userId = String(req.query.userId || req.body?.userId || '').trim();
      const sessionId = String(req.query.sessionId || req.body?.sessionId || '').trim();
      const parsedPrefs =
        parsePrefsParam(req.query.tastePreferences) ||
        parsePrefsParam(req.query.prefs) ||
        parsePrefsParam(req.body?.tastePreferences) ||
        parsePrefsParam(req.body?.prefs);
      const rawPriority = String(req.query.priority || req.body?.priority || '').trim();
      const priorityDimension: TastePriorityDimension | undefined =
        rawPriority === 'sweetness' ||
        rawPriority === 'sourness' ||
        rawPriority === 'caffeineStrength' ||
        rawPriority === 'milkType'
          ? rawPriority
          : undefined;

      const rawLimit = Number(req.query.limit ?? req.body?.limit);
      const rawOffset = Number(req.query.offset ?? req.body?.offset);
      const limit = Math.min(16, Math.max(1, Number.isFinite(rawLimit) ? Math.floor(rawLimit) : 14));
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
        (isMember
          ? matchedCustomer?.tastePreferences ||
            seededCustomer?.tastePreferences ||
            (userId === 'cus-01' ? INITIAL_USER_PROFILE.tastePreferences : undefined)
          : undefined);

      const targetUser: UserProfile = {
        ...INITIAL_USER_PROFILE,
        id: actorId,
        isSignedIn: isMember,
        name: matchedCustomer?.name || seededCustomer?.name || INITIAL_USER_PROFILE.name,
        tasteTags: resolvedTags,
        tastePreferences: resolvedPrefs,
      };

      const experimentVariant = resolveExperimentVariant(actorId, isMember);
      const algorithmUsed = getAlgorithmForVariant(experimentVariant);

      const bypassCache = Boolean(
        priorityDimension || req.query.refresh === '1' || req.body?.refresh === true
      );
      const cacheKey = `${actorId}|for_you|${experimentVariant}|${algorithmUsed}|${timeContext.period}|${isMember}|${resolvedTags.join(
        ','
      )}|${JSON.stringify(resolvedPrefs || {})}|${priorityDimension || ''}|${limit}|${offset}`;

      const cachedEntry = bypassCache ? undefined : recommendationCache.get(cacheKey);
      if (cachedEntry && cachedEntry.expiry > Date.now()) {
        const cachedPayload = cachedEntry.data as {
          items?: Array<{ product?: Product; matchPercent?: number }>;
        };
        const variedItems = shuffleNearTieGroups(
          cachedPayload.items || [],
          (item) => Number(item.matchPercent || 0)
        );
        recordABImpression(
          actorId,
          cachedPayload.items?.[0]?.product?.id,
          'for_you',
          experimentVariant
        );
        res.json({
          ...cachedEntry.data,
          items: variedItems,
          timeContext,
          experimentVariant,
          algorithmUsed,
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

      const ranked = rankProductsWithABAlgorithm(
        algorithmUsed,
        activeProducts,
        targetUser,
        userOrders,
        {
          timePeriod: timeContext.period,
          priorityDimension,
          randomizeTies: true,
        }
      );

      // Giới hạn tuyển chọn tinh gọn 12–16 món phù hợp nhất (mặc định 14 món)
      const curatedPool = interleaveSerendipity(ranked, ranked.length, 2);
      const effectiveAlgoSettings = getEffectiveSettingsForABAlgorithm(algorithmUsed);
      const total = curatedPool.length;
      const pagedItems: ForYouRecommendationItem[] = curatedPool
        .slice(offset, offset + limit)
        .map((r) => ({
          product: r.product,
          matchPercent: r.matchPercent,
          reasons: buildXaiReasonsForResult(r, targetUser, effectiveAlgoSettings),
        }));

      recordABImpression(
        actorId,
        pagedItems[0]?.product?.id,
        'for_you',
        experimentVariant
      );

      const payload = {
        actorId,
        isMember,
        experimentVariant,
        algorithmUsed,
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
  };
  app.get('/api/recommend/for-you', handleForYouRecommendations);
  app.post('/api/recommend/for-you', handleForYouRecommendations);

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
    const { createServer: createViteServer } = await import('vite');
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
    console.log(`DAU Tea server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
