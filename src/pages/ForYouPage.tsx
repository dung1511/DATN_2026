import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CartItem,
  MilkPreference,
  Order,
  Product,
  ScreenRoute,
  TastePreferences,
  UserProfile,
} from '../types';
import {
  formatVnd,
  FREESHIP_THRESHOLD,
  MARKET_BASKET_RULES,
  MarketBasketRule,
  PRODUCTS,
  STANDARD_SHIPPING_FEE,
} from '../data/dauData';
import { SafeImage } from '../components/SafeImage';
import { ProductCard } from '../components/ProductCard';

type TimeSlot = 'morning' | 'noon' | 'afternoon' | 'evening';
type WeatherType = 'sunny' | 'rainy' | 'cool';
type MoodType = 'focus' | 'relax' | 'energy' | 'light';

interface ForYouPageProps {
  user: UserProfile;
  cart: CartItem[];
  orders: Order[];
  onSelectProduct: (productId: string) => void;
  onQuickAdd: (product: Product) => void;
  onAddConfiguredProduct: (
    product: Product,
    options: {
      size?: string;
      ice?: string;
      sugar?: string;
      unitPrice: number;
      quantity: number;
    }
  ) => void;
  onAddCombo: () => void;
  onUpdateTasteTags: (tags: string[]) => void;
  onUpdateTastePreferences?: (
    prefs: TastePreferences,
    silent?: boolean
  ) => Promise<void> | void;
  onNavigate: (route: ScreenRoute) => void;
  onDemoCrossSellToast: () => void;
  onDemoPostPurchaseToast: () => void;
}

const AVAILABLE_TASTE_TAGS = [
  '#TràTráiCây',
  '#ÍtĐường',
  '#ThảoMộcỦLạnh',
  '#ThíchBánhNgọtThủCông',
  '#KhôngSữaBò',
  '#KhôngCaffeine',
  '#OolongNúiCao',
  '#MatchaUji',
];

function detectCurrentTimeSlot(): TimeSlot {
  const h = new Date().getHours();
  if (h >= 6 && h < 11) return 'morning';
  if (h >= 11 && h < 14) return 'noon';
  if (h >= 14 && h < 18) return 'afternoon';
  return 'evening';
}

const TIME_OPTIONS: { id: TimeSlot; label: string; sub: string; icon: string }[] = [
  { id: 'morning', label: 'Buổi sáng', sub: '06:00 – 11:00', icon: 'wb_twilight' },
  { id: 'noon', label: 'Buổi trưa', sub: '11:00 – 14:00', icon: 'wb_sunny' },
  { id: 'afternoon', label: 'Buổi chiều', sub: '14:00 – 18:00', icon: 'coffee' },
  { id: 'evening', label: 'Buổi tối', sub: '18:00 – 22:00', icon: 'bedtime' },
];

const WEATHER_OPTIONS: { id: WeatherType; label: string; temp: string; icon: string }[] = [
  { id: 'sunny', label: 'Nắng ấm', temp: '31°C', icon: 'light_mode' },
  { id: 'rainy', label: 'Mưa nhẹ', temp: '23°C', icon: 'rainy' },
  { id: 'cool', label: 'Se lạnh', temp: '19°C', icon: 'air' },
];

const MOOD_OPTIONS: { id: MoodType; label: string; icon: string }[] = [
  { id: 'focus', label: 'Tập trung làm việc', icon: 'psychology' },
  { id: 'relax', label: 'Thư giãn an yên', icon: 'spa' },
  { id: 'energy', label: 'Nạp năng lượng', icon: 'bolt' },
  { id: 'light', label: 'Thanh nhẹ ít calo', icon: 'eco' },
];

const DEFAULT_PREFS: TastePreferences = {
  caffeineStrength: 2,
  sweetness: 2,
  sourness: 3,
  milkType: 'none',
};

const MILK_PREF_LABELS: Record<MilkPreference, string> = {
  none: 'Không sữa',
  dairy: 'Sữa tươi',
  plant: 'Sữa hạt',
};

export const ForYouPage: React.FC<ForYouPageProps> = ({
  user,
  cart,
  orders,
  onSelectProduct,
  onQuickAdd,
  onAddConfiguredProduct,
  onAddCombo,
  onUpdateTasteTags,
  onUpdateTastePreferences,
  onNavigate,
  onDemoCrossSellToast,
  onDemoPostPurchaseToast,
}) => {
  const [editingTags, setEditingTags] = useState(false);
  const [tastePrefs, setTastePrefs] = useState<TastePreferences>(
    user.tastePreferences || DEFAULT_PREFS
  );
  const [prefSyncStatus, setPrefSyncStatus] = useState<'idle' | 'pending' | 'saving' | 'saved'>('idle');
  const userEditedPrefsRef = useRef(false);

  useEffect(() => {
    if (user.tastePreferences) {
      userEditedPrefsRef.current = false;
      setTastePrefs(user.tastePreferences);
    }
  }, [user.tastePreferences]);

  // Debounce 500ms khi người dùng kéo thanh trượt hoặc đổi loại sữa + hiển thị spinner đang đồng bộ
  useEffect(() => {
    if (!userEditedPrefsRef.current) return;
    let active = true;
    setPrefSyncStatus('pending');
    const timer = window.setTimeout(async () => {
      if (!active) return;
      setPrefSyncStatus('saving');
      try {
        await onUpdateTastePreferences?.(tastePrefs, true);
      } finally {
        if (active) {
          userEditedPrefsRef.current = false;
          setPrefSyncStatus('saved');
        }
      }
    }, 500);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [tastePrefs, onUpdateTastePreferences]);

  const updateTastePrefField = <K extends keyof TastePreferences>(
    key: K,
    value: TastePreferences[K]
  ) => {
    userEditedPrefsRef.current = true;
    setTastePrefs((prev) => ({ ...prev, [key]: value }));
  };

  const [timeSlot, setTimeSlot] = useState<TimeSlot>(() => detectCurrentTimeSlot());
  const [weather, setWeather] = useState<WeatherType>('sunny');
  const [mood, setMood] = useState<MoodType>('relax');

  // === 1. CONTEXT-AWARE RECOMMENDATION SCORING ENGINE ===
  const contextResults = useMemo(() => {
    const userTagsLower = user.tasteTags.map((t) => t.replace('#', '').toLowerCase());

    const scored = PRODUCTS.filter((p) => p.contextProfiles).map((product) => {
      const ctx = product.contextProfiles!;
      let score = 56;
      const reasons: string[] = [];

      if (ctx.times.includes(timeSlot)) score += 15;
      if (ctx.weathers.includes(weather)) score += 13;
      if (ctx.moods.includes(mood)) score += 12;

      if (timeSlot === 'evening') {
        if (product.caffeineLevel === 'none') {
          score += 10;
          reasons.push('0% Caffeine êm giấc tối');
        } else if (product.caffeineLevel === 'low') {
          score += 3;
        } else if (product.caffeineLevel === 'high') {
          score -= 18;
        }
      }

      if (weather === 'sunny' && product.tags.some((t) => t.includes('Trà trái cây'))) {
        score += 5;
      }
      if (
        (weather === 'rainy' || weather === 'cool') &&
        (product.subCategory?.includes('Thảo mộc') ||
          product.tags.some((t) => t.includes('Thảo mộc') || t.includes('Món nóng')) ||
          product.category === 'pastries')
      ) {
        score += 6;
      }

      const productTagsNorm = product.tags.join(' ').toLowerCase().replace(/\s+/g, '');
      const hasTagOverlap = userTagsLower.some((ut) => {
        if (ut === 'ítđường' && productTagsNorm.includes('ítngọt')) return true;
        if (ut === 'khôngsữabò' && productTagsNorm.includes('thuầnchay')) return true;
        return productTagsNorm.includes(ut);
      });
      if (hasTagOverlap) {
        score += 5;
        reasons.push('Khớp hồ sơ vị giác');
      }

      const clampedScore = Math.min(99, Math.max(68, score));
      return {
        product,
        contextScore: clampedScore,
        reasons,
      };
    });

    scored.sort((a, b) => b.contextScore - a.contextScore);
    return scored.slice(0, 4);
  }, [timeSlot, weather, mood, user.tasteTags]);

  const contextHeadline = useMemo(() => {
    const tLabel = TIME_OPTIONS.find((t) => t.id === timeSlot)?.label || '';
    const wLabel = WEATHER_OPTIONS.find((w) => w.id === weather)?.label || '';
    const mLabel = MOOD_OPTIONS.find((m) => m.id === mood)?.label || '';

    const strategy =
      timeSlot === 'evening'
        ? 'Ưu tiên thảo mộc 0% Caffeine & bánh nhẹ dịu dạ dày'
        : weather === 'sunny'
        ? 'Ưu tiên cốt trà ủ lạnh thanh nhiệt & trái cây tươi ít đường'
        : weather === 'rainy' || weather === 'cool'
        ? 'Ưu tiên hương quế/sen ấm áp & bánh nướng thủ công'
        : 'Cân bằng trà nguyên bản giàu L-Theanine & năng lượng sạch';

    return `${tLabel} · Trời ${wLabel.toLowerCase()} · ${mLabel} — ${strategy}.`;
  }, [timeSlot, weather, mood]);

  // === 2. MARKET BASKET ANALYSIS ENGINE (LIVE CART + ORDERS FALLBACK) ===
  const marketBasket = useMemo(() => {
    const usingCart = cart.length > 0;
    const activeItems = usingCart
      ? cart.map((c) => ({
          productId: c.productId,
          quantity: c.quantity,
          unitPrice: c.unitPrice,
          name: c.name,
        }))
      : (orders[0]?.items || []).map((o) => ({
          productId: o.productId,
          quantity: o.quantity,
          unitPrice: o.unitPrice,
          name: o.name,
        }));

    const itemProductIds = new Set(activeItems.map((i) => i.productId));
    const categoryTotals = { drinks: 0, pastries: 0, 'tea-gifts': 0, accessories: 0 };
    const categoryCounts = { drinks: 0, pastries: 0, 'tea-gifts': 0, accessories: 0 };

    let subtotal = 0;
    activeItems.forEach((item) => {
      const lineTotal = item.unitPrice * item.quantity;
      subtotal += lineTotal;
      const prod = PRODUCTS.find((p) => p.id === item.productId);
      if (prod) {
        categoryTotals[prod.category] += lineTotal;
        categoryCounts[prod.category] += item.quantity;
      }
    });

    const totalQty = activeItems.reduce((s, i) => s + i.quantity, 0);
    const remainingForFreeShip = usingCart ? Math.max(0, FREESHIP_THRESHOLD - subtotal) : FREESHIP_THRESHOLD;
    const freeShipPct = usingCart ? Math.min(100, Math.round((subtotal / FREESHIP_THRESHOLD) * 100)) : 0;

    const matchedRules: {
      rule: MarketBasketRule;
      recommendedProduct: Product;
      triggerLabel: string;
      alreadyInCart: boolean;
      freeshipUnlock: boolean;
    }[] = [];

    for (const rule of MARKET_BASKET_RULES) {
      const recProduct = PRODUCTS.find((p) => p.id === rule.recommendedProductId);
      if (!recProduct) continue;

      let triggered = false;
      let triggerLabel = '';

      if (rule.triggerProductIds) {
        const hitId = rule.triggerProductIds.find((id) => itemProductIds.has(id));
        if (hitId) {
          triggered = true;
          triggerLabel = PRODUCTS.find((p) => p.id === hitId)?.name || 'Món trong giỏ';
        }
      }
      if (!triggered && rule.triggerCategory) {
        if (categoryCounts[rule.triggerCategory] > 0) {
          triggered = true;
          triggerLabel =
            rule.triggerCategory === 'drinks'
              ? 'Đồ uống trong giỏ'
              : rule.triggerCategory === 'pastries'
              ? 'Bánh ngọt trong giỏ'
              : rule.triggerCategory === 'tea-gifts'
              ? 'Trà khô & Quà tặng'
              : 'Phụ kiện';
        }
      }

      if (triggered) {
        matchedRules.push({
          rule,
          recommendedProduct: recProduct,
          triggerLabel,
          alreadyInCart: usingCart && itemProductIds.has(recProduct.id),
          freeshipUnlock:
            usingCart &&
            remainingForFreeShip > 0 &&
            recProduct.basePrice >= remainingForFreeShip,
        });
      }
    }

    matchedRules.sort((a, b) => {
      if (a.alreadyInCart !== b.alreadyInCart) return a.alreadyInCart ? 1 : -1;
      if (a.freeshipUnlock !== b.freeshipUnlock) return a.freeshipUnlock ? -1 : 1;
      return b.rule.lift - a.rule.lift;
    });

    let freeshipCandidate: Product | null = null;
    if (usingCart && remainingForFreeShip > 0) {
      const candidates = PRODUCTS.filter(
        (p) => !itemProductIds.has(p.id) && p.basePrice >= remainingForFreeShip
      ).sort((a, b) => a.basePrice - b.basePrice);
      freeshipCandidate = candidates[0] || PRODUCTS.find((p) => p.id === 'banh-flan-cot-dua') || null;
    }

    const hasDrinks = categoryCounts.drinks > 0;
    const hasPastries = categoryCounts.pastries > 0;
    let balanceStatus = 'Chưa có sản phẩm trong giỏ';
    let balanceTip = 'Thêm món bất kỳ để hệ thống phân tích độ cân bằng vị giác & tối ưu phí giao.';
    if (usingCart) {
      if (hasDrinks && hasPastries) {
        balanceStatus = 'Giỏ hàng Cân bằng Lý tưởng (Trà + Bánh)';
        balanceTip =
          remainingForFreeShip > 0
            ? `Chỉ thiếu ${formatVnd(remainingForFreeShip)} nữa để mở khóa Freeship Xanh (tiết kiệm ${formatVnd(STANDARD_SHIPPING_FEE)}).`
            : 'Bạn đã đạt Freeship Xanh 0đ với sự kết hợp đồ uống thanh mát & bánh thủ công.';
      } else if (hasDrinks && !hasPastries) {
        balanceStatus = 'Đơn thuần Đồ uống — Thiếu món ăn kèm cân bằng vị';
        balanceTip =
          'Theo dữ liệu giỏ hàng DAU, ghép thêm 1 bánh ít ngọt giúp giảm cảm giác chát trà và tăng 2.6x mức độ hài lòng.';
      } else if (!hasDrinks && hasPastries) {
        balanceStatus = 'Đơn Bánh ngọt — Nên ghép Trà ủ lạnh';
        balanceTip =
          'Thêm một ly Trà Đào Cam Sả hoặc Trà Sen 0% đường sẽ giúp cân bằng vị béo bơ sữa.';
      } else {
        balanceStatus = 'Đơn Trà khô & Phụ kiện Sống Xanh';
        balanceTip = 'Gợi ý kết hợp thêm ấm gốm Bát Tràng hoặc tách men ngọc để trọn vẹn nghi thức pha trà.';
      }
    }

    return {
      usingCart,
      subtotal,
      totalQty,
      categoryTotals,
      categoryCounts,
      remainingForFreeShip,
      freeShipPct,
      rules: matchedRules.slice(0, 4),
      freeshipCandidate,
      balanceStatus,
      balanceTip,
    };
  }, [cart, orders]);

  const favoriteIds = ['tra-dao-cam-sa', 'banh-flan-cot-dua', 'tra-sen-bach-diep'];
  const favorites = PRODUCTS.filter((p) => favoriteIds.includes(p.id));

  const changeUpIds = ['bach-tra-cam-que', 'o-long-tram-huong', 'tra-shan-tuyet-ta-xua'];
  const changeUps = PRODUCTS.filter((p) => changeUpIds.includes(p.id));

  const peachTea = PRODUCTS.find((p) => p.id === 'tra-dao-cam-sa')!;
  const cookie = PRODUCTS.find((p) => p.id === 'banh-quy-bo-vani')!;

  const toggleTag = (tag: string) => {
    if (user.tasteTags.includes(tag)) {
      if (user.tasteTags.length > 1) {
        onUpdateTasteTags(user.tasteTags.filter((t) => t !== tag));
      }
    } else {
      onUpdateTasteTags([...user.tasteTags, tag]);
    }
  };

  return (
    <div className="w-full">
      {/* ===================================================================
       * BAND 1 (WARM IVORY): PERSONAL TASTE PROFILE & REAL-TIME PREVIEW
       * =================================================================== */}
      <section className="w-full bg-background py-10 sm:py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          {/* Interactive Micro-Moment Bar */}
          <div className="bg-surface-container-low rounded-2xl p-3.5 sm:px-5 border border-outline-variant/50 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-espresso">
              <span className="material-symbols-outlined text-[19px] text-amber">bolt</span>
              <span>Trải nghiệm Gợi ý Thời gian thực (DAU Micro-Moments):</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onDemoCrossSellToast}
                className="px-3.5 py-1.5 rounded-full bg-surface-container-lowest border border-outline-variant/50 text-espresso text-xs font-semibold hover:border-amber transition-colors cursor-pointer"
              >
                1. Gợi ý kèm khi thêm món
              </button>
              <button
                type="button"
                onClick={onDemoPostPurchaseToast}
                className="px-3.5 py-1.5 rounded-full bg-espresso text-[#f7f1e5] text-xs font-semibold hover:bg-primary transition-colors cursor-pointer"
              >
                2. Chạm gu sau thanh toán
              </button>
            </div>
          </div>

          {/* Taste Summary + Compatibility Ring */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-stretch">
            <div className="lg:col-span-7 bg-surface-container-lowest rounded-[2rem] p-6 sm:p-9 shadow-zen border border-outline-variant/40 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <span className="font-script text-2xl sm:text-3xl text-amber">
                    {user.isSignedIn
                      ? `Chào ${user.name.split(' ').slice(-2).join(' ')} ơi!`
                      : 'Chào bạn mới ghé DAU!'}
                  </span>
                  {user.isSignedIn ? (
                    <span className="font-mono-num text-xs font-semibold text-primary">
                      {user.tier} · {user.points} điểm
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onNavigate('auth')}
                      className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                    >
                      Đăng nhập để lưu khẩu vị &amp; tích điểm →
                    </button>
                  )}
                </div>

                <h1 className="font-display text-3xl sm:text-4xl font-bold text-espresso leading-tight">
                  Không gian gợi ý <span className="text-primary italic font-editorial font-semibold">chuẩn gu &amp; thông minh</span>
                </h1>
                <p className="font-prose text-sm sm:text-base text-on-surface-variant leading-relaxed">
                  Kết hợp hồ sơ vị giác cá nhân, <strong>Gợi ý theo Ngữ cảnh</strong> (giờ trong ngày,
                  thời tiết, tâm trạng) và <strong>Phân tích Giỏ hàng (Market Basket)</strong> để
                  tối ưu từng tách trà bạn chọn.
                </p>
              </div>

              {/* Taste Hashtags */}
              <div className="mt-6 pt-5 border-t border-outline-variant/35 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-secondary">
                    Từ khóa vị giác của bạn
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditingTags((prev) => !prev)}
                    className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                  >
                    {editingTags ? 'Hoàn tất' : 'Chỉnh sửa gu'}
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {(editingTags
                    ? AVAILABLE_TASTE_TAGS
                    : user.tasteTags.length > 0
                    ? user.tasteTags
                    : ['#ChưaChọnTag']
                  ).map((tag) => {
                    const isPlaceholder = tag === '#ChưaChọnTag';
                    const selected = !isPlaceholder && user.tasteTags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        disabled={!editingTags || isPlaceholder}
                        onClick={() => !isPlaceholder && toggleTag(tag)}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all ${
                          selected
                            ? 'bg-primary text-on-primary'
                            : 'bg-surface-container-low text-on-surface-variant border border-outline-variant/40'
                        } ${editingTags && !isPlaceholder ? 'cursor-pointer hover:scale-105' : 'cursor-default'}`}
                      >
                        {tag}
                        {editingTags && !isPlaceholder && (selected ? ' ✓' : ' +')}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Gu của tôi — Interactive 1-5 Sliders & Milk Type (Debounced 500ms) */}
              <div className="mt-6 pt-5 border-t border-outline-variant/35 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-secondary">
                        Gu của tôi · Thanh trượt khẩu vị (1–5)
                      </span>
                      {(prefSyncStatus === 'pending' || prefSyncStatus === 'saving') && (
                        <span
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary"
                          aria-live="polite"
                        >
                          <svg
                            className="w-3.5 h-3.5 animate-spin text-primary"
                            viewBox="0 0 24 24"
                            fill="none"
                            aria-hidden="true"
                          >
                            <circle
                              className="opacity-25"
                              cx="12"
                              cy="12"
                              r="10"
                              stroke="currentColor"
                              strokeWidth="3"
                            />
                            <path
                              className="opacity-85"
                              fill="currentColor"
                              d="M4 12a8 8 0 018-8v3a5 5 0 00-5 5H4z"
                            />
                          </svg>
                          <span>
                            {prefSyncStatus === 'saving'
                              ? 'Đang cập nhật hệ thống...'
                              : 'Đang chuẩn bị đồng bộ...'}
                          </span>
                        </span>
                      )}
                      {prefSyncStatus === 'saved' && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#16A34A]">
                          <span className="material-symbols-outlined text-[14px]">check_circle</span>
                          <span>Đã đồng bộ</span>
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-on-surface-variant mt-0.5">
                      {prefSyncStatus === 'pending' || prefSyncStatus === 'saving'
                        ? 'Hệ thống đang tính lại độ hợp gu từ thanh trượt vị giác của bạn.'
                        : prefSyncStatus === 'saved'
                        ? 'Khẩu vị mới đã được lưu và áp dụng cho các gợi ý tiếp theo.'
                        : 'Cập nhật trực tiếp khẩu vị cá nhân để DAU gợi ý chuẩn gu hơn.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={prefSyncStatus === 'saving'}
                    onClick={async () => {
                      userEditedPrefsRef.current = false;
                      setPrefSyncStatus('saving');
                      try {
                        await onUpdateTastePreferences?.(tastePrefs, false);
                      } finally {
                        setPrefSyncStatus('saved');
                      }
                    }}
                    className="px-4 py-2 rounded-xl bg-pastel-sage hover:bg-pastel-sage-hover text-[#132216] text-xs font-bold transition-colors cursor-pointer disabled:opacity-60 inline-flex items-center gap-1.5"
                  >
                    {prefSyncStatus === 'saving' && (
                      <svg
                        className="w-3.5 h-3.5 animate-spin"
                        viewBox="0 0 24 24"
                        fill="none"
                        aria-hidden="true"
                      >
                        <circle
                          className="opacity-25"
                          cx="12"
                          cy="12"
                          r="10"
                          stroke="currentColor"
                          strokeWidth="3"
                        />
                        <path
                          className="opacity-85"
                          fill="currentColor"
                          d="M4 12a8 8 0 018-8v3a5 5 0 00-5 5H4z"
                        />
                      </svg>
                    )}
                    <span>Lưu Gu của tôi</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-surface-container-low/60 p-4 rounded-2xl border border-outline-variant/35">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="pref-caffeine" className="font-semibold text-espresso">
                        Độ đậm / Caffeine
                      </label>
                      <span className="font-mono-num font-bold text-primary">
                        {tastePrefs.caffeineStrength}/5
                      </span>
                    </div>
                    <input
                      id="pref-caffeine"
                      type="range"
                      min={1}
                      max={5}
                      step={1}
                      value={tastePrefs.caffeineStrength}
                      onChange={(e) =>
                        updateTastePrefField(
                          'caffeineStrength',
                          Number(e.target.value) as 1 | 2 | 3 | 4 | 5
                        )
                      }
                      className="w-full accent-[#2C4C35] cursor-pointer"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="pref-sweetness" className="font-semibold text-espresso">
                        Độ ngọt
                      </label>
                      <span className="font-mono-num font-bold text-primary">
                        {tastePrefs.sweetness}/5
                      </span>
                    </div>
                    <input
                      id="pref-sweetness"
                      type="range"
                      min={1}
                      max={5}
                      step={1}
                      value={tastePrefs.sweetness}
                      onChange={(e) =>
                        updateTastePrefField(
                          'sweetness',
                          Number(e.target.value) as 1 | 2 | 3 | 4 | 5
                        )
                      }
                      className="w-full accent-[#2C4C35] cursor-pointer"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="pref-sourness" className="font-semibold text-espresso">
                        Độ chua thanh
                      </label>
                      <span className="font-mono-num font-bold text-primary">
                        {tastePrefs.sourness}/5
                      </span>
                    </div>
                    <input
                      id="pref-sourness"
                      type="range"
                      min={1}
                      max={5}
                      step={1}
                      value={tastePrefs.sourness}
                      onChange={(e) =>
                        updateTastePrefField(
                          'sourness',
                          Number(e.target.value) as 1 | 2 | 3 | 4 | 5
                        )
                      }
                      className="w-full accent-[#2C4C35] cursor-pointer"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs font-semibold text-espresso">Loại sữa ưa thích:</span>
                  <div className="flex flex-wrap gap-2">
                    {(['none', 'dairy', 'plant'] as MilkPreference[]).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => updateTastePrefField('milkType', m)}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                          tastePrefs.milkType === m
                            ? 'bg-espresso text-[#faf4ea] border-espresso'
                            : 'bg-surface-container-low text-on-surface-variant border-outline-variant/45 hover:border-pastel-sage'
                        }`}
                      >
                        {MILK_PREF_LABELS[m]}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 bg-surface-container rounded-[2rem] p-6 sm:p-8 border border-outline-variant/40 flex flex-col justify-between">
              <div className="flex items-center gap-5">
                <div className="relative w-24 h-24 shrink-0">
                  <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                    <circle cx="50" cy="50" r="42" fill="none" stroke="#d2dfd0" strokeWidth="9" />
                    <circle
                      cx="50"
                      cy="50"
                      r="42"
                      fill="none"
                      stroke="#2c4c35"
                      strokeWidth="9"
                      strokeLinecap="round"
                      strokeDasharray={`${(user.tasteMatchPercent / 100) * 263.9} 263.9`}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="font-mono-num text-xl font-bold text-espresso">
                      {user.tasteMatchPercent}%
                    </span>
                  </div>
                </div>

                <div>
                  <span className="font-editorial italic text-base text-primary">
                    Độ tương thích vị giác
                  </span>
                  <h2 className="font-display text-xl font-bold text-espresso mt-0.5">
                    {tastePrefs.sweetness <= 2 ? 'Gu Thanh Mát · Ít Ngọt' : 'Gu Đậm Đà · Cân Bằng'}
                  </h2>
                  <p className="font-prose text-xs text-on-surface-variant mt-1 leading-relaxed">
                    Ưu tiên: {MILK_PREF_LABELS[tastePrefs.milkType]} · Độ đậm{' '}
                    {tastePrefs.caffeineStrength}/5 · Chua thanh {tastePrefs.sourness}/5.
                  </p>
                </div>
              </div>

              <div className="mt-6 space-y-3">
                {[
                  {
                    label: 'Độ đậm / Caffeine',
                    pct: tastePrefs.caffeineStrength * 20,
                    desc: `${tastePrefs.caffeineStrength}/5 (${
                      tastePrefs.caffeineStrength <= 2 ? 'Êm dịu' : tastePrefs.caffeineStrength >= 4 ? 'Đậm vị' : 'Vừa vặn'
                    })`,
                  },
                  {
                    label: 'Độ ngọt mong muốn',
                    pct: tastePrefs.sweetness * 20,
                    desc: `${tastePrefs.sweetness}/5 (${
                      tastePrefs.sweetness <= 2 ? 'Ít ngọt thanh' : tastePrefs.sweetness >= 4 ? 'Ngọt đậm' : 'Cân bằng'
                    })`,
                  },
                  {
                    label: 'Độ chua thanh trái cây',
                    pct: tastePrefs.sourness * 20,
                    desc: `${tastePrefs.sourness}/5 · ${MILK_PREF_LABELS[tastePrefs.milkType]}`,
                  },
                ].map((bar) => (
                  <div key={bar.label} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-espresso">{bar.label}</span>
                      <span className="font-mono-num text-on-surface-variant">{bar.desc}</span>
                    </div>
                    <div className="h-2 rounded-full bg-surface-container-lowest overflow-hidden">
                      <div
                        className="h-full rounded-full bg-primary transition-all duration-500"
                        style={{ width: `${bar.pct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================
       * BAND 2 (DEEP BOTANICAL FOREST): CONTEXT-AWARE ENGINE
       * =================================================================== */}
      <section className="w-full bg-forest-deep text-[#f4efe4] py-14 sm:py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-7">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div>
              <span className="font-editorial italic text-lg text-[#e6c69f] flex items-center gap-2">
                <span className="material-symbols-outlined text-[18px]">tune</span>
                <span>Context-Aware Engine · Gợi ý theo Ngữ cảnh thực</span>
              </span>
              <h2 className="font-display text-2xl sm:text-4xl font-bold text-[#faf5ea] mt-1">
                Chọn thức uống theo khoảnh khắc hiện tại
              </h2>
            </div>

            <button
              type="button"
              onClick={() => {
                setTimeSlot(detectCurrentTimeSlot());
                setWeather('sunny');
                setMood('relax');
              }}
              className="self-start lg:self-auto px-4 py-2 rounded-full border border-[#e6c69f]/45 text-[#e6c69f] text-xs font-semibold hover:bg-[#e6c69f] hover:text-espresso transition-colors inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]">my_location</span>
              <span>Đồng bộ theo giờ hiện tại</span>
            </button>
          </div>

          {/* 3 Context Selectors */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 bg-white/[0.05] p-5 rounded-3xl border border-white/12">
            {/* Time */}
            <div className="space-y-2.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#e6c69f] flex items-center gap-1">
                <span className="material-symbols-outlined text-[15px]">schedule</span>
                <span>1. Khung giờ thưởng thức</span>
              </span>
              <div className="grid grid-cols-2 gap-2">
                {TIME_OPTIONS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTimeSlot(t.id)}
                    className={`p-2.5 rounded-2xl text-left border transition-all cursor-pointer ${
                      timeSlot === t.id
                        ? 'bg-[#c78b4e] text-espresso border-[#c78b4e] shadow-sm'
                        : 'bg-white/[0.04] text-[#efe8db] border-white/12 hover:border-[#e6c69f]/40'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <span className="material-symbols-outlined text-[15px]">{t.icon}</span>
                      <span>{t.label}</span>
                    </div>
                    <p
                      className={`font-mono-num text-[10px] mt-0.5 ${
                        timeSlot === t.id ? 'text-espresso/80' : 'text-[#c2ccc0]'
                      }`}
                    >
                      {t.sub}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            {/* Weather */}
            <div className="space-y-2.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#e6c69f] flex items-center gap-1">
                <span className="material-symbols-outlined text-[15px]">thermostat</span>
                <span>2. Thời tiết &amp; Không khí</span>
              </span>
              <div className="grid grid-cols-3 lg:grid-cols-1 gap-2">
                {WEATHER_OPTIONS.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => setWeather(w.id)}
                    className={`px-3 py-2.5 rounded-2xl border flex items-center justify-between transition-all cursor-pointer ${
                      weather === w.id
                        ? 'bg-[#c78b4e] text-espresso border-[#c78b4e] shadow-sm'
                        : 'bg-white/[0.04] text-[#efe8db] border-white/12 hover:border-[#e6c69f]/40'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 text-xs font-bold">
                      <span className="material-symbols-outlined text-[16px]">{w.icon}</span>
                      <span>{w.label}</span>
                    </span>
                    <span
                      className={`font-mono-num text-[11px] font-semibold ${
                        weather === w.id ? 'text-espresso' : 'text-[#e6c69f]'
                      }`}
                    >
                      {w.temp}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Mood */}
            <div className="space-y-2.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#e6c69f] flex items-center gap-1">
                <span className="material-symbols-outlined text-[15px]">mood</span>
                <span>3. Tâm trạng &amp; Nhu cầu</span>
              </span>
              <div className="grid grid-cols-2 gap-2">
                {MOOD_OPTIONS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMood(m.id)}
                    className={`p-2.5 rounded-2xl text-left border transition-all cursor-pointer flex items-center gap-2 ${
                      mood === m.id
                        ? 'bg-[#c78b4e] text-espresso border-[#c78b4e] shadow-sm'
                        : 'bg-white/[0.04] text-[#efe8db] border-white/12 hover:border-[#e6c69f]/40'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[16px] shrink-0">{m.icon}</span>
                    <span className="text-xs font-bold leading-tight">{m.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="px-5 py-3.5 rounded-2xl bg-white/[0.07] border border-[#e6c69f]/30 flex items-center gap-2.5 text-xs sm:text-sm text-[#f7eee2] font-prose">
            <span className="material-symbols-outlined text-[19px] text-[#e6c69f] shrink-0">
              auto_awesome
            </span>
            <span>{contextHeadline}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {contextResults.map(({ product, contextScore, reasons }) => {
              const ctx = product.contextProfiles;
              const defaultSize = product.sizes ? product.sizes[1] || product.sizes[0] : undefined;
              const recIce = ctx?.recommendedTemp || (weather === 'sunny' ? '70% đá' : '30% đá');
              const recSugar = ctx?.recommendedSugar || '50% đường';

              return (
                <div
                  key={product.id}
                  onClick={() => onSelectProduct(product.id)}
                  className="group bg-white/[0.06] rounded-[1.5rem] p-4 border border-white/12 hover:border-[#d69b5c]/60 transition-all flex flex-col cursor-pointer"
                >
                  <div className="relative aspect-square rounded-2xl overflow-hidden bg-black/25 mb-3.5">
                    <SafeImage
                      src={product.image}
                      alt={product.name}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                    <span className="font-mono-num absolute top-3 left-3 px-2.5 py-1 rounded-full bg-espresso/90 text-[#e6c69f] text-[11px] font-bold">
                      Hợp ngữ cảnh {contextScore}%
                    </span>
                    {product.caffeineLevel === 'none' && (
                      <span className="absolute bottom-3 left-3 px-2.5 py-0.5 rounded-full bg-forest-deep/90 text-[#d6e9d6] text-[10px] font-semibold border border-white/15">
                        0% Caffeine
                      </span>
                    )}
                  </div>

                  <h3 className="font-display font-bold text-[#faf5ea] text-lg leading-snug group-hover:text-[#e6c69f] transition-colors">
                    {product.name}
                  </h3>

                  <p className="font-prose text-xs text-[#c2ccc0] mt-1.5 leading-relaxed line-clamp-2">
                    {ctx?.contextNote || product.shortDesc}
                  </p>

                  <div className="mt-3 pt-2.5 border-t border-white/10 space-y-1">
                    <p className="text-[11px] font-semibold text-[#e6c69f]">
                      {product.isDrinkCustomizable
                        ? `Pha chuẩn lúc này: ${recIce} · ${recSugar}`
                        : 'Món ăn kèm chuẩn vị'}
                    </p>
                    {reasons.length > 0 && (
                      <p className="text-[10px] text-[#c2ccc0]">• {reasons.join(' • ')}</p>
                    )}
                  </div>

                  <div className="mt-auto pt-4 flex items-center justify-between gap-2">
                    <span className="font-mono-num font-bold text-[#e6c69f] text-base">
                      {formatVnd(defaultSize ? defaultSize.price : product.basePrice)}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (product.isDrinkCustomizable) {
                          onAddConfiguredProduct(product, {
                            size: defaultSize?.label || 'Vừa (M)',
                            ice: recIce,
                            sugar: recSugar,
                            unitPrice: defaultSize ? defaultSize.price : product.basePrice,
                            quantity: 1,
                          });
                        } else {
                          onQuickAdd(product);
                        }
                      }}
                      className="px-3.5 py-2 rounded-full bg-[#c78b4e] text-espresso hover:bg-[#e6c69f] text-xs font-bold transition-colors cursor-pointer shrink-0"
                    >
                      Đặt theo ngữ cảnh
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ===================================================================
       * BAND 3 (WARM TERRACOTTA-SAND): MARKET BASKET ANALYSIS
       * =================================================================== */}
      <section className="w-full bg-surface-container-low py-14 sm:py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-7">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <span className="font-editorial italic text-lg text-terracotta flex items-center gap-1.5">
                <span className="material-symbols-outlined text-[18px]">hub</span>
                <span>Market Basket Analysis · Phân tích Giỏ hàng &amp; Luật kết hợp</span>
              </span>
              <h2 className="font-display text-2xl sm:text-4xl font-bold text-espresso mt-1">
                {marketBasket.usingCart
                  ? `Phân tích giỏ hàng hiện tại (${marketBasket.totalQty} món · ${formatVnd(marketBasket.subtotal)})`
                  : 'Phân tích dựa trên đơn hàng gần nhất của bạn'}
              </h2>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('cart')}
              className="self-start md:self-auto px-5 py-2.5 rounded-full bg-espresso text-[#faf4ea] text-xs font-bold hover:bg-primary transition-colors inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]">shopping_bag</span>
              <span>Mở giỏ hàng ({cart.reduce((s, i) => s + i.quantity, 0)})</span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 p-6 rounded-3xl bg-surface-container-lowest border border-outline-variant/45 space-y-4">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-terracotta">
                    Chẩn đoán cấu trúc giỏ hàng
                  </p>
                  <h3 className="font-display text-xl font-bold text-espresso mt-0.5">
                    {marketBasket.balanceStatus}
                  </h3>
                </div>
                <span className="px-3 py-1 rounded-full bg-surface-container-low text-xs font-semibold text-primary">
                  {marketBasket.usingCart ? 'Dữ liệu giỏ trực tiếp' : 'Dữ liệu đơn #DAU1024'}
                </span>
              </div>

              <p className="font-prose text-xs sm:text-sm text-on-surface-variant leading-relaxed">
                {marketBasket.balanceTip}
              </p>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                {[
                  {
                    label: 'Đồ uống',
                    count: marketBasket.categoryCounts.drinks,
                    total: marketBasket.categoryTotals.drinks,
                    icon: 'local_cafe',
                  },
                  {
                    label: 'Bánh ngọt',
                    count: marketBasket.categoryCounts.pastries,
                    total: marketBasket.categoryTotals.pastries,
                    icon: 'bakery_dining',
                  },
                  {
                    label: 'Trà & Quà',
                    count: marketBasket.categoryCounts['tea-gifts'],
                    total: marketBasket.categoryTotals['tea-gifts'],
                    icon: 'card_giftcard',
                  },
                  {
                    label: 'Phụ kiện',
                    count: marketBasket.categoryCounts.accessories,
                    total: marketBasket.categoryTotals.accessories,
                    icon: 'eco',
                  },
                ].map((cat) => (
                  <div
                    key={cat.label}
                    className={`p-3 rounded-2xl border ${
                      cat.count > 0
                        ? 'bg-surface-container border-primary/30'
                        : 'bg-surface-container-low/50 border-outline-variant/30 opacity-75'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold text-primary">
                      <span className="material-symbols-outlined text-[15px]">{cat.icon}</span>
                      <span>{cat.label}</span>
                    </div>
                    <p className="font-mono-num text-sm font-bold text-espresso mt-1">
                      {cat.count} món
                    </p>
                    <p className="font-mono-num text-[11px] text-on-surface-variant">
                      {formatVnd(cat.total)}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 p-6 rounded-3xl bg-surface-container-lowest border border-amber/40 flex flex-col justify-between space-y-4">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs font-bold text-espresso">
                  <span className="flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[18px] text-amber">
                      local_shipping
                    </span>
                    <span>Tối ưu ngưỡng Freeship Xanh (150k)</span>
                  </span>
                  <span className="font-mono-num text-primary">{marketBasket.freeShipPct}%</span>
                </div>

                <div className="h-2.5 rounded-full bg-surface-container-low overflow-hidden">
                  <div
                    className="h-full rounded-full bg-amber transition-all duration-500"
                    style={{ width: `${marketBasket.freeShipPct}%` }}
                  />
                </div>

                {marketBasket.usingCart && marketBasket.remainingForFreeShip === 0 ? (
                  <p className="text-xs text-primary font-semibold">
                    ✓ Tuyệt vời! Giỏ hàng đã đủ điều kiện Freeship Xanh 0đ (tiết kiệm 15.000đ).
                  </p>
                ) : (
                  <p className="font-prose text-xs text-on-surface-variant leading-relaxed">
                    {marketBasket.usingCart ? (
                      <>
                        Chỉ cần thêm{' '}
                        <strong className="font-mono-num text-terracotta">
                          {formatVnd(marketBasket.remainingForFreeShip)}
                        </strong>{' '}
                        để chuyển <strong>15.000đ phí ship</strong> thành món thưởng thức!
                      </>
                    ) : (
                      'Thêm món từ danh sách gợi ý để đạt ngưỡng Freeship Xanh 150.000đ.'
                    )}
                  </p>
                )}
              </div>

              {marketBasket.freeshipCandidate && (
                <div className="p-3 rounded-2xl bg-surface-container-low border border-outline-variant/40 flex items-center gap-3">
                  <div
                    onClick={() => onSelectProduct(marketBasket.freeshipCandidate!.id)}
                    className="w-14 h-14 rounded-xl overflow-hidden bg-surface-container shrink-0 cursor-pointer"
                  >
                    <SafeImage
                      src={marketBasket.freeshipCandidate.image}
                      alt={marketBasket.freeshipCandidate.name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <span className="text-[10px] font-bold uppercase text-terracotta">
                      Món bù Freeship thông minh
                    </span>
                    <p className="font-display text-sm font-bold text-espresso truncate">
                      {marketBasket.freeshipCandidate.name}
                    </p>
                    <p className="font-mono-num text-xs font-bold text-primary">
                      {formatVnd(marketBasket.freeshipCandidate.basePrice)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onQuickAdd(marketBasket.freeshipCandidate!)}
                    className="px-3.5 py-2 rounded-full bg-espresso text-[#faf4ea] text-xs font-semibold hover:bg-primary transition-colors shrink-0 cursor-pointer"
                  >
                    + Thêm
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Association Rules */}
          <div className="space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h3 className="font-display text-xl font-bold text-espresso flex items-center gap-2">
                <span className="material-symbols-outlined text-terracotta text-[20px]">
                  analytics
                </span>
                <span>Luật kết hợp đề xuất từ giỏ hàng (Association Rules)</span>
              </h3>
              <span className="font-editorial italic text-sm text-secondary">
                Xếp hạng theo chỉ số Lift &amp; Confidence thực tế tại DAU
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {marketBasket.rules.map(
                ({ rule, recommendedProduct, triggerLabel, alreadyInCart, freeshipUnlock }) => (
                  <div
                    key={rule.id}
                    className="p-5 rounded-3xl bg-surface-container-lowest border border-outline-variant/45 hover:shadow-zen transition-all flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="font-editorial italic text-sm text-terracotta font-semibold">
                          Kích hoạt từ: {triggerLabel}
                        </span>
                        <div className="font-mono-num flex items-center gap-2 text-[11px] font-semibold">
                          <span className="text-on-surface-variant">Sup {rule.supportPct}%</span>
                          <span className="text-outline">·</span>
                          <span className="text-primary">Conf {rule.confidencePct}%</span>
                          <span className="text-outline">·</span>
                          <span className="px-2 py-0.5 rounded-full bg-espresso text-[#e6c69f]">
                            Lift {rule.lift}x
                          </span>
                        </div>
                      </div>

                      <p className="font-display text-base font-bold text-espresso">
                        {rule.ruleLabel}
                      </p>
                      <p className="font-prose text-xs text-on-surface-variant leading-relaxed">
                        {rule.rationale}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-outline-variant/30 flex items-center gap-3">
                      <div
                        onClick={() => onSelectProduct(recommendedProduct.id)}
                        className="w-14 h-14 rounded-2xl overflow-hidden bg-surface-container shrink-0 cursor-pointer"
                      >
                        <SafeImage
                          src={recommendedProduct.image}
                          alt={recommendedProduct.name}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div
                        onClick={() => onSelectProduct(recommendedProduct.id)}
                        className="flex-1 min-w-0 cursor-pointer"
                      >
                        <p className="font-display text-sm font-bold text-espresso truncate hover:text-primary">
                          {recommendedProduct.name}
                        </p>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="font-mono-num text-xs font-bold text-primary">
                            {formatVnd(recommendedProduct.basePrice)}
                          </span>
                          {freeshipUnlock && (
                            <span className="text-[10px] font-bold text-terracotta bg-amber/15 px-2 py-0.5 rounded-full">
                              Mở khóa Freeship
                            </span>
                          )}
                        </div>
                      </div>

                      {alreadyInCart ? (
                        <span className="px-3.5 py-2 rounded-full bg-surface-container text-primary text-xs font-bold shrink-0">
                          ✓ Đã trong giỏ
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onQuickAdd(recommendedProduct)}
                          className="px-4 py-2 rounded-full bg-primary text-on-primary text-xs font-semibold hover:bg-espresso transition-colors shrink-0 cursor-pointer"
                        >
                          + Ghép vào giỏ
                        </button>
                      )}
                    </div>
                  </div>
                )
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================
       * BAND 4 (DEEP ESPRESSO + SAGE): SET CHIỀU AN YÊN & EXPLORATORY PICKS
       * =================================================================== */}
      <section className="w-full bg-background py-14 sm:py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-14">
          {/* Set Chiều An Yên */}
          <div className="bg-espresso text-[#f7f1e5] rounded-[2.25rem] p-6 sm:p-10 shadow-zen-lg">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-5 grid grid-cols-2 gap-4">
                <div
                  onClick={() => onSelectProduct(peachTea.id)}
                  className="rounded-3xl overflow-hidden aspect-square bg-black/30 cursor-pointer group"
                >
                  <SafeImage
                    src={peachTea.image}
                    alt={peachTea.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                </div>
                <div
                  onClick={() => onSelectProduct(cookie.id)}
                  className="rounded-3xl overflow-hidden aspect-square bg-black/30 cursor-pointer group"
                >
                  <SafeImage
                    src={cookie.image}
                    alt={cookie.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                </div>
              </div>

              <div className="lg:col-span-7 space-y-4">
                <span className="font-script text-2xl sm:text-3xl text-[#e6c69f] block">
                  Kết hợp dành riêng chiều nay · Tiết kiệm 10%
                </span>

                <h2 className="font-display text-2xl sm:text-4xl font-bold text-[#faf5ea] leading-snug">
                  Set Chiều An Yên: Trà Đào Cam Sả &amp; Bánh Quy Bơ Madagascar
                </h2>

                <p className="font-prose text-sm sm:text-base text-[#cfc4b6] leading-relaxed">
                  Vị trà đào cam sả 50% đường thanh mát giúp làm dịu vòm miệng sau từng miếng bánh quy
                  bơ vani Madagascar giòn tan thơm dịu. Công thức chuẩn gu 95% của An Yên.
                </p>

                <div className="flex flex-wrap items-center gap-5 pt-2">
                  <div className="flex items-baseline gap-2.5">
                    <span className="font-mono-num text-2xl sm:text-3xl font-bold text-[#e6c69f]">
                      {formatVnd(75000)}
                    </span>
                    <span className="font-mono-num text-sm text-[#9c9184] line-through">
                      {formatVnd(83000)}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={onAddCombo}
                    className="px-7 py-3.5 rounded-full bg-[#c78b4e] text-espresso font-bold text-sm hover:bg-[#e6c69f] transition-all flex items-center gap-2 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[19px]">add_shopping_cart</span>
                    <span>Đặt Set Chiều An Yên ngay</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Món quen yêu thích */}
          <div className="space-y-6">
            <div className="flex items-end justify-between gap-4">
              <div>
                <span className="font-editorial italic text-base text-terracotta">
                  Đặt lại 1 chạm
                </span>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-espresso mt-0.5">
                  Món quen yêu thích của bạn
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('account-orders')}
                className="text-xs sm:text-sm font-semibold text-primary hover:underline cursor-pointer"
              >
                Xem lịch sử đơn hàng →
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {favorites.map((item) => (
                <div
                  key={item.id}
                  onClick={() => onSelectProduct(item.id)}
                  className="bg-surface-container-lowest rounded-3xl p-4 border border-outline-variant/45 hover:shadow-zen flex items-center gap-4 cursor-pointer transition-all"
                >
                  <div className="w-24 h-24 rounded-2xl overflow-hidden bg-surface-container shrink-0">
                    <SafeImage
                      src={item.image}
                      alt={item.name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <span className="font-editorial italic text-xs font-semibold text-terracotta">
                      Đặt 4 lần gần đây
                    </span>
                    <h3 className="font-display font-bold text-espresso text-base truncate mt-0.5">
                      {item.name}
                    </h3>
                    <p className="text-xs text-on-surface-variant mt-0.5">
                      {item.isDrinkCustomizable ? 'Size M · 70% Đá · 50% Đường' : 'Phần tiêu chuẩn'}
                    </p>
                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      <span className="font-mono-num font-bold text-primary text-sm">
                        {formatVnd(item.sizes ? item.sizes[1].price : item.basePrice)}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onQuickAdd(item);
                        }}
                        className="px-3.5 py-1.5 rounded-full bg-espresso text-[#faf4ea] text-xs font-semibold hover:bg-primary transition-colors cursor-pointer"
                      >
                        Đặt lại
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Exploratory AI picks */}
          <div className="space-y-6">
            <div>
              <span className="font-editorial italic text-base text-primary">
                Được chọn lọc từ AI Taste Engine™
              </span>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-espresso mt-0.5">
                Thử một chút thay đổi cho chiều thư thái?
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {changeUps.map((p) => (
                <ProductCard
                  key={p.id}
                  product={p}
                  onSelectProduct={onSelectProduct}
                  onQuickAdd={onQuickAdd}
                  showMatchBadge
                  reasonLine={p.aiReason}
                />
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
