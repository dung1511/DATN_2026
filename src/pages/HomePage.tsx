import React, { useMemo, useState, useEffect } from 'react';
import {
  AlgorithmSettings,
  InteractionAction,
  InteractionSource,
  Order,
  Product,
  ProductCategory,
  ScreenRoute,
  TimeContextInfo,
  UserProfile,
} from '../types';
import { formatVnd, HERO_VISUAL_URL, PRODUCTS, STORY_IMAGES } from '../data/dauData';
import { DEFAULT_ALGORITHM_SETTINGS } from '../utils/recommendationEngine';
import { SafeImage } from '../components/SafeImage';

interface GuestDiverseApiItem {
  product: Product;
  groupTag: string;
  tagline: string;
  reasonLine?: string;
}

interface MemberFavoriteApiItem {
  product: Product;
  count: number;
  latestOrderId: string;
  optionsSummary: string;
}

interface MemberTasteApiItem {
  product: Product;
  score: number;
  dynamicTag: string;
  reason: string;
}

interface HomeRecommendPayload {
  bestSellers: Product[];
  newArrivals: Product[];
  guestDiverseFlavors: GuestDiverseApiItem[];
  memberFavorites: MemberFavoriteApiItem[];
  memberTasteRecommendations: MemberTasteApiItem[];
  timeContext?: TimeContextInfo;
  pagination?: {
    total: number;
    limit: number;
    offset: number;
    hasMore: boolean;
  };
}

interface HomePageProps {
  products?: Product[];
  user: UserProfile;
  guestSessionId?: string;
  orders: Order[];
  allOrders?: Order[];
  algorithmSettings?: AlgorithmSettings;
  onNavigate: (route: ScreenRoute) => void;
  onNavigateMenuCategory: (cat: 'all' | ProductCategory) => void;
  onSelectProduct: (productId: string) => void;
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
  onAddPerfectCombo: (drink: Product, pastry: Product, bundlePrice: number) => void;
  onQuickAdd: (product: Product) => void;
  onOpenAuth: () => void;
  onTrackInteraction?: (
    productId: string,
    action: InteractionAction,
    source: InteractionSource,
    isRecommended: boolean
  ) => void;
}

const TEA_BAR_BG_URL =
  'https://lh3.googleusercontent.com/aida-public/AB6AXuBm2NM1V7kX8UhwSPaxbQYG4wiSVbfi3OfNxSG7aZZJbExNpIrN62bhE7KZYuviCMk0fW1WDIHo6grBp2V_NBZ67csZfcX6yHu067wFnvYoQB8OUPlAXP89_yQB3LgUDeoUdrpWcX41jfKSS3dndDlQw2HOPPlDqKWmS1sxMofoT2eFOwbwyyF2tBZOSnbV7sgsN7G54XGfjGZsYlvm4x21y1xvc4UsuxFbXZpM-pE';

export const HomePage: React.FC<HomePageProps> = ({
  products,
  user,
  guestSessionId,
  orders,
  allOrders = [],
  algorithmSettings = DEFAULT_ALGORITHM_SETTINGS,
  onNavigate,
  onNavigateMenuCategory,
  onSelectProduct,
  onAddConfiguredProduct,
  onAddPerfectCombo,
  onQuickAdd,
  onOpenAuth,
  onTrackInteraction,
}) => {
  const activeProducts = useMemo(
    () => (products || PRODUCTS).filter((p) => !p.isOutOfStock),
    [products]
  );
  const [activeSection, setActiveSection] = useState<string>('hero-section');
  const shortName = user.name.split(' ').slice(-2).join(' ');
  const homeModules = algorithmSettings.homeModules;

  const [homeData, setHomeData] = useState<HomeRecommendPayload | null>(null);
  const [loadingRecommend, setLoadingRecommend] = useState<boolean>(true);
  const [loadingMoreTaste, setLoadingMoreTaste] = useState<boolean>(false);

  const prefsJson = useMemo(
    () => (user.tastePreferences ? JSON.stringify(user.tastePreferences) : ''),
    [user.tastePreferences]
  );

  const buildRecommendQuery = (offsetVal = 0, limitVal = 4) => {
    const params = new URLSearchParams();
    if (user.isSignedIn) {
      params.set('userId', user.id);
    } else {
      params.set('sessionId', guestSessionId || 'dau_sess_default');
    }
    if (user.tasteTags.length > 0) {
      params.set('tags', user.tasteTags.join(','));
    }
    if (prefsJson) {
      params.set('prefs', prefsJson);
    }
    params.set('limit', String(limitVal));
    params.set('offset', String(offsetVal));
    return params.toString();
  };

  useEffect(() => {
    let cancelled = false;
    setLoadingRecommend(true);

    fetch(`/api/recommend/home?${buildRecommendQuery(0, 4)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        setHomeData({
          bestSellers: Array.isArray(data.bestSellers) ? data.bestSellers : [],
          newArrivals: Array.isArray(data.newArrivals) ? data.newArrivals : [],
          guestDiverseFlavors: Array.isArray(data.guestDiverseFlavors)
            ? data.guestDiverseFlavors
            : [],
          memberFavorites: Array.isArray(data.memberFavorites) ? data.memberFavorites : [],
          memberTasteRecommendations: Array.isArray(data.memberTasteRecommendations)
            ? data.memberTasteRecommendations
            : [],
          timeContext: data.timeContext,
          pagination: data.pagination,
        });
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoadingRecommend(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    user.isSignedIn,
    user.id,
    guestSessionId,
    user.tasteTags,
    prefsJson,
    orders.length,
    allOrders.length,
    algorithmSettings,
    products,
  ]);

  const handleLoadMoreTaste = () => {
    if (!homeData?.pagination?.hasMore || loadingMoreTaste) return;
    const nextOffset = homeData.memberTasteRecommendations.length;
    setLoadingMoreTaste(true);
    fetch(`/api/recommend/home?${buildRecommendQuery(nextOffset, 4)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data || !Array.isArray(data.memberTasteRecommendations)) return;
        setHomeData((prev) => {
          if (!prev) return prev;
          const existingIds = new Set(
            prev.memberTasteRecommendations.map((item) => item.product.id)
          );
          const fresh = (data.memberTasteRecommendations as MemberTasteApiItem[]).filter(
            (item) => !existingIds.has(item.product.id)
          );
          return {
            ...prev,
            memberTasteRecommendations: [...prev.memberTasteRecommendations, ...fresh],
            pagination: data.pagination,
          };
        });
      })
      .catch(() => undefined)
      .finally(() => setLoadingMoreTaste(false));
  };

  const sectionIndicators = useMemo(
    () =>
      user.isSignedIn
        ? [
            { id: 'hero-section', label: 'Chào bạn' },
            ...(homeModules.memberFavorites
              ? [{ id: 'member-favorites-section', label: 'Món quen' }]
              : []),
            ...(homeModules.tasteMatch
              ? [{ id: 'member-taste-section', label: 'Khẩu vị' }]
              : []),
            ...(homeModules.perfectCombo
              ? [{ id: 'member-combo-section', label: 'Combo' }]
              : []),
          ]
        : [
            { id: 'hero-section', label: 'Mở đầu' },
            ...(homeModules.bestSeller
              ? [{ id: 'guest-bestseller-section', label: 'Bán chạy' }]
              : []),
            ...(homeModules.newArrivals
              ? [{ id: 'guest-new-section', label: 'Món mới' }]
              : []),
            ...(homeModules.tasteMatch
              ? [{ id: 'guest-explore-section', label: 'Khám phá' }]
              : []),
          ],
    [user.isSignedIn, homeModules]
  );

  useEffect(() => {
    const onScroll = () => {
      const scrollY = window.scrollY + window.innerHeight * 0.35;
      for (let i = sectionIndicators.length - 1; i >= 0; i--) {
        const el = document.getElementById(sectionIndicators[i].id);
        if (el && el.offsetTop <= scrollY) {
          setActiveSection(sectionIndicators[i].id);
          break;
        }
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [sectionIndicators]);

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  // === GUEST & MEMBER DATA FROM BACKEND API ===
  const guestBestSellers = useMemo(() => {
    if (homeData?.bestSellers && homeData.bestSellers.length > 0) {
      return homeData.bestSellers.slice(0, 4);
    }
    return activeProducts.filter((p) => p.isBestSeller).slice(0, 4);
  }, [homeData, activeProducts]);

  const guestNewArrivals = useMemo(() => {
    if (homeData?.newArrivals && homeData.newArrivals.length > 0) {
      return homeData.newArrivals.slice(0, 4);
    }
    return activeProducts.filter((p) => p.isNewArrival).slice(0, 4);
  }, [homeData, activeProducts]);

  const guestDiverseFlavors = useMemo(
    () => homeData?.guestDiverseFlavors || [],
    [homeData]
  );

  const memberFavoriteItems = useMemo(
    () => homeData?.memberFavorites || [],
    [homeData]
  );

  const memberTasteRecommendations = useMemo(
    () => homeData?.memberTasteRecommendations || [],
    [homeData]
  );

  const memberPerfectCombo = useMemo(() => {
    const topDrink =
      memberFavoriteItems.find((e) => e.product.category === 'drinks')?.product ||
      activeProducts.find((p) => p.id === 'tra-dao-cam-sa') ||
      activeProducts[0] ||
      PRODUCTS[0];
    const pairedPastryId =
      topDrink.pairings?.find((id) => {
        const found = activeProducts.find((p) => p.id === id);
        return found?.category === 'pastries';
      }) || 'banh-quy-bo-vani';
    const pastry =
      activeProducts.find((p) => p.id === pairedPastryId) ||
      activeProducts.find((p) => p.id === 'banh-quy-bo-vani') ||
      PRODUCTS.find((p) => p.id === 'banh-quy-bo-vani')!;

    const originalTotal = topDrink.basePrice + pastry.basePrice;
    const bundlePrice = Math.round((originalTotal * 0.9) / 1000) * 1000;

    return {
      drink: topDrink,
      pastry,
      originalTotal,
      bundlePrice,
      savedAmount: originalTotal - bundlePrice,
    };
  }, [activeProducts, memberFavoriteItems]);

  return (
    <div className="flex flex-col w-full relative">
      {/* Right-Edge Section Indicator Dots (Desktop) */}
      <aside
        aria-label="Điều hướng phần trang chủ"
        className="hidden xl:flex fixed right-6 top-1/2 -translate-y-1/2 z-30 flex-col items-end gap-3"
      >
        {sectionIndicators.map((sec) => {
          const isCurrent = activeSection === sec.id;
          const onDarkBg =
            activeSection === 'hero-section' || activeSection === 'guest-new-section';
          return (
            <button
              key={sec.id}
              type="button"
              onClick={() => scrollToSection(sec.id)}
              className="group flex items-center gap-2.5 cursor-pointer py-0.5"
              title={sec.label}
            >
              <span
                className={`text-[10px] tracking-widest uppercase transition-all duration-300 ${
                  isCurrent
                    ? 'opacity-100 translate-x-0'
                    : 'opacity-0 translate-x-2 group-hover:opacity-80 group-hover:translate-x-0'
                } ${onDarkBg ? 'text-[#e6c69f]' : 'text-espresso'}`}
              >
                {sec.label}
              </span>
              <span
                className={`block rounded-full transition-all duration-300 ${
                  isCurrent
                    ? onDarkBg
                      ? 'w-2.5 h-2.5 bg-[#d69b5c] ring-4 ring-[#d69b5c]/25'
                      : 'w-2.5 h-2.5 bg-pastel-sage ring-4 ring-pastel-sage/25'
                    : onDarkBg
                    ? 'w-1.5 h-1.5 bg-white/35 group-hover:bg-white/70'
                    : 'w-1.5 h-1.5 bg-espresso/25 group-hover:bg-espresso/60'
                }`}
              />
            </button>
          );
        })}
      </aside>

      {/* ===================================================================
       * BAND 1: SHARED HERO SECTION (Adapts Copy for Guest vs Member)
       * =================================================================== */}
      <section
        id="hero-section"
        className="relative min-h-[90vh] lg:min-h-[95vh] w-full bg-espresso text-[#f7f1e5] overflow-hidden flex flex-col justify-between pt-28 pb-10 lg:pt-32 lg:pb-12"
      >
        <div className="absolute inset-0 pointer-events-none">
          <SafeImage
            src={TEA_BAR_BG_URL}
            alt="Không gian thưởng trà thủ công DAU"
            className="w-full h-full object-cover opacity-28 scale-105"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 68% 54%, rgba(199, 139, 78, 0.24) 0%, rgba(25, 19, 16, 0.72) 45%, rgba(20, 14, 11, 0.96) 85%)',
            }}
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#140e0b]/95 via-[#191310]/70 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#140e0b] via-transparent to-[#140e0b]/60" />
        </div>

        <div className="relative z-10 max-w-[1320px] w-full mx-auto px-4 sm:px-6 lg:px-12 my-auto grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-6 items-center">
          <div className="lg:col-span-5 flex flex-col items-start space-y-5 lg:pr-4">
            {loadingRecommend && !homeData?.timeContext ? (
              <div
                aria-hidden="true"
                className="h-8 w-72 max-w-full rounded-full bg-white/10 animate-pulse"
              />
            ) : homeData?.timeContext ? (
              <div className="inline-flex flex-wrap items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#241b16]/85 border border-[#d69b5c]/35 text-xs text-[#f3e7d5]">
                <span className="material-symbols-outlined text-[15px] text-[#d69b5c]">
                  {homeData.timeContext.period === 'morning'
                    ? 'wb_twilight'
                    : homeData.timeContext.period === 'afternoon'
                    ? 'wb_sunny'
                    : homeData.timeContext.period === 'evening'
                    ? 'partly_cloudy_day'
                    : 'nights_stay'}
                </span>
                <span className="font-semibold text-[#e6c69f]">
                  {homeData.timeContext.greeting}
                </span>
                <span className="text-white/30" aria-hidden="true">
                  ·
                </span>
                <span className="text-[#cfc4b6]">{homeData.timeContext.subtitle}</span>
              </div>
            ) : null}

            <span className="text-[11px] uppercase tracking-[0.26em] text-[#d69b5c] font-semibold">
              {user.isSignedIn
                ? `${user.tier} · ${user.points} điểm DAU`
                : 'Trà Ủ Lạnh Thủ Công · Thảo Mộc Nguyên Bản'}
            </span>

            {user.isSignedIn ? (
              <h1 className="font-display text-3xl sm:text-5xl xl:text-[3.35rem] font-bold tracking-tight leading-[1.12] text-[#faf4ea]">
                Chào {shortName}! Hôm nay bạn muốn dùng lại món quen hay thử hương vị mới?
              </h1>
            ) : (
              <h1 className="font-display text-4xl sm:text-5xl xl:text-[3.6rem] font-bold tracking-tight leading-[1.08] text-[#faf4ea]">
                Hương vị tự nhiên,
                <br />
                trải nghiệm an yên.
              </h1>
            )}

            <p className="font-prose text-sm sm:text-base text-[#cfc4b6] leading-relaxed max-w-md">
              {user.isSignedIn
                ? 'DAU đã ghi nhớ công thức ít ngọt yêu thích và chuẩn bị sẵn những hương vị mới hợp gu dành riêng cho bạn.'
                : 'Chiết xuất chậm suốt 16 giờ từ búp trà vùng cao Việt Nam cùng trái cây vườn chín mọng — thanh lành, ít đường và trọn vẹn chiều sâu vị giác.'}
            </p>

            <div className="flex flex-wrap items-center gap-3.5 pt-2">
              {user.isSignedIn ? (
                <>
                  <button
                    type="button"
                    onClick={() => scrollToSection('member-favorites-section')}
                    className="px-7 py-3.5 rounded-2xl bg-pastel-sage hover:bg-pastel-sage-hover text-[#132216] text-xs sm:text-sm font-bold tracking-wide transition-all shadow-lg flex items-center gap-2 cursor-pointer"
                  >
                    <span>Gọi lại món quen</span>
                    <span className="material-symbols-outlined text-[18px]">east</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('for-you')}
                    className="px-5 py-3.5 rounded-2xl border border-white/25 text-[#efe6d8] text-xs sm:text-sm font-medium hover:border-[#d69b5c]/60 hover:text-[#e6c69f] transition-colors cursor-pointer"
                  >
                    Gợi ý theo ngữ cảnh
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => scrollToSection('guest-bestseller-section')}
                    className="px-7 py-3.5 rounded-2xl bg-pastel-sage hover:bg-pastel-sage-hover text-[#132216] text-xs sm:text-sm font-bold tracking-wide transition-all shadow-lg flex items-center gap-2 cursor-pointer"
                  >
                    <span>Khám phá Best-seller</span>
                    <span className="material-symbols-outlined text-[18px]">east</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenAuth}
                    className="px-5 py-3.5 rounded-2xl border border-white/25 text-[#efe6d8] text-xs sm:text-sm font-semibold hover:border-pastel-sage hover:text-pastel-sage transition-colors cursor-pointer"
                  >
                    Đăng nhập / Đăng ký
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="lg:col-span-7 relative flex flex-col items-center lg:items-end justify-center min-h-[360px] sm:min-h-[440px]">
            <div className="w-full text-center lg:text-right select-none pointer-events-none z-0">
              <span className="font-display font-bold uppercase tracking-tight text-[#f7f1e5]/90 block text-[3.4rem] sm:text-[5rem] lg:text-[6.2rem] xl:text-[7rem] leading-[0.88]">
                Artisan
              </span>
              <span className="font-display font-bold uppercase tracking-tight text-[#e6c69f]/85 block text-[3.6rem] sm:text-[5.2rem] lg:text-[6.6rem] xl:text-[7.5rem] leading-[0.9]">
                Trà DAU
              </span>
            </div>

            <div
              onClick={() => onSelectProduct('tra-dao-cam-sa')}
              className="relative -mt-10 sm:-mt-14 lg:-mt-16 w-64 sm:w-80 lg:w-[22.5rem] aspect-square flex items-center justify-center cursor-pointer group z-10 animate-float-gentle"
              title="Nhấn để xem Trà đào cam sả"
            >
              <div className="absolute inset-4 rounded-full bg-[#c78b4e]/25 blur-3xl group-hover:bg-[#d69b5c]/35 transition-all duration-500" />
              <div className="relative w-full h-full rounded-full overflow-hidden ring-1 ring-[#e6c69f]/25 shadow-[0_32px_70px_rgba(0,0,0,0.65)]">
                <SafeImage
                  src={HERO_VISUAL_URL}
                  alt="Trà thủ công DAU"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#191310]/65 via-transparent to-transparent" />
              </div>

              <div className="absolute -bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap px-4 py-1.5 rounded-full bg-[#1f1713]/90 backdrop-blur-md border border-[#e6c69f]/30 text-[11px] text-[#f7f1e5] flex items-center gap-2 shadow-lg">
                <span className="font-editorial italic text-sm text-[#e6c69f]">
                  Signature Cold Brew
                </span>
                <span className="text-white/30">·</span>
                <span className="font-mono-num text-[#d69b5c]">50.000đ</span>
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-10 max-w-[1320px] w-full mx-auto px-4 sm:px-6 lg:px-12 pt-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-24 sm:w-36 h-[1px] bg-white/20 relative overflow-hidden">
              <div className="absolute left-0 top-0 bottom-0 w-1/2 bg-[#d69b5c]" />
            </div>
            <span className="text-[11px] uppercase tracking-[0.22em] text-[#b5a99a] hidden sm:inline">
              {user.isSignedIn ? 'Không gian Thành viên DAU' : 'Khám phá DAU Tea'}
            </span>
          </div>

          <button
            type="button"
            onClick={() =>
              scrollToSection(
                user.isSignedIn ? 'member-favorites-section' : 'guest-bestseller-section'
              )
            }
            className="text-[11px] uppercase tracking-[0.24em] text-[#cfc4b6] hover:text-[#e6c69f] transition-colors flex items-center gap-2 cursor-pointer"
          >
            <span>Cuộn xuống</span>
            <span className="material-symbols-outlined text-[16px]">south</span>
          </button>
        </div>
      </section>

      {!user.isSignedIn ? (
        /* =================================================================
         * GUEST HOMEPAGE EXPERIENCE (3 Discovery Blocks + Sign-up Banner)
         * ================================================================= */
        <>
          {/* KHỐI 1 (GUEST): BEST-SELLER ĐƯỢC YÊU THÍCH NHẤT (4 sản phẩm) */}
          {homeModules.bestSeller && (
          <section
            id="guest-bestseller-section"
            className="w-full bg-zen-beige text-on-surface py-16 sm:py-20 scroll-mt-20"
          >
            <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-12 space-y-10">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-outline-variant/50 pb-6">
                <div className="space-y-2 max-w-2xl">
                  <span className="font-editorial italic text-lg text-amber block">
                    Được cộng đồng chọn nhiều nhất
                  </span>
                  <h2 className="font-display text-3xl sm:text-4xl font-bold text-espresso leading-tight">
                    Best-seller được yêu thích nhất
                  </h2>
                  <p className="text-sm text-on-surface-variant leading-relaxed">
                    4 thức uống đạt lượt đặt cao nhất tuần qua — cân bằng hoàn hảo giữa cốt trà
                    nguyên bản và độ ngọt thanh tự nhiên.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateMenuCategory('drinks')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:text-espresso cursor-pointer self-start md:self-auto"
                >
                  <span>Xem toàn bộ thực đơn</span>
                  <span className="material-symbols-outlined text-[16px]">east</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                {guestBestSellers.map((product) => (
                  <article
                    key={product.id}
                    onClick={() => onSelectProduct(product.id)}
                    className="group bg-surface-container-lowest rounded-3xl p-4 border border-outline-variant/45 hover:shadow-zen hover:-translate-y-0.5 transition-all flex flex-col justify-between cursor-pointer"
                  >
                    <div>
                      <div className="relative aspect-square rounded-2xl overflow-hidden bg-surface-container-low mb-4">
                        <SafeImage
                          src={product.image}
                          alt={product.name}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        />
                        <span className="absolute top-3 left-3 px-3 py-1 rounded-full bg-gradient-to-r from-[#D6453A] to-[#E59335] text-white text-[11px] font-bold shadow-sm">
                          🔥 Bán chạy nhất
                        </span>
                        {product.soldCountLabel && (
                          <span className="absolute bottom-3 left-3 px-2.5 py-1 rounded-full bg-espresso/85 text-[#f7eee2] text-[11px] font-medium">
                            {product.soldCountLabel}
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-secondary font-medium mb-1">
                        {product.subCategory || product.categoryLabel} · {product.rating.toFixed(1)}★
                      </p>
                      <h3 className="font-display text-lg font-bold text-espresso group-hover:text-primary transition-colors line-clamp-2">
                        {product.name}
                      </h3>
                      <p className="text-xs text-on-surface-variant line-clamp-2 mt-1.5 leading-relaxed">
                        {product.shortDesc}
                      </p>
                    </div>

                    <div className="pt-4 mt-4 border-t border-outline-variant/35 flex items-center justify-between gap-2">
                      <span className="font-mono-num text-base font-bold text-espresso">
                        {formatVnd(product.basePrice)}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onQuickAdd(product);
                        }}
                        className="px-3.5 py-2 rounded-full bg-pastel-sage hover:bg-pastel-sage-hover text-[#132216] text-xs font-bold transition-colors flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <span className="material-symbols-outlined text-[15px]">add_shopping_cart</span>
                        <span>Thêm vào giỏ</span>
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </section>
          )}

          {/* KHỐI 2 (GUEST): MÓN MỚI LÊN KỆ (4 sản phẩm mới ra mắt) */}
          {homeModules.newArrivals && (
          <section
            id="guest-new-section"
            className="relative w-full bg-forest-deep text-[#f4efe4] py-16 sm:py-20 overflow-hidden scroll-mt-20"
          >
            <div className="absolute inset-0 pointer-events-none">
              <SafeImage
                src={STORY_IMAGES.lotus}
                alt="Hương sen và trà mới"
                className="w-full h-full object-cover opacity-12"
              />
              <div className="absolute inset-0 bg-gradient-to-b from-forest-deep/95 via-forest-deep/85 to-forest-deep/95" />
            </div>

            <div className="relative z-10 max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-12 space-y-10">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div className="space-y-2 max-w-2xl">
                  <span className="font-script text-2xl sm:text-3xl text-[#e6c69f] block">
                    Ra mắt trong tuần
                  </span>
                  <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#faf5ea] leading-tight">
                    Món mới lên kệ
                  </h2>
                  <p className="text-sm text-[#cad4c7] leading-relaxed">
                    Những mẻ trà trái cây mùa vụ mới thu hoạch, ủ lạnh chậm giữ trọn vị thanh mát tự nhiên.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('menu')}
                  className="px-5 py-2.5 rounded-full border border-[#e6c69f]/45 text-[#e6c69f] text-xs font-semibold hover:bg-[#e6c69f] hover:text-espresso transition-colors cursor-pointer self-start md:self-auto"
                >
                  Khám phá tất cả →
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                {guestNewArrivals.map((product) => (
                  <article
                    key={product.id}
                    onClick={() => onSelectProduct(product.id)}
                    className="group bg-white/[0.06] rounded-3xl p-4 border border-white/12 hover:border-[#d69b5c]/60 transition-all flex flex-col justify-between cursor-pointer"
                  >
                    <div>
                      <div className="relative aspect-square rounded-2xl overflow-hidden bg-black/25 mb-4">
                        <SafeImage
                          src={product.image}
                          alt={product.name}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        />
                        <span className="absolute top-3 left-3 px-3 py-1 rounded-full bg-[#2E6F40] text-white text-[11px] font-bold shadow-sm">
                          ✨ Món mới
                        </span>
                      </div>
                      <h3 className="font-display text-lg font-bold text-[#faf5ea] group-hover:text-[#e6c69f] transition-colors line-clamp-2">
                        {product.name}
                      </h3>
                      <p className="text-xs text-[#c2ccc0] line-clamp-2 mt-1.5 leading-relaxed">
                        {product.shortDesc}
                      </p>
                    </div>

                    <div className="pt-4 mt-4 border-t border-white/10 flex items-center justify-between gap-2">
                      <span className="font-mono-num text-base font-bold text-[#e6c69f]">
                        {formatVnd(product.basePrice)}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onQuickAdd(product);
                        }}
                        className="px-3.5 py-2 rounded-full bg-pastel-sage hover:bg-pastel-sage-hover text-[#132216] text-xs font-bold transition-colors flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        aria-label={`Thêm ${product.name} vào giỏ`}
                      >
                        <span className="material-symbols-outlined text-[15px]">add_shopping_cart</span>
                        <span>Thêm vào giỏ</span>
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </section>
          )}

          {/* KHỐI 3 (GUEST): KHÁM PHÁ ĐA DẠNG HƯƠNG VỊ + CTA ĐĂNG NHẬP */}
          {homeModules.tasteMatch && (
          <section
            id="guest-explore-section"
            className="w-full bg-surface-container-low text-on-surface py-16 sm:py-20 scroll-mt-20"
          >
            <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-12 space-y-12">
              <div className="space-y-2 max-w-2xl">
                <span className="font-editorial italic text-lg text-terracotta block">
                  Thử để tìm khẩu vị của riêng bạn
                </span>
                <h2 className="font-display text-3xl sm:text-4xl font-bold text-espresso leading-tight">
                  Khám phá đa dạng hương vị
                </h2>
                <p className="text-sm text-on-surface-variant leading-relaxed">
                  Mỗi nhóm hương vị một đại diện tiêu biểu — từ trà trái cây sảng khoái, trà sữa
                  béo dịu đến thảo mộc ấm áp và bánh thủ công.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                {loadingRecommend && guestDiverseFlavors.length === 0
                  ? Array.from({ length: 4 }).map((_, idx) => (
                      <div
                        key={idx}
                        className="bg-surface-container-lowest rounded-3xl p-4 border border-outline-variant/45 space-y-3 animate-pulse"
                      >
                        <div className="aspect-[4/3] rounded-2xl bg-surface-container-low" />
                        <div className="h-3 w-20 rounded bg-surface-container-low" />
                        <div className="h-5 w-3/4 rounded bg-surface-container-low" />
                        <div className="h-3 w-full rounded bg-surface-container-low" />
                      </div>
                    ))
                  : guestDiverseFlavors.map(({ product, groupTag, tagline, reasonLine }) => (
                      <article
                        key={product.id}
                        onClick={() => {
                          onTrackInteraction?.(product.id, 'click', 'home_recommend', true);
                          onSelectProduct(product.id);
                        }}
                        className="group bg-surface-container-lowest rounded-3xl p-4 border border-outline-variant/45 hover:shadow-zen transition-all flex flex-col justify-between cursor-pointer"
                      >
                        <div>
                          <div className="relative aspect-[4/3] rounded-2xl overflow-hidden bg-surface-container-low mb-4">
                            <SafeImage
                              src={product.image}
                              alt={product.name}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                            />
                          </div>
                          <span className="text-xs font-bold text-primary uppercase tracking-wider">
                            {groupTag}
                          </span>
                          <h3 className="font-display text-lg font-bold text-espresso mt-1 group-hover:text-primary transition-colors">
                            {product.name}
                          </h3>
                          <p className="text-xs text-on-surface-variant mt-1.5 leading-relaxed line-clamp-2">
                            {tagline}
                          </p>
                          {reasonLine && (
                            <p className="mt-2.5 pt-2 border-t border-outline-variant/35 text-[11px] font-medium text-primary leading-snug line-clamp-2">
                              {reasonLine}
                            </p>
                          )}
                        </div>

                        <div className="pt-4 mt-4 border-t border-outline-variant/35 flex items-center justify-between">
                          <span className="font-mono-num text-base font-bold text-espresso">
                            {formatVnd(product.basePrice)}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onTrackInteraction?.(product.id, 'click', 'home_recommend', true);
                              onQuickAdd(product);
                            }}
                            className="px-3.5 py-1.5 rounded-full border border-pastel-sage text-primary hover:bg-pastel-sage hover:text-[#132216] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                          >
                            Thêm vào giỏ
                          </button>
                        </div>
                      </article>
                    ))}
              </div>

              {/* CTA Kêu gọi Đăng nhập / Đăng ký */}
              <div className="rounded-3xl bg-zen-beige border border-pastel-sage/45 p-7 sm:p-10 shadow-zen flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="flex items-start sm:items-center gap-4">
                  <div className="w-12 h-12 rounded-2xl bg-pastel-sage/20 text-primary flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-[26px]">loyalty</span>
                  </div>
                  <div className="space-y-1">
                    <h3 className="font-display text-xl sm:text-2xl font-bold text-espresso">
                      Đăng nhập để nhận gợi ý dành riêng cho bạn và tích lũy điểm thưởng!
                    </h3>
                    <p className="text-xs sm:text-sm text-on-surface-variant">
                      Lưu công thức độ ngọt cá nhân, đặt lại món quen 1 chạm và nhận ưu đãi thành viên DAU Club.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="px-7 py-3.5 rounded-2xl bg-pastel-sage hover:bg-pastel-sage-hover text-[#132216] text-sm font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer flex items-center justify-center gap-2"
                >
                  <span className="material-symbols-outlined text-[19px]">person_add</span>
                  <span>Đăng nhập / Đăng ký</span>
                </button>
              </div>
            </div>
          </section>
          )}
        </>
      ) : (
        /* =================================================================
         * MEMBER HOMEPAGE EXPERIENCE (Favorites + Taste Recs + Perfect Combo)
         * ================================================================= */
        <>
          {/* COLD-START CTA BANNER FOR NEW MEMBERS (No taste tags or no orders yet) */}
          {(user.tasteTags.length === 0 || orders.length === 0) && (
            <section className="w-full bg-[#EFE7D8] border-b border-outline-variant/45 py-8 sm:py-10">
              <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-12">
                <div className="rounded-3xl bg-espresso text-[#faf4ea] p-6 sm:p-8 shadow-zen flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                  <div className="flex items-start sm:items-center gap-4">
                    <div className="w-12 h-12 rounded-2xl bg-[#d69b5c]/20 text-[#e6c69f] flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[26px]">swipe</span>
                    </div>
                    <div className="space-y-1">
                      <span className="text-[11px] uppercase tracking-[0.22em] text-[#d69b5c] font-semibold block">
                        Cá nhân hóa trong 15 giây
                      </span>
                      <h2 className="font-display text-xl sm:text-2xl font-bold text-[#faf4ea]">
                        Khám phá gu của bạn ngay - Vuốt để tìm món hợp vị!
                      </h2>
                      <p className="text-xs sm:text-sm text-[#cfc4b6]">
                        Vuốt chọn các hương vị bạn yêu thích để DAU gợi ý thực đơn chuẩn khẩu vị riêng của bạn.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('swipe')}
                    className="px-6 py-3.5 rounded-2xl bg-pastel-sage hover:bg-pastel-sage-hover text-[#132216] text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer flex items-center justify-center gap-2"
                  >
                    <span>Vuốt khám phá gu ngay</span>
                    <span className="material-symbols-outlined text-[18px]">east</span>
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* KHỐI 1 (MEMBER): MÓN QUEN YÊU THÍCH CỦA BẠN (Top 3 tần suất mua lại) */}
          {homeModules.memberFavorites && (
          <section
            id="member-favorites-section"
            className="w-full bg-zen-beige text-on-surface py-16 sm:py-20 scroll-mt-20"
          >
            <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-12 space-y-10">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-outline-variant/50 pb-6">
                <div className="space-y-2 max-w-2xl">
                  <span className="font-editorial italic text-lg text-amber block">
                    Dựa trên tần suất đặt hàng của {shortName}
                  </span>
                  <h2 className="font-display text-3xl sm:text-4xl font-bold text-espresso leading-tight">
                    Món quen yêu thích của bạn
                  </h2>
                  <p className="text-sm text-on-surface-variant leading-relaxed">
                    Top 3 món bạn đặt nhiều nhất — giữ nguyên công thức đường và đá để gọi lại chỉ trong 1 chạm.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onNavigate('account-orders')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:text-espresso cursor-pointer self-start md:self-auto"
                >
                  <span>Xem lịch sử mua hàng ({orders.length} đơn)</span>
                  <span className="material-symbols-outlined text-[16px]">east</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-7">
                {memberFavoriteItems.map(({ product, count, latestOrderId, optionsSummary }) => {
                  const defaultSize = product.sizes ? product.sizes[1] || product.sizes[0] : undefined;
                  const unitPrice = defaultSize ? defaultSize.price : product.basePrice;
                  return (
                    <article
                      key={product.id}
                      onClick={() => onSelectProduct(product.id)}
                      className="group bg-surface-container-lowest rounded-3xl p-5 border border-outline-variant/45 hover:shadow-zen transition-all flex flex-col justify-between cursor-pointer"
                    >
                      <div>
                        <div className="relative aspect-[4/3] rounded-2xl overflow-hidden bg-surface-container-low mb-4">
                          <SafeImage
                            src={product.image}
                            alt={product.name}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                          />
                          <span className="absolute bottom-3 left-3 px-3 py-1 rounded-full bg-espresso/85 text-[#f7eee2] text-[11px] font-medium">
                            {count > 0
                              ? `Đã mua ${count} lần · ${latestOrderId}`
                              : 'Gợi ý món quen DAU'}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-terracotta">
                            {product.subCategory || product.categoryLabel}
                          </span>
                          <span className="font-mono-num text-base font-bold text-espresso">
                            {formatVnd(unitPrice)}
                          </span>
                        </div>

                        <h3 className="font-display text-xl font-bold text-espresso mt-1 group-hover:text-primary transition-colors">
                          {product.name}
                        </h3>
                        <p className="text-xs font-medium text-primary mt-1.5">
                          {optionsSummary}
                        </p>
                      </div>

                      <div className="pt-4 mt-5 border-t border-outline-variant/35 flex items-center justify-between gap-3">
                        <span className="text-[11px] text-on-surface-variant">Đúng gu đã lưu</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onAddConfiguredProduct(product, {
                              size: defaultSize?.label,
                              ice: product.isDrinkCustomizable ? '30% đá' : undefined,
                              sugar: product.isDrinkCustomizable ? '50% đường' : undefined,
                              unitPrice,
                              quantity: 1,
                            });
                          }}
                          className="px-5 py-2.5 rounded-full bg-pastel-sage hover:bg-pastel-sage-hover text-[#132216] text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[16px]">bolt</span>
                          <span>Gọi lại ngay</span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          </section>
          )}

          {/* KHỐI 2 (MEMBER): KHUYẾN NGHỊ DỰA TRÊN KHẨU VỊ (Món cùng gu chưa từng mua) */}
          {homeModules.tasteMatch && (
          <section
            id="member-taste-section"
            className="w-full bg-surface-container text-on-surface py-16 sm:py-20 scroll-mt-20"
          >
            <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-12 space-y-10">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div className="space-y-2 max-w-2xl">
                  <span className="font-editorial italic text-lg text-primary block">
                    Hương vị mới chưa từng thử · Độ hợp gu {user.tasteMatchPercent}%
                  </span>
                  <h2 className="font-display text-3xl sm:text-4xl font-bold text-espresso leading-tight">
                    Khuyến nghị dựa trên khẩu vị
                  </h2>
                  <p className="text-sm text-on-surface-variant leading-relaxed">
                    Chọn lọc theo thuật toán lai ghép ({algorithmSettings.contentWeight}% Content-based · {algorithmSettings.collabWeight}% Collaborative · {algorithmSettings.bestsellerWeight}% Bestseller).
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onNavigate('for-you')}
                  className="px-5 py-2.5 rounded-full bg-espresso text-[#faf4ea] text-xs font-semibold hover:bg-primary transition-colors cursor-pointer self-start md:self-auto"
                >
                  Tùy chỉnh hồ sơ vị giác →
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                {loadingRecommend && memberTasteRecommendations.length === 0
                  ? Array.from({ length: 4 }).map((_, idx) => (
                      <div
                        key={idx}
                        className="bg-surface-container-lowest rounded-3xl p-4 border border-outline-variant/45 space-y-3 animate-pulse"
                      >
                        <div className="aspect-square rounded-2xl bg-surface-container-low" />
                        <div className="h-3 w-24 rounded bg-surface-container-low" />
                        <div className="h-5 w-3/4 rounded bg-surface-container-low" />
                        <div className="h-3 w-full rounded bg-surface-container-low" />
                      </div>
                    ))
                  : memberTasteRecommendations.map(({ product, score, dynamicTag, reason }) => (
                      <article
                        key={product.id}
                        onClick={() => {
                          onTrackInteraction?.(product.id, 'click', 'home_recommend', true);
                          onSelectProduct(product.id);
                        }}
                        className="group bg-surface-container-lowest rounded-3xl p-4 border border-outline-variant/45 hover:shadow-zen transition-all flex flex-col justify-between cursor-pointer"
                      >
                        <div>
                          <div className="relative aspect-square rounded-2xl overflow-hidden bg-surface-container-low mb-4">
                            <SafeImage
                              src={product.image}
                              alt={product.name}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                            />
                            <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-[#2C4C35]/90 text-white text-[11px] font-semibold font-mono-num">
                              {dynamicTag} · {score}%
                            </span>
                          </div>

                          <p className="text-xs font-semibold text-terracotta mb-1">
                            {reason}
                          </p>
                          <h3 className="font-display text-lg font-bold text-espresso group-hover:text-primary transition-colors line-clamp-2">
                            {product.name}
                          </h3>
                          <p className="text-xs text-on-surface-variant line-clamp-2 mt-1.5 leading-relaxed">
                            {product.shortDesc}
                          </p>
                        </div>

                        <div className="pt-4 mt-4 border-t border-outline-variant/35 flex items-center justify-between gap-2">
                          <span className="font-mono-num text-base font-bold text-espresso">
                            {formatVnd(product.basePrice)}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onTrackInteraction?.(product.id, 'click', 'home_recommend', true);
                              onQuickAdd(product);
                            }}
                            className="px-3.5 py-2 rounded-full bg-pastel-sage hover:bg-pastel-sage-hover text-[#132216] text-xs font-bold transition-colors flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <span className="material-symbols-outlined text-[15px]">add_shopping_cart</span>
                            <span>Thêm vào giỏ</span>
                          </button>
                        </div>
                      </article>
                    ))}
              </div>

              {homeData?.pagination?.hasMore && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    onClick={handleLoadMoreTaste}
                    disabled={loadingMoreTaste}
                    className="px-6 py-2.5 rounded-full border border-espresso/25 bg-white hover:border-pastel-sage text-espresso text-xs font-bold transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {loadingMoreTaste
                      ? 'Đang tải thêm gợi ý...'
                      : `Xem thêm món hợp gu (${homeData.memberTasteRecommendations.length}/${homeData.pagination.total})`}
                  </button>
                </div>
              )}
            </div>
          </section>
          )}

          {/* KHỐI 3 (MEMBER): COMBO HOÀN HẢO (1 Đồ uống + 1 Bánh theo thói quen) */}
          {homeModules.perfectCombo && (
          <section
            id="member-combo-section"
            className="w-full bg-surface-container-low text-on-surface py-16 sm:py-20 scroll-mt-20"
          >
            <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-12">
              <div className="bg-espresso text-[#f7f1e5] rounded-3xl p-7 sm:p-11 shadow-zen-lg grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                <div className="lg:col-span-5 grid grid-cols-2 gap-4">
                  <div
                    onClick={() => onSelectProduct(memberPerfectCombo.drink.id)}
                    className="rounded-2xl overflow-hidden aspect-square bg-black/25 cursor-pointer group"
                  >
                    <SafeImage
                      src={memberPerfectCombo.drink.image}
                      alt={memberPerfectCombo.drink.name}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                  </div>
                  <div
                    onClick={() => onSelectProduct(memberPerfectCombo.pastry.id)}
                    className="rounded-2xl overflow-hidden aspect-square bg-black/25 cursor-pointer group"
                  >
                    <SafeImage
                      src={memberPerfectCombo.pastry.image}
                      alt={memberPerfectCombo.pastry.name}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                  </div>
                </div>

                <div className="lg:col-span-7 space-y-4">
                  <span className="font-script text-2xl sm:text-3xl text-[#e6c69f] block">
                    Ghép đôi chuẩn gu · Tiết kiệm {formatVnd(memberPerfectCombo.savedAmount)}
                  </span>
                  <h2 className="font-display text-2xl sm:text-4xl font-bold text-[#faf5ea] leading-snug">
                    Combo hoàn hảo: {memberPerfectCombo.drink.name} &amp; {memberPerfectCombo.pastry.name}
                  </h2>
                  <p className="text-sm text-[#cfc4b6] leading-relaxed">
                    Dựa trên thói quen thưởng thức của {shortName}, kết hợp ly đồ uống quen thuộc
                    cùng chiếc bánh thủ công ít ngọt giúp cân bằng vị giác trọn vẹn.
                  </p>

                  <div className="flex flex-wrap items-center gap-5 pt-2">
                    <div className="flex items-baseline gap-2.5">
                      <span className="font-mono-num text-2xl sm:text-3xl font-bold text-[#e6c69f]">
                        {formatVnd(memberPerfectCombo.bundlePrice)}
                      </span>
                      <span className="font-mono-num text-sm text-[#9c9184] line-through">
                        {formatVnd(memberPerfectCombo.originalTotal)}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        onAddPerfectCombo(
                          memberPerfectCombo.drink,
                          memberPerfectCombo.pastry,
                          memberPerfectCombo.bundlePrice
                        )
                      }
                      className="px-7 py-3.5 rounded-2xl bg-pastel-sage hover:bg-pastel-sage-hover text-[#132216] font-bold text-sm transition-colors flex items-center gap-2 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[19px]">
                        add_shopping_cart
                      </span>
                      <span>Đặt Combo hoàn hảo</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>
          )}
        </>
      )}

      {/* Quiet Editorial Craftsmanship Story Footer Band */}
      <section className="w-full bg-zen-beige py-14 sm:py-16">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-12">
          <div className="relative rounded-3xl overflow-hidden bg-espresso text-[#f7f1e5] min-h-[280px] flex items-center shadow-zen">
            <SafeImage
              src={STORY_IMAGES.plantation}
              alt="Đồi trà cao nguyên Việt Nam"
              className="absolute inset-0 w-full h-full object-cover opacity-30"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-espresso via-espresso/85 to-espresso/50" />

            <div className="relative z-10 p-8 sm:p-12 max-w-2xl space-y-3.5">
              <span className="font-script text-2xl text-[#e6c69f] block">
                Triết lý Sống Chậm DAU
              </span>
              <h3 className="font-display text-2xl sm:text-3xl font-bold text-[#faf4ea] leading-tight">
                Từ đồi trà Suối Giàng đến góc phố an yên
              </h3>
              <p className="text-xs sm:text-sm text-[#d2c7b8] leading-relaxed">
                Nguyên liệu tuyển chọn từ vùng trà sạch Việt Nam, quy trình ủ chậm tự nhiên —
                không hương liệu tổng hợp, giảm tối đa đường tinh luyện.
              </p>
              <div className="flex flex-wrap gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onNavigate('menu')}
                  className="px-5 py-2.5 rounded-full bg-pastel-sage hover:bg-pastel-sage-hover text-[#132216] text-xs font-bold transition-colors cursor-pointer"
                >
                  Xem thực đơn ({activeProducts.length} món)
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('about')}
                  className="px-5 py-2.5 rounded-full border border-white/25 text-[#f7f1e5] text-xs font-semibold hover:border-[#e6c69f] transition-colors cursor-pointer"
                >
                  Về chúng tôi
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
