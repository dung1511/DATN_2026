import React, { useState, useEffect, useRef } from 'react';
import {
  AlgorithmSettings,
  CrossSellRecommendationItem,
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
import { ProductShowcase } from '../components/ProductShowcase';

function getProductIdFromUrl(): string | null {
  try {
    const pathname = window.location.pathname || '';
    if (pathname.startsWith('/product/') || pathname.startsWith('/menu/product/')) {
      const rawId = pathname
        .replace(/^\/menu\/product\//, '')
        .replace(/^\/product\//, '')
        .split('/')[0]
        .trim();
      return rawId ? decodeURIComponent(rawId) : null;
    }
  } catch {
    // ignore URL errors
  }
  return null;
}

interface ProductDetailPageProps {
  productId?: string;
  product: Product;
  products?: Product[];
  cartProductIds?: string[];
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
  onAddCrossSellBundle?: (
    mainProduct: Product,
    mainOptions: {
      size?: string;
      ice?: string;
      sugar?: string;
      unitPrice: number;
      quantity: number;
    },
    extraProducts: Product[]
  ) => void;
  userName: string;
  disableOrdering?: boolean;
}

export const ProductDetailPage: React.FC<ProductDetailPageProps> = ({
  productId,
  product: initialProduct,
  products,
  cartProductIds = [],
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
  onAddCrossSellBundle,
  userName,
  disableOrdering = false,
}) => {
  const catalog = products || PRODUCTS;
  const activeProductId = productId || getProductIdFromUrl() || initialProduct.id;
  const fallbackProduct =
    catalog.find((p) => p.id === activeProductId || p.slug === activeProductId) || initialProduct;
  const [fetchedProduct, setFetchedProduct] = useState<Product | null>(null);
  const product =
    fetchedProduct && (fetchedProduct.id === activeProductId || fetchedProduct.slug === activeProductId)
      ? fetchedProduct
      : fallbackProduct;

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
  const [crossSellItems, setCrossSellItems] = useState<CrossSellRecommendationItem[]>([]);
  const [crossSellLoading, setCrossSellLoading] = useState<boolean>(true);

  const mainProductRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let mounted = true;
    setFetchedProduct(null);

    fetch(`/api/products/${encodeURIComponent(activeProductId)}`, {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!mounted || !data?.product) return;
        setFetchedProduct(data.product as Product);
      })
      .catch(() => undefined);

    return () => {
      mounted = false;
      controller.abort();
    };
  }, [activeProductId]);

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

  const excludedCartKey = Array.from(new Set(cartProductIds.filter(Boolean))).sort().join(',');

  // Gọi Backend GET /api/recommend/cross-sell/:productId (Co-occurrence trong order_items + Rule-based Cold-start + Cart Exclusion)
  useEffect(() => {
    const controller = new AbortController();
    let mounted = true;
    setCrossSellLoading(true);
    const params = new URLSearchParams({ limit: '3' });
    if (excludedCartKey) {
      params.set('excludeIds', excludedCartKey);
    }

    fetch(`/api/recommend/cross-sell/${encodeURIComponent(product.id)}?${params.toString()}`, {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!mounted) return;
        const apiItems = Array.isArray(data?.items)
          ? (data.items as CrossSellRecommendationItem[]).filter((item) => Boolean(item?.product))
          : [];
        if (apiItems.length > 0) {
          setCrossSellItems(apiItems.slice(0, 3));
        } else {
          setCrossSellItems(
            pairingProducts.map((p) => ({
              product: p,
              pairCount: 0,
              isFallback: true,
              reason: `Phối hợp chuẩn vị cùng ${product.name}`,
            }))
          );
        }
      })
      .catch((err) => {
        if (!mounted || err?.name === 'AbortError') return;
        setCrossSellItems(
          pairingProducts.map((p) => ({
            product: p,
            pairCount: 0,
            isFallback: true,
            reason: `Phối hợp chuẩn vị cùng ${product.name}`,
          }))
        );
      })
      .finally(() => {
        if (mounted) setCrossSellLoading(false);
      });

    return () => {
      mounted = false;
      controller.abort();
    };
  }, [product.id, allOrders.length, excludedCartKey]);

  const handleReviewSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewText.trim()) return;
    onAddReview(product.id, reviewRating, reviewText.trim(), userName || 'Khách yêu trà');
    setReviewText('');
    setReviewRating(5);
  };

  return (
    <div className="bg-artisan-tea-pattern min-h-screen w-full">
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

      {/* Main Editorial Product Showcase (60% Left Photography + Doodles / 40% Right Editorial Card) */}
      <div ref={mainProductRef}>
        <ProductShowcase
          product={product}
          gallery={gallery}
          activeImage={activeImage}
          onSelectImage={setActiveImage}
          onOpenZoom={() => setZoomOpen(true)}
          isWishlisted={isWishlisted}
          onToggleWishlist={() => onToggleWishlist(product.id)}
          reviewTotalCount={product.reviewCount + reviews.length}
          selectedSizeIdx={selectedSizeIdx}
          onSelectSizeIdx={setSelectedSizeIdx}
          selectedIce={selectedIce}
          onSelectIce={setSelectedIce}
          selectedSugar={selectedSugar}
          onSelectSugar={setSelectedSugar}
          quantity={quantity}
          onChangeQuantity={setQuantity}
          unitPrice={unitPrice}
          disableOrdering={disableOrdering}
          onAddToCart={(goToCart) =>
            onAddToCart(
              product,
              {
                size: activeSizeObj?.label,
                ice: product.isDrinkCustomizable ? selectedIce : undefined,
                sugar: product.isDrinkCustomizable ? selectedSugar : undefined,
                unitPrice,
                quantity,
              },
              goToCart
            )
          }
        />
      </div>

      {/* Mua kèm tiết kiệm / Khách mua món này thường mua kèm */}
      <section className="bg-surface-container-low/85 rounded-[2rem] p-6 sm:p-8 border border-outline-variant/45 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-outline-variant/40 pb-5">
          <div>
            <span className="font-editorial italic text-base text-terracotta block">
              Mua kèm tiết kiệm · Dựa trên giỏ hàng đồng điệu
            </span>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-espresso mt-0.5">
              Khách mua món này thường mua kèm
            </h2>
          </div>

          {!crossSellLoading && crossSellItems.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const extras = crossSellItems.map((item) => item.product);
                const mainOpts = {
                  size: activeSizeObj?.label,
                  ice: product.isDrinkCustomizable ? selectedIce : undefined,
                  sugar: product.isDrinkCustomizable ? selectedSugar : undefined,
                  unitPrice,
                  quantity,
                };
                if (onAddCrossSellBundle) {
                  onAddCrossSellBundle(product, mainOpts, extras);
                } else {
                  onAddToCart(product, mainOpts, false);
                  extras.forEach((p) => {
                    onTrackInteraction?.(p.id, 'add_to_cart', 'detail', true);
                    onQuickAdd(p);
                  });
                }
              }}
              className="px-5 py-3 rounded-full bg-espresso hover:bg-primary text-[#faf4ea] text-xs sm:text-sm font-bold transition-colors flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap self-start md:self-auto"
            >
              <span className="material-symbols-outlined text-[18px]">shopping_bag</span>
              <span>
                Thêm cả combo vào giỏ (
                {formatVnd(
                  unitPrice * quantity +
                    crossSellItems.reduce((sum, it) => sum + it.product.basePrice, 0)
                )}
                )
              </span>
            </button>
          )}
        </div>

        {crossSellLoading && crossSellItems.length === 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5" aria-busy="true">
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="rounded-2xl bg-surface-container-lowest p-4 border border-outline-variant/35 flex items-center gap-4 animate-pulse"
              >
                <div className="w-20 h-20 rounded-xl bg-surface-container-low shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-3/4 rounded bg-surface-container-low" />
                  <div className="h-3 w-1/2 rounded bg-surface-container-low" />
                  <div className="h-8 w-28 rounded-full bg-surface-container-low" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {crossSellItems.map(({ product: item, pairCount, reason }) => (
              <article
                key={item.id}
                onClick={() => {
                  onTrackInteraction?.(item.id, 'click', 'detail', true);
                  onSelectProduct(item.id);
                }}
                className="group rounded-2xl bg-surface-container-lowest p-4 border border-outline-variant/45 hover:shadow-zen transition-all flex items-start gap-4 cursor-pointer"
              >
                <div className="w-20 h-20 rounded-xl overflow-hidden bg-surface-container-low shrink-0">
                  <SafeImage
                    src={item.image}
                    alt={item.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                </div>

                <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
                  <div>
                    <h3 className="font-display text-base font-bold text-espresso group-hover:text-primary transition-colors line-clamp-1">
                      {item.name}
                    </h3>
                    <p className="text-[11px] text-terracotta font-medium mt-0.5 line-clamp-2">
                      {reason ||
                        (pairCount > 0
                          ? `Khách mua ${product.name} thường mua kèm món này`
                          : 'Gợi ý kết hợp chuẩn vị')}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="font-mono-num text-sm font-bold text-espresso">
                      {formatVnd(item.basePrice)}
                    </span>
                    {!disableOrdering && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onTrackInteraction?.(item.id, 'add_to_cart', 'detail', true);
                          onQuickAdd(item);
                        }}
                        className="min-h-[36px] px-3 py-1.5 rounded-full bg-pastel-sage hover:bg-pastel-sage-hover text-[#132216] text-xs font-bold transition-colors whitespace-nowrap cursor-pointer"
                      >
                        + Thêm vào giỏ
                      </button>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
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
                disableOrdering={disableOrdering}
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
    </div>
  );
};
