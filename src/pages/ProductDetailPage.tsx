import React, { useState, useEffect, useRef } from 'react';
import {
  AlgorithmSettings,
  InteractionAction,
  InteractionSource,
  Order,
  Product,
  ProductReview,
  ScreenRoute,
} from '../types';
import { formatVnd, PRODUCTS } from '../data/dauData';
import { DEFAULT_ALGORITHM_SETTINGS, DynamicCardTag } from '../utils/recommendationEngine';
import { SafeImage } from '../components/SafeImage';
import { ProductCard } from '../components/ProductCard';

interface ProductDetailPageProps {
  product: Product;
  products?: Product[];
  allOrders?: Order[];
  algorithmSettings?: AlgorithmSettings;
  wishlistIds: string[];
  reviews: ProductReview[];
  onToggleWishlist: (productId: string) => void;
  onAddToCart: (
    product: Product,
    options: {
      size?: string;
      ice?: string;
      sugar?: string;
      unitPrice: number;
      quantity: number;
    },
    goToCart?: boolean
  ) => void;
  onSelectProduct: (productId: string) => void;
  onQuickAdd: (product: Product) => void;
  onNavigate: (route: ScreenRoute) => void;
  onAddReview: (productId: string, rating: number, comment: string, authorName: string) => void;
  onHelpfulReview: (productId: string, reviewId: string) => void;
  onTrackInteraction?: (
    productId: string,
    action: InteractionAction,
    source: InteractionSource,
    isRecommended: boolean
  ) => void;
  userName: string;
}

export const ProductDetailPage: React.FC<ProductDetailPageProps> = ({
  product,
  products,
  allOrders = [],
  algorithmSettings = DEFAULT_ALGORITHM_SETTINGS,
  wishlistIds,
  reviews,
  onToggleWishlist,
  onAddToCart,
  onSelectProduct,
  onQuickAdd,
  onNavigate,
  onAddReview,
  onHelpfulReview,
  onTrackInteraction,
  userName,
}) => {
  const catalog = products || PRODUCTS;
  const gallery = product.gallery && product.gallery.length > 0 ? product.gallery : [product.image];
  const [activeImage, setActiveImage] = useState(gallery[0]);
  const [zoomOpen, setZoomOpen] = useState(false);

  const [selectedSizeIdx, setSelectedSizeIdx] = useState(product.sizes && product.sizes.length > 1 ? 1 : 0);
  const [selectedIce, setSelectedIce] = useState('70% đá');
  const [selectedSugar, setSelectedSugar] = useState('50% đường');
  const [quantity, setQuantity] = useState(1);

  const [reviewRating, setReviewRating] = useState(5);
  const [reviewText, setReviewText] = useState('');

  const [similarResults, setSimilarResults] = useState<
    {
      product: Product;
      matchPercent: number;
      dynamicTag?: DynamicCardTag;
      reasonLine?: string;
    }[]
  >([]);

  const mainProductRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const newGallery = product.gallery && product.gallery.length > 0 ? product.gallery : [product.image];
    setActiveImage(newGallery[0]);
    setSelectedSizeIdx(product.sizes && product.sizes.length > 1 ? 1 : 0);
    setSelectedIce('70% đá');
    setSelectedSugar('50% đường');
    setQuantity(1);
    setZoomOpen(false);
  }, [product.id]);

  // Chỉ ghi nhận action 'view' khi khách thực sự nhìn thấy món trên màn hình & tab đang active đủ 3 giây
  // Phối hợp đa tab qua localStorage để tránh Tab A + Tab B cùng mở 1 món bị đếm 2 lần view
  useEffect(() => {
    const dedupKey = `dau_view_dedup_${product.id}`;
    const DEDUP_WINDOW_MS = 60_000;
    let accumulatedMs = 0;
    let activeStartMs: number | null = null;
    let timeoutId: number | null = null;
    let hasTracked = false;
    let inViewport = false;
    let tabVisible = typeof document === 'undefined' ? true : document.visibilityState === 'visible';

    const wasRecentlyTrackedAcrossTabs = (): boolean => {
      try {
        const prev = Number(localStorage.getItem(dedupKey) || '0');
        return Number.isFinite(prev) && prev > 0 && Date.now() - prev < DEDUP_WINDOW_MS;
      } catch {
        return false;
      }
    };

    if (wasRecentlyTrackedAcrossTabs()) {
      hasTracked = true;
    }

    const clearPending = () => {
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
        timeoutId = null;
      }
    };

    const syncTimer = () => {
      if (hasTracked) return;
      const shouldRun = inViewport && tabVisible;

      if (shouldRun && activeStartMs === null) {
        activeStartMs = Date.now();
        const remaining = Math.max(0, 3000 - accumulatedMs);
        clearPending();
        timeoutId = window.setTimeout(() => {
          if (!hasTracked && !wasRecentlyTrackedAcrossTabs()) {
            hasTracked = true;
            try {
              localStorage.setItem(dedupKey, String(Date.now()));
            } catch {
              // ignore storage errors
            }
            onTrackInteraction?.(product.id, 'view', 'detail', false);
          } else {
            hasTracked = true;
          }
        }, remaining);
      } else if (!shouldRun && activeStartMs !== null) {
        accumulatedMs += Date.now() - activeStartMs;
        activeStartMs = null;
        clearPending();
      }
    };

    const handleVisibility = () => {
      tabVisible = document.visibilityState === 'visible';
      syncTimer();
    };

    const handleCrossTabStorage = (e: StorageEvent) => {
      if (e.key === dedupKey && e.newValue) {
        hasTracked = true;
        clearPending();
      }
    };

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined' && mainProductRef.current) {
      observer = new IntersectionObserver(
        (entries) => {
          inViewport = entries.some((entry) => entry.isIntersecting && entry.intersectionRatio >= 0.3);
          syncTimer();
        },
        { threshold: [0, 0.3, 0.6] }
      );
      observer.observe(mainProductRef.current);
    } else {
      inViewport = true;
      syncTimer();
    }

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('storage', handleCrossTabStorage);

    return () => {
      clearPending();
      observer?.disconnect();
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('storage', handleCrossTabStorage);
    };
  }, [product.id, onTrackInteraction]);

  // Gọi Backend GET /api/recommend/similar/:productId
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/recommend/similar/${encodeURIComponent(product.id)}?limit=3`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data || !Array.isArray(data.similar)) return;
        const mapped = data.similar
          .filter((item: { product?: Product }) => Boolean(item?.product))
          .map(
            (item: {
              product: Product;
              matchPercent: number;
              dynamicTag?: DynamicCardTag;
              reasonLine?: string;
            }) => ({
              product: item.product,
              matchPercent: Number(item.matchPercent) || 85,
              dynamicTag: item.dynamicTag ?? null,
              reasonLine: item.reasonLine,
            })
          );
        setSimilarResults(mapped);
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [product.id, allOrders.length, algorithmSettings]);

  const isWishlisted = wishlistIds.includes(product.id);
  const activeSizeObj = product.sizes ? product.sizes[selectedSizeIdx] || product.sizes[0] : null;
  const unitPrice = activeSizeObj ? activeSizeObj.price : product.basePrice;

  const pairingProducts = (product.pairings || ['banh-quy-bo-vani', 'banh-flan-cot-dua', 'hat-dieu-rang-cui-que'])
    .map((id) => catalog.find((p) => p.id === id))
    .filter((p): p is Product => Boolean(p))
    .slice(0, 3);

  const handleReviewSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewText.trim()) return;
    onAddReview(product.id, reviewRating, reviewText.trim(), userName || 'Khách yêu trà');
    setReviewText('');
    setReviewRating(5);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-16">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-xs sm:text-sm text-on-surface-variant flex-wrap">
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="hover:text-primary transition-colors cursor-pointer"
        >
          Trang chủ
        </button>
        <span className="material-symbols-outlined text-[16px]">chevron_right</span>
        <button
          type="button"
          onClick={() => onNavigate('menu')}
          className="hover:text-primary transition-colors cursor-pointer"
        >
          {product.categoryLabel}
        </button>
        <span className="material-symbols-outlined text-[16px]">chevron_right</span>
        <span className="font-editorial italic text-base font-semibold text-espresso">
          {product.name}
        </span>
      </nav>

      {/* Main Product Grid */}
      <div ref={mainProductRef} className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        {/* Left: Gallery + Commitments */}
        <div className="lg:col-span-6 space-y-5">
          <div className="relative rounded-[2.25rem] overflow-hidden bg-surface-container-low shadow-zen border border-outline-variant/40 aspect-square group">
            <SafeImage
              src={activeImage}
              alt={product.name}
              className="w-full h-full object-cover"
            />
            {product.badge && (
              <span className="absolute top-5 left-5 px-3.5 py-1.5 rounded-full bg-espresso/90 text-[#e6c69f] text-xs font-semibold shadow-sm">
                {product.badge}
              </span>
            )}
            <button
              type="button"
              onClick={() => setZoomOpen(true)}
              className="absolute bottom-5 right-5 w-11 h-11 rounded-full bg-surface-container-lowest/90 backdrop-blur-md text-espresso hover:text-primary shadow-md flex items-center justify-center transition-transform hover:scale-105 cursor-pointer"
              title="Phóng to hình ảnh"
            >
              <span className="material-symbols-outlined text-[20px]">zoom_in</span>
            </button>
          </div>

          {gallery.length > 1 && (
            <div className="grid grid-cols-4 gap-3">
              {gallery.slice(0, 4).map((imgUrl, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setActiveImage(imgUrl)}
                  className={`rounded-2xl overflow-hidden aspect-square border-2 transition-all cursor-pointer ${
                    activeImage === imgUrl
                      ? 'border-amber shadow-sm scale-[0.98]'
                      : 'border-transparent opacity-75 hover:opacity-100'
                  }`}
                >
                  <SafeImage
                    src={imgUrl}
                    alt={`${product.name} góc ${idx + 1}`}
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}

          {/* 3 Brand Commitments */}
          <div className="grid grid-cols-3 gap-3">
            {[
              { icon: 'eco', text: '100% tự nhiên' },
              { icon: 'local_shipping', text: 'Giao nhanh 30p' },
              { icon: 'recycling', text: 'Ly sinh học xanh' },
            ].map((c) => (
              <div
                key={c.text}
                className="p-3.5 rounded-2xl bg-surface-container-low border border-outline-variant/40 flex flex-col items-center text-center gap-1.5"
              >
                <span className="material-symbols-outlined text-primary text-[20px]">
                  {c.icon}
                </span>
                <span className="text-[11px] font-semibold text-on-surface-variant">{c.text}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Right: Info, Sensory Matrix, Variants, CTAs */}
        <div className="lg:col-span-6 bg-surface-container-lowest rounded-[2.25rem] p-6 sm:p-9 shadow-zen border border-outline-variant/40 space-y-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <span className="font-editorial italic text-base text-terracotta block">
                {product.subCategories?.length
                  ? product.subCategories.join(' · ')
                  : product.subCategory || product.categoryLabel}
              </span>
              <h1 className="font-display text-3xl sm:text-4xl font-bold text-espresso mt-0.5 leading-tight">
                {product.name}
              </h1>
            </div>
            <button
              type="button"
              onClick={() => onToggleWishlist(product.id)}
              className={`w-11 h-11 rounded-full border flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                isWishlisted
                  ? 'bg-error-container border-error/30 text-error'
                  : 'border-outline-variant/60 text-on-surface-variant hover:border-amber hover:text-espresso'
              }`}
              aria-label="Yêu thích"
            >
              <span
                className={`material-symbols-outlined text-[22px] ${
                  isWishlisted ? 'fill-icon' : ''
                }`}
              >
                favorite
              </span>
            </button>
          </div>

          {/* Rating & Price */}
          <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-outline-variant/35">
            <div className="flex items-center gap-2 text-sm">
              <div className="flex items-center text-amber">
                <span className="material-symbols-outlined fill-icon text-[18px]">star</span>
                <span className="font-mono-num font-bold text-espresso ml-1">
                  {product.rating.toFixed(1)}
                </span>
              </div>
              <span className="text-on-surface-variant">
                ({product.reviewCount + reviews.length} đánh giá)
              </span>
              {product.soldCountLabel && (
                <>
                  <span className="text-outline">·</span>
                  <span className="text-primary font-medium">{product.soldCountLabel}</span>
                </>
              )}
            </div>

            <div className="font-mono-num text-2xl sm:text-3xl font-bold text-espresso">
              {formatVnd(unitPrice)}
            </div>
          </div>

          <p className="font-prose text-sm sm:text-base text-on-surface-variant leading-relaxed">
            {product.description}
          </p>

          {/* Sensory Tasting Matrix */}
          {product.sensoryNotes && product.sensoryNotes.length > 0 && (
            <div className="p-4 sm:p-5 rounded-2xl bg-surface-container-low border border-outline-variant/35 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-terracotta">
                <span className="material-symbols-outlined text-[16px]">spa</span>
                <span>Bảng hương vị đặc trưng</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {product.sensoryNotes.map((note) => (
                  <div key={note.label} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-espresso">{note.label}</span>
                      <span className="font-editorial italic text-sm text-primary">
                        {note.levelLabel}
                      </span>
                    </div>
                    <div className="flex gap-1">
                      {[1, 2, 3, 4, 5].map((step) => (
                        <span
                          key={step}
                          className={`h-1.5 flex-1 rounded-full ${
                            step <= note.level ? 'bg-amber' : 'bg-outline-variant/45'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Customizations for Drinks */}
          {product.isDrinkCustomizable && (
            <div className="space-y-5">
              {product.sizes && (
                <div className="space-y-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-secondary block">
                    Chọn kích cỡ
                  </label>
                  <div className="grid grid-cols-3 gap-2.5">
                    {product.sizes.map((sz, idx) => (
                      <button
                        key={sz.code}
                        type="button"
                        onClick={() => setSelectedSizeIdx(idx)}
                        className={`py-2.5 px-3 rounded-2xl border text-center transition-all cursor-pointer ${
                          selectedSizeIdx === idx
                            ? 'bg-espresso border-espresso text-[#faf4ea] font-bold shadow-xs'
                            : 'border-outline-variant/60 text-on-surface-variant hover:border-amber'
                        }`}
                      >
                        <div className="text-xs sm:text-sm">{sz.label}</div>
                        <div className="font-mono-num text-xs mt-0.5">{formatVnd(sz.price)}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-secondary block">
                    Lượng đá
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {['30% đá', '70% đá', '100% đá'].map((iceOpt) => (
                      <button
                        key={iceOpt}
                        type="button"
                        onClick={() => setSelectedIce(iceOpt)}
                        className={`px-3.5 py-2 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                          selectedIce === iceOpt
                            ? 'bg-primary text-on-primary border-primary'
                            : 'border-outline-variant/50 text-on-surface-variant hover:bg-surface-container-low'
                        }`}
                      >
                        {iceOpt}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-secondary block">
                    Độ ngọt
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {['0% đường', '50% đường', '100% đường'].map((sugarOpt) => (
                      <button
                        key={sugarOpt}
                        type="button"
                        onClick={() => setSelectedSugar(sugarOpt)}
                        className={`px-3.5 py-2 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                          selectedSugar === sugarOpt
                            ? 'bg-primary text-on-primary border-primary'
                            : 'border-outline-variant/50 text-on-surface-variant hover:bg-surface-container-low'
                        }`}
                      >
                        {sugarOpt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Quantity & CTAs */}
          <div className="pt-2 space-y-3">
            <div className="flex items-center gap-4">
              <div className="inline-flex items-center rounded-full border border-outline-variant/60 bg-surface-container-low p-1">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="w-9 h-9 rounded-full hover:bg-surface-container-lowest flex items-center justify-center text-espresso cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px]">remove</span>
                </button>
                <span className="font-mono-num w-10 text-center font-bold text-sm">{quantity}</span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => q + 1)}
                  className="w-9 h-9 rounded-full hover:bg-surface-container-lowest flex items-center justify-center text-espresso cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px]">add</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() =>
                  onAddToCart(
                    product,
                    {
                      size: activeSizeObj?.label,
                      ice: product.isDrinkCustomizable ? selectedIce : undefined,
                      sugar: product.isDrinkCustomizable ? selectedSugar : undefined,
                      unitPrice,
                      quantity,
                    },
                    false
                  )
                }
                className="flex-1 py-3.5 px-6 rounded-full bg-espresso text-[#faf4ea] font-semibold text-sm sm:text-base hover:bg-primary transition-colors shadow-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">add_shopping_cart</span>
                <span>Thêm vào giỏ ({formatVnd(unitPrice * quantity)})</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() =>
                onAddToCart(
                  product,
                  {
                    size: activeSizeObj?.label,
                    ice: product.isDrinkCustomizable ? selectedIce : undefined,
                    sugar: product.isDrinkCustomizable ? selectedSugar : undefined,
                    unitPrice,
                    quantity,
                  },
                  true
                )
              }
              className="w-full py-3.5 px-6 rounded-full bg-amber text-espresso font-bold text-sm hover:bg-amber-soft transition-colors cursor-pointer"
            >
              Mua ngay &amp; Thanh toán
            </button>
          </div>
        </div>
      </div>

      {/* Frequently Bought Together */}
      <section className="space-y-6">
        <div>
          <span className="font-editorial italic text-base text-terracotta">
            Thưởng thức trọn vẹn
          </span>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-espresso mt-0.5">
            Khách hàng thường mua kèm
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {pairingProducts.map((p) => (
            <ProductCard
              key={p.id}
              product={p}
              onSelectProduct={onSelectProduct}
              onQuickAdd={onQuickAdd}
              compact
            />
          ))}
        </div>
      </section>

      {/* Customer Reviews */}
      <section className="bg-surface-container-low rounded-[2.25rem] p-6 sm:p-9 border border-outline-variant/45 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-outline-variant/40 pb-5">
          <div>
            <h2 className="font-display text-2xl font-bold text-espresso">
              Đánh giá từ cộng đồng yêu trà
            </h2>
            <p className="font-prose text-sm text-on-surface-variant mt-1">
              Điểm trung bình {product.rating.toFixed(1)}/5.0 từ những vị khách đã thưởng thức
            </p>
          </div>
          <div className="flex items-center gap-2 bg-surface-container-lowest px-4 py-2 rounded-2xl border border-outline-variant/40">
            <span className="font-mono-num text-2xl font-bold text-espresso">
              {product.rating.toFixed(1)}
            </span>
            <div className="flex text-amber">
              {[1, 2, 3, 4, 5].map((s) => (
                <span key={s} className="material-symbols-outlined fill-icon text-[18px]">
                  star
                </span>
              ))}
            </div>
          </div>
        </div>

        <form onSubmit={handleReviewSubmit} className="p-4 sm:p-5 rounded-2xl bg-surface-container-lowest space-y-3 border border-outline-variant/35">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <span className="text-sm font-bold text-espresso">Chia sẻ cảm nhận của bạn</span>
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setReviewRating(star)}
                  className="cursor-pointer"
                >
                  <span
                    className={`material-symbols-outlined text-[22px] ${
                      star <= reviewRating ? 'fill-icon text-amber' : 'text-outline-variant'
                    }`}
                  >
                    star
                  </span>
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={reviewText}
              onChange={(e) => setReviewText(e.target.value)}
              placeholder="Hương vị món này thế nào với bạn? (VD: vị thanh mát, thơm sả tự nhiên...)"
              className="flex-1 px-4 py-2.5 rounded-full bg-surface-container-low/60 border border-outline-variant/50 text-sm focus:outline-none focus:border-primary"
            />
            <button
              type="submit"
              className="px-6 py-2.5 rounded-full bg-primary text-on-primary text-sm font-semibold hover:bg-espresso transition-colors cursor-pointer shrink-0"
            >
              Gửi đánh giá
            </button>
          </div>
        </form>

        <div className="space-y-4">
          {reviews.length === 0 ? (
            <p className="font-prose text-sm text-on-surface-variant italic">
              Chưa có bình luận mới cho món này. Hãy là người đầu tiên chia sẻ cảm nhận!
            </p>
          ) : (
            reviews.map((rev) => (
              <div
                key={rev.id}
                className="p-5 rounded-2xl bg-surface-container-lowest border border-outline-variant/35 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-espresso text-[#e6c69f] font-display font-bold flex items-center justify-center text-sm">
                      {rev.avatarInitial}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-espresso">{rev.author}</span>
                        {rev.isVerified && (
                          <span className="text-[11px] text-primary font-semibold flex items-center gap-0.5">
                            <span className="material-symbols-outlined text-[13px]">verified</span>
                            Đã mua hàng
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-on-surface-variant">
                        {rev.date} · {rev.variantNote}
                      </p>
                    </div>
                  </div>
                  <div className="flex text-amber">
                    {Array.from({ length: rev.rating }).map((_, i) => (
                      <span key={i} className="material-symbols-outlined fill-icon text-[16px]">
                        star
                      </span>
                    ))}
                  </div>
                </div>
                <p className="font-prose text-sm text-on-surface leading-relaxed">{rev.comment}</p>
                <button
                  type="button"
                  onClick={() => onHelpfulReview(product.id, rev.id)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-on-surface-variant hover:text-primary cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[15px]">thumb_up</span>
                  <span>Hữu ích ({rev.helpfulCount})</span>
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Similar Products via Cosine Similarity + Collaborative Filtering */}
      {similarResults.length > 0 && (
        <section className="space-y-6">
          <div>
            <span className="font-editorial italic text-base text-terracotta">
              Cosine Similarity &amp; Collaborative Filtering
            </span>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-espresso mt-0.5">
              Món tương tự hợp gu nhất
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {similarResults.map((res) => (
              <ProductCard
                key={res.product.id}
                product={res.product}
                dynamicTag={res.dynamicTag}
                matchPercent={res.matchPercent}
                reasonLine={res.reasonLine}
                onSelectProduct={(pid) => {
                  onTrackInteraction?.(pid, 'click', 'detail', true);
                  onSelectProduct(pid);
                }}
                onQuickAdd={(prod) => {
                  onTrackInteraction?.(prod.id, 'click', 'detail', true);
                  onQuickAdd(prod);
                }}
              />
            ))}
          </div>
        </section>
      )}

      {/* Image Zoom Lightbox */}
      {zoomOpen && (
        <div
          onClick={() => setZoomOpen(false)}
          className="fixed inset-0 z-50 bg-espresso/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="relative max-w-2xl w-full rounded-3xl overflow-hidden bg-surface-container-lowest shadow-zen-lg">
            <SafeImage
              src={activeImage}
              alt={product.name}
              className="w-full h-auto max-h-[82vh] object-contain"
            />
            <button
              type="button"
              onClick={() => setZoomOpen(false)}
              className="absolute top-4 right-4 w-10 h-10 rounded-full bg-surface-container-lowest text-espresso flex items-center justify-center shadow-md cursor-pointer"
            >
              <span className="material-symbols-outlined">close</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
