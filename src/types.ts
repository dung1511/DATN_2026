export type ScreenRoute =
  | 'home'
  | 'about'
  | 'menu'
  | 'for-you'
  | 'contact'
  | 'product'
  | 'cart'
  | 'auth'
  | 'admin'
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

export type OrderStatus = 'delivered' | 'processing' | 'cancelled';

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
  userId?: string;
  date: string;
  status: OrderStatus;
  statusLabel: string;
  items: OrderItem[];
  subtotal: number;
  shippingFee: number;
  discount: number;
  total: number;
  paymentMethod: string;
  recipientName: string;
  recipientPhone: string;
  deliveryAddress: string;
  deliverySpeedNote?: string;
  cancelReason?: string;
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
  role?: 'customer' | 'admin';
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
  joinedDate: string;
  favoriteDrink: string;
  tasteTags?: string[];
  tastePreferences?: TastePreferences;
  segmentOverride?: CustomerSegmentType;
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

export type InteractionAction = 'view' | 'click' | 'add_to_cart' | 'purchase';

export type InteractionSource =
  | 'home_recommend'
  | 'menu'
  | 'for_you'
  | 'side_cart'
  | 'detail'
  | 'search';

export interface InteractionEvent {
  id: string;
  user_id: string;
  product_id: string;
  action: InteractionAction;
  source: InteractionSource;
  is_recommended: boolean;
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


