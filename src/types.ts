export type ScreenRoute =
  | 'home'
  | 'about'
  | 'menu'
  | 'for-you'
  | 'swipe'
  | 'contact'
  | 'product'
  | 'cart'
  | 'auth'
  | 'admin'
  | 'staff'
  | 'activity'
  | 'track-order'
  | 'vnpay-return'
  | 'vnpay-sandbox'
  | 'account-profile'
  | 'account-orders'
  | 'account-addresses';

export type ProductCategory =
  | 'drinks'
  | 'pastries'
  | 'tea-gifts'
  | 'accessories';

export interface SensoryMetric {
  label: string;
  level: number; // 1 to 5
  levelLabel: string;
}

export interface ProductSizeOption {
  code: 'S' | 'M' | 'L' | 'Std';
  label: string;
  price: number;
}

export interface ProductReview {
  id: string;
  author: string;
  avatarInitial: string;
  rating: number;
  date: string;
  variantNote: string;
  comment: string;
  helpfulCount: number;
  isVerified: boolean;
}

export type FlavorProfile =
  | 'Trái cây'
  | 'Trà nguyên bản'
  | 'Cà phê'
  | 'Cacao & Matcha'
  | 'Sữa hạt'
  | 'Thảo mộc'
  | 'Bánh ngọt'
  | 'Trà cụ';

export interface ProductAttributes {
  strength: 1 | 2 | 3 | 4 | 5; // Độ đậm (1 = rất nhẹ, 5 = rất đậm)
  sweetness: 1 | 2 | 3 | 4 | 5; // Độ ngọt (1 = không/ít ngọt, 5 = ngọt đậm)
  flavorProfile: FlavorProfile; // Hương vị chính
  hasCaffeine: boolean; // Caffeine: Có / Không
}

export type MilkPreference = 'none' | 'dairy' | 'plant';

export interface TastePreferences {
  caffeineStrength: 1 | 2 | 3 | 4 | 5; // Độ đậm (Caffeine)
  sweetness: 1 | 2 | 3 | 4 | 5; // Độ ngọt
  sourness: 1 | 2 | 3 | 4 | 5; // Độ chua thanh
  milkType: MilkPreference; // Không sữa | Sữa tươi | Sữa hạt
}

export interface Product {
  id: string;
  slug: string;
  name: string;
  shortDesc: string;
  description: string;
  category: ProductCategory;
  categoryLabel: string;
  basePrice: number;
  originalPrice?: number;
  image: string;
  gallery?: string[];
  badge?: string;
  badgeVariant?: 'primary' | 'secondary' | 'warm' | 'new';
  rating: number;
  reviewCount: number;
  soldCountLabel?: string;
  isDrinkCustomizable?: boolean;
  sizes?: ProductSizeOption[];
  tags: string[];
  subCategory?: string;
  subCategories?: string[];
  caffeineLevel?: 'none' | 'low' | 'medium' | 'high';
  // Explicit numeric attributes for Content-based Cosine Similarity
  caffeineScore?: 1 | 2 | 3 | 4 | 5;
  sweetnessLevel?: 1 | 2 | 3 | 4 | 5;
  sournessLevel?: 1 | 2 | 3 | 4 | 5;
  creaminessLevel?: 1 | 2 | 3 | 4 | 5;
  milkType?: MilkPreference;
  flavorTags?: string[];
  attributes?: ProductAttributes;
  contextProfiles?: {
    times: ('morning' | 'noon' | 'afternoon' | 'evening')[];
    weathers: ('sunny' | 'rainy' | 'cool')[];
    moods: ('focus' | 'relax' | 'energy' | 'light')[];
    contextNote?: string;
    recommendedTemp?: string;
    recommendedSugar?: string;
  };
  tasteMatch?: number;
  aiReason?: string;
  isFavoriteCandidate?: boolean;
  isNewArrival?: boolean;
  isBestSeller?: boolean;
  sensoryNotes?: SensoryMetric[];
  pairings?: string[]; // product IDs
  ingredients?: string;
  origin?: string;
  isOutOfStock?: boolean;
  stockQuantity?: number;
  stockUnit?: string;
}

export interface CartItem {
  cartKey: string;
  productId: string;
  name: string;
  image: string;
  unitPrice: number;
  quantity: number;
  size?: string;
  ice?: string;
  sugar?: string;
  toppings?: string[];
  addons?: string[];
  note?: string;
}

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'preparing'
  | 'ready'
  | 'delivering'
  | 'arrived'
  | 'completed'
  | 'delivered'
  | 'cancelled';

export interface OrderTimelineEntry {
  status: OrderStatus;
  time: string;
  message: string;
  staffName?: string;
  systemAlert?: boolean;
}

export interface OrderItem {
  productId: string;
  name: string;
  image: string;
  quantity: number;
  unitPrice: number;
  optionsSummary: string;
}

export interface Order {
  id: string;
  userId?: string | null;
  guestSessionId?: string | null;
  isGuestOrder?: boolean;
  trackingToken?: string | null;
  date: string;
  createdAt?: string;
  pendingTimeoutMinutes?: number;
  status: OrderStatus;
  statusLabel: string;
  isDelayed?: boolean;
  staffId?: string;
  staffName?: string;
  timeline?: OrderTimelineEntry[];
  items: OrderItem[];
  subtotal: number;
  shippingFee: number;
  discount: number;
  total: number;
  paymentMethod: string;
  paymentStatus?: 'unpaid' | 'paid' | 'failed';
  paymentStatusLabel?: string;
  vnpayTransactionNo?: string | null;
  vnpayTxnRef?: string | null;
  vnpayPayDate?: string | null;
  vnpayBankCode?: string | null;
  vnpayResponseCode?: string | null;
  invoiceEmailSent?: boolean;
  recipientName: string;
  recipientPhone: string;
  recipientEmail?: string | null;
  deliveryAddress: string;
  deliverySpeedNote?: string;
  cancelReason?: string;
  promotionId?: string | null;
  promotionCode?: string | null;
  stockDeducted?: boolean;
}

export interface Address {
  id: string;
  label: string;
  icon: 'home' | 'work' | 'location_on';
  recipientName: string;
  phone: string;
  street: string;
  wardDistrictCity: string;
  note?: string;
  isDefault: boolean;
}

export type AccountStatus = 'active' | 'warning' | 'suspended';

export type ViolationType =
  | 'not_received'
  | 'no_answer'
  | 'cancelled_too_much'
  | 'other';

export interface ViolationLog {
  id: number | string;
  userId: string;
  orderId?: string | null;
  violationType: ViolationType | string;
  note: string;
  reportedBy?: string;
  createdAt: string;
}

export interface UserProfile {
  id: string;
  name: string;
  phone: string;
  email: string;
  birthday: string;
  gender: 'Nữ' | 'Nam' | 'Khác';
  avatar: string;
  tier: string;
  points: number;
  nextTierPoints: number;
  tasteMatchPercent: number;
  tasteTags: string[];
  tastePreferences?: TastePreferences;
  onboardingCompleted?: boolean;
  isSignedIn: boolean;
  role?: 'customer' | 'staff' | 'admin';
  violationCount?: number;
  accountStatus?: AccountStatus;
}

export type CustomerSegmentType = 'new_user' | 'loyal_user' | 'inactive_user';

export interface ManagedCustomerRecord {
  id: string;
  name: string;
  phone: string;
  email: string;
  tier: string;
  points: number;
  status: 'active' | 'locked';
  violationCount?: number;
  accountStatus?: AccountStatus;
  joinedDate: string;
  favoriteDrink: string;
  tasteTags?: string[];
  tastePreferences?: TastePreferences;
  segmentOverride?: CustomerSegmentType;
  role?: 'customer' | 'staff' | 'admin';
  experimentGroup?: ExperimentGroup;
}

export interface AlgorithmSettings {
  contentWeight: number; // 0-100
  collabWeight: number; // 0-100
  bestsellerWeight: number; // 0-100
  homeModules: {
    bestSeller: boolean;
    newArrivals: boolean;
    tasteMatch: boolean;
    memberFavorites: boolean;
    perfectCombo: boolean;
  };
}

export type InteractionAction =
  | 'view'
  | 'click'
  | 'add_to_cart'
  | 'purchase'
  | 'like'
  | 'dislike';

export type InteractionSource =
  | 'home_recommend'
  | 'menu'
  | 'for_you'
  | 'side_cart'
  | 'detail'
  | 'search'
  | 'swipe';

export interface InteractionEvent {
  id: string;
  user_id: string;
  product_id: string;
  action: InteractionAction;
  source: InteractionSource;
  is_recommended: boolean;
  experiment_variant?: ExperimentGroup | string;
  timestamp: string;
}

export interface ModuleRecommendationStat {
  source: InteractionSource;
  label: string;
  views: number;
  clicks: number;
  adds: number;
  purchases: number;
  ctrPct: number;
  conversionPct: number;
}

export type StaffRole = 'staff' | 'admin';

export interface StaffMember {
  id: string;
  name: string;
  phone: string;
  role: StaffRole;
  isActive: boolean;
  createdAt: string;
  handledOrdersCount?: number;
}

export type PromotionDiscountType = 'percent' | 'fixed';

export interface PromotionRecord {
  id: string;
  name: string;
  code: string;
  discountType: PromotionDiscountType;
  discountValue: number;
  minOrderValue: number;
  maxDiscount: number | null;
  startDate: string;
  endDate: string;
  isActive: boolean;
  createdAt?: string;
  usageCount?: number;
}

export type StatsPeriod = 'day' | 'week' | 'month';

export type TimeContextPeriod = 'morning' | 'afternoon' | 'evening' | 'night';

export interface TimeContextInfo {
  period: TimeContextPeriod;
  greeting: string;
  title: string;
  subtitle: string;
  suggestTags: string[];
  hour: number;
}

export interface CrossSellRecommendationItem {
  product: Product;
  pairCount: number;
  isFallback?: boolean;
  reason?: string;
  reasonType?: 'co_occurrence' | 'flavor_match' | 'bestseller';
}

export type XaiReasonType = 'history' | 'content' | 'collab' | 'bestseller';

export interface XaiReason {
  type: XaiReasonType;
  text: string;
}

export interface ForYouRecommendationItem {
  product: Product;
  matchPercent: number;
  reasons: XaiReason[];
}

export interface TrendingProductItem {
  product: Product;
  purchaseCount24h: number;
  isFallback?: boolean;
}

export type ExperimentGroup = 'A' | 'B' | 'control';

export type ABAlgorithmType =
  | 'hybrid'
  | 'bestseller_only'
  | 'content_only'
  | 'collab_only';

export interface ABTestingConfig {
  isActive: boolean;
  groupAAlgorithm: ABAlgorithmType;
  groupBAlgorithm: ABAlgorithmType;
  splitRatio: number; // 10 - 90 (% user vào Nhóm A)
  updatedAt?: string;
}

export interface ABGroupMetrics {
  impressions: number;
  clicks: number;
  conversions: number;
  revenue: number;
  ctr: number;
  conversionRate: number;
  usersCount: number;
}

export interface ABDailyTrendPoint {
  date: string;
  revenueA: number;
  revenueB: number;
  clicksA: number;
  clicksB: number;
}

export interface ABTestingStatsResponse {
  period: '7d' | '30d' | 'all';
  isActive: boolean;
  config: ABTestingConfig;
  groupA: ABGroupMetrics;
  groupB: ABGroupMetrics;
  deltas: {
    ctrPercentDiff: number;
    conversionPercentDiff: number;
    revenuePercentDiff: number;
    summaryText: string;
  };
  dailyTrend: ABDailyTrendPoint[];
  conclusion: string;
  hasEnoughData: boolean;
}

export type NotificationType = 'order' | 'alert' | 'promo';
export type NotificationSeverity = 'info' | 'warning' | 'danger';
export type NotificationAudience = 'customer' | 'staff' | 'admin';

export interface AppNotification {
  id: number | string;
  userId: string;
  title: string;
  message: string;
  type: NotificationType;
  severity?: NotificationSeverity;
  audience?: NotificationAudience;
  orderId?: string | null;
  promoCode?: string | null;
  isRead: boolean;
  createdAt: string;
}
