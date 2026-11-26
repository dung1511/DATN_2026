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
  isSignedIn: boolean;
  role?: 'customer' | 'admin';
}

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
}
