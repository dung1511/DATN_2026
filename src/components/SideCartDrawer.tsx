import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CartItem, CrossSellRecommendationItem, Product } from '../types';
import { formatVnd, FREESHIP_THRESHOLD, PRODUCTS } from '../data/dauData';
import {
  getCrossSellSuggestions,
  getTimeOfDayContext,
  resolveTimeSlotFromDate,
  TIME_SLOT_CONFIGS,
  TimeSlotKey,
} from '../utils/crossSell';
import { SafeImage } from './SafeImage';

interface SideCartDrawerProps {
  open: boolean;
  products?: Product[];
  cart: CartItem[];
  lastAddedProduct: Product | null;
  lastAddedNote?: string | null;
  disableOrdering?: boolean;
  onClose: () => void;
  onUpdateQty: (cartKey: string, delta: number) => void;
  onRemoveItem: (cartKey: string) => void;
  onQuickAddCrossSell: (product: Product) => void;
  onSelectProduct: (productId: string) => void;
  onViewCart: () => void;
  onCheckoutNow: () => void;
}

export const SideCartDrawer: React.FC<SideCartDrawerProps> = ({
  open,
  products,
  cart,
  lastAddedProduct,
  lastAddedNote,
  disableOrdering = false,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onQuickAddCrossSell,
  onSelectProduct,
  onViewCart,
  onCheckoutNow,
}) => {
  const catalogProducts = products && products.length > 0 ? products : PRODUCTS;
  const [justQuickAddedIds, setJustQuickAddedIds] = useState<Record<string, boolean>>({});
  const [timeSlotMode, setTimeSlotMode] = useState<'auto' | TimeSlotKey>('auto');
  const [isAnalyzingSuggestions, setIsAnalyzingSuggestions] = useState<boolean>(false);
  const [apiCrossSellProducts, setApiCrossSellProducts] = useState<
    Array<{ product: Product; reason: string; timeBadge?: string }>
  >([]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    setJustQuickAddedIds({});
    if (open) {
      setTimeSlotMode('auto');
    }
  }, [lastAddedProduct?.id, open]);

  const totalQuantity = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart]
  );

  const subtotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),
    [cart]
  );

  const remainingFreeship = Math.max(0, FREESHIP_THRESHOLD - subtotal);
  const freeshipPct = Math.min(100, Math.round((subtotal / FREESHIP_THRESHOLD) * 100));

  // Xác định khung giờ hiện tại (hoặc khung giờ người dùng chọn xem thử)
  const resolvedSlot: TimeSlotKey = useMemo(() => {
    if (timeSlotMode !== 'auto') return timeSlotMode;
    return resolveTimeSlotFromDate(new Date());
  }, [timeSlotMode, open]);

  const timeContext = useMemo(
    () => getTimeOfDayContext(resolvedSlot),
    [resolvedSlot]
  );

  // Xác định sản phẩm neo để tính Cross-sell (ưu tiên món vừa thêm, nếu không có lấy món cuối giỏ; nếu giỏ trống trả null để gợi ý thuần theo khung giờ)
  const anchorProduct = useMemo(() => {
    if (lastAddedProduct) return lastAddedProduct;
    if (cart.length > 0) {
      return catalogProducts.find((p) => p.id === cart[cart.length - 1].productId) || null;
    }
    return null;
  }, [lastAddedProduct, cart, catalogProducts]);

  const excludeIdsKey = useMemo(
    () => Array.from(new Set(cart.map((c) => c.productId).filter(Boolean))).sort().join(','),
    [cart]
  );

  // Gọi API /api/recommend/cross-sell/:productId ngay khi mở SideCartDrawer hoặc sau khi thêm món vào giỏ
  useEffect(() => {
    if (!open) {
      setIsAnalyzingSuggestions(false);
      return;
    }

    if (!anchorProduct || timeSlotMode !== 'auto') {
      setApiCrossSellProducts([]);
      setIsAnalyzingSuggestions(true);
      const timer = window.setTimeout(() => {
        setIsAnalyzingSuggestions(false);
      }, 280);
      return () => window.clearTimeout(timer);
    }

    const controller = new AbortController();
    let mounted = true;
    setIsAnalyzingSuggestions(true);

    const params = new URLSearchParams({ limit: '3' });
    if (excludeIdsKey) {
      params.set('excludeIds', excludeIdsKey);
    }

    fetch(
      `/api/recommend/cross-sell/${encodeURIComponent(anchorProduct.id)}?${params.toString()}`,
      { signal: controller.signal }
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!mounted) return;
        const rawItems = Array.isArray(data?.items)
          ? (data.items as CrossSellRecommendationItem[])
          : Array.isArray(data)
          ? (data as CrossSellRecommendationItem[])
          : [];
        const mapped = rawItems
          .filter((item) => Boolean(item?.product))
          .map((item) => ({
            product: item.product,
            reason:
              item.reason ||
              (item.pairCount > 0
                ? `Khách mua ${anchorProduct.name} thường mua kèm món này`
                : `Kết hợp hoàn hảo với ${anchorProduct.name}`),
            timeBadge:
              item.reasonType === 'co_occurrence'
                ? 'Mua chung nhiều'
                : item.reasonType === 'flavor_match'
                ? 'Hợp vị'
                : 'Bestseller',
          }))
          .slice(0, 3);
        setApiCrossSellProducts(mapped);
      })
      .catch((err) => {
        if (!mounted || err?.name === 'AbortError') return;
        setApiCrossSellProducts([]);
      })
      .finally(() => {
        if (mounted) setIsAnalyzingSuggestions(false);
      });

    return () => {
      mounted = false;
      controller.abort();
    };
  }, [open, anchorProduct?.id, excludeIdsKey, timeSlotMode]);

  const crossSellProducts = useMemo(() => {
    if (timeSlotMode === 'auto' && anchorProduct && apiCrossSellProducts.length > 0) {
      return apiCrossSellProducts;
    }

    const localSuggestions = getCrossSellSuggestions(
      anchorProduct,
      cart,
      catalogProducts,
      3,
      { timeSlot: resolvedSlot }
    );
    if (localSuggestions.length > 0) {
      return localSuggestions;
    }

    // Fallback tuyệt đối ở frontend để không bao giờ trống danh sách gợi ý
    const inCartIds = new Set(cart.map((c) => c.productId));
    if (anchorProduct) inCartIds.add(anchorProduct.id);
    return catalogProducts
      .filter((p) => !p.isOutOfStock && !inCartIds.has(p.id))
      .sort(
        (a, b) =>
          Number(Boolean(b.isBestSeller)) - Number(Boolean(a.isBestSeller)) ||
          b.rating - a.rating
      )
      .slice(0, 3)
      .map((p) => ({
        product: p,
        reason:
          p.category === 'pastries'
            ? 'Món bánh bán chạy nhất tuần này'
            : 'Sản phẩm bán chạy được yêu thích nhất tuần này',
        timeBadge: 'Bestseller',
      }));
  }, [anchorProduct, apiCrossSellProducts, cart, catalogProducts, resolvedSlot, timeSlotMode]);

  const handleQuickAddSuggested = (product: Product) => {
    onQuickAddCrossSell(product);
    setJustQuickAddedIds((prev) => ({ ...prev, [product.id]: true }));
    setTimeout(() => {
      setJustQuickAddedIds((prev) => ({ ...prev, [product.id]: false }));
    }, 1600);
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end">
          {/* Backdrop mờ */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#191310]/45 backdrop-blur-[2px]"
            aria-hidden="true"
          />

          {/* Drawer bên phải ~400px */}
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 340, damping: 34, mass: 0.9 }}
            className="relative z-10 w-full max-w-[400px] h-full bg-white text-on-surface shadow-[-16px_0_48px_rgba(25,19,16,0.16)] flex flex-col"
            role="dialog"
            aria-label="Giỏ hàng trượt DAU"
          >
            {/* Header Drawer */}
            <div className="px-5 py-4 border-b border-outline-variant/40 flex items-center justify-between gap-3 bg-[#FBF9F5]">
              <div className="flex items-center gap-2.5">
                <span className="material-symbols-outlined text-[22px] text-[#2c4c35]">
                  shopping_bag
                </span>
                <div>
                  <h2 className="font-display text-base font-bold text-espresso leading-tight">
                    Giỏ hàng của bạn
                  </h2>
                  <p className="text-[11px] text-on-surface-variant">
                    <span className="font-mono-num font-semibold text-primary">
                      {totalQuantity}
                    </span>{' '}
                    món đang chờ thưởng thức
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-9 h-9 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-low hover:text-espresso transition-colors cursor-pointer"
                aria-label="Đóng giỏ hàng"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            {/* Nội dung cuộn giữa */}
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
              {/* PHẦN TRÊN: Thông báo vừa thêm món */}
              {lastAddedProduct && (
                <div className="rounded-2xl bg-[#FBF9F5] border border-[#7FA882]/50 p-3.5 flex items-center gap-3 shadow-xs">
                  <div className="w-12 h-12 rounded-xl overflow-hidden bg-surface-container shrink-0">
                    <SafeImage
                      src={lastAddedProduct.image}
                      alt={lastAddedProduct.name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1 text-[11px] font-bold text-[#2c4c35]">
                      <span className="material-symbols-outlined text-[15px] text-[#7FA882]">
                        check_circle
                      </span>
                      <span>Đã thêm vào giỏ hàng!</span>
                    </div>
                    <p className="font-display text-sm font-bold text-espresso truncate mt-0.5">
                      Đã thêm {lastAddedProduct.name} vào giỏ hàng!
                    </p>
                    {lastAddedNote && (
                      <p className="text-[11px] text-on-surface-variant truncate">
                        {lastAddedNote}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* Thanh tiến độ Freeship Xanh */}
              <div className="rounded-2xl bg-[#FBF9F5] border border-outline-variant/35 px-3.5 py-2.5 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-semibold">
                  <span className="flex items-center gap-1.5 text-espresso">
                    <span className="material-symbols-outlined text-[16px] text-[#7FA882]">
                      local_shipping
                    </span>
                    {remainingFreeship === 0
                      ? 'Bạn đã được Freeship Xanh 0đ!'
                      : `Thêm ${formatVnd(remainingFreeship)} để Freeship Xanh`}
                  </span>
                  <span className="font-mono-num text-primary">{freeshipPct}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-outline-variant/30 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#7FA882] transition-all duration-300"
                    style={{ width: `${freeshipPct}%` }}
                  />
                </div>
              </div>

              {/* PHẦN GIỮA: Gợi ý mua kèm cá nhân hóa theo món vừa thêm (Cross-sell API) */}
              {(isAnalyzingSuggestions || crossSellProducts.length > 0) && (
                <div className="space-y-3 pt-1">
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0">
                        <span className="w-7 h-7 rounded-xl bg-[#7FA882]/20 text-[#2c4c35] flex items-center justify-center shrink-0 mt-0.5">
                          <span
                            className={`material-symbols-outlined text-[16px] ${
                              isAnalyzingSuggestions ? 'animate-spin' : ''
                            }`}
                          >
                            {isAnalyzingSuggestions ? 'progress_activity' : timeContext.icon}
                          </span>
                        </span>
                        <div className="min-w-0">
                          <h3 className="font-display text-sm font-bold text-espresso leading-snug">
                            {isAnalyzingSuggestions
                              ? 'Đang phân tích gợi ý phù hợp...'
                              : anchorProduct && crossSellProducts[0]?.product?.name
                              ? `Mua thêm ${crossSellProducts[0].product.name} cho ${anchorProduct.name}?`
                              : timeContext.headline}
                          </h3>
                          <p className="text-[11px] text-on-surface-variant leading-snug mt-0.5">
                            {isAnalyzingSuggestions
                              ? `Đối chiếu món vừa thêm & giỏ hàng hiện tại`
                              : anchorProduct
                              ? `Gợi ý dùng kèm ${anchorProduct.name} · Không trùng món trong giỏ`
                              : timeContext.subtitle}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Thanh chuyển đổi khung giờ trong ngày (mặc định Tự động theo giờ thực) */}
                    <div
                      role="tablist"
                      aria-label="Khung giờ gợi ý món"
                      className="grid grid-cols-5 gap-1 p-1 rounded-xl bg-[#FBF9F5] border border-outline-variant/40"
                    >
                      {(
                        [
                          { id: 'auto', label: 'Tự động' },
                          { id: 'morning', label: 'Sáng' },
                          { id: 'noon', label: 'Trưa' },
                          { id: 'afternoon', label: 'Chiều' },
                          { id: 'evening', label: 'Tối' },
                        ] as const
                      ).map((tab) => {
                        const isActive =
                          tab.id === 'auto'
                            ? timeSlotMode === 'auto'
                            : timeSlotMode === tab.id;
                        const tooltipText =
                          tab.id === 'auto'
                            ? `Theo giờ hiện tại (${TIME_SLOT_CONFIGS[resolveTimeSlotFromDate()].label})`
                            : `${TIME_SLOT_CONFIGS[tab.id].label} (${TIME_SLOT_CONFIGS[tab.id].timeRangeLabel})`;

                        return (
                          <button
                            key={tab.id}
                            type="button"
                            role="tab"
                            aria-selected={isActive}
                            title={tooltipText}
                            onClick={() => setTimeSlotMode(tab.id)}
                            className={`py-1 px-1.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer truncate ${
                              isActive
                                ? 'bg-[#7FA882] text-[#132216] shadow-xs'
                                : 'text-on-surface-variant hover:text-espresso'
                            }`}
                          >
                            {tab.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {isAnalyzingSuggestions ? (
                    <div
                      role="status"
                      aria-busy="true"
                      aria-label="Đang phân tích gợi ý món ăn theo thời gian thực"
                      className="space-y-2.5"
                    >
                      {[0, 1, 2].map((skeletonIdx) => (
                        <div
                          key={skeletonIdx}
                          className="rounded-2xl border border-outline-variant/40 bg-[#FBF9F5]/90 p-2.5 flex items-center gap-3 animate-pulse"
                        >
                          <div className="w-14 h-14 rounded-xl bg-[#EAE2D3] shrink-0" />
                          <div className="flex-1 min-w-0 space-y-2">
                            <div className="h-3.5 w-3/4 rounded-md bg-[#EAE2D3]" />
                            <div className="flex items-center gap-1.5">
                              <div className="h-3.5 w-14 rounded-md bg-[#7FA882]/25 shrink-0" />
                              <div className="h-3 w-2/3 rounded-md bg-[#EAE2D3]/80" />
                            </div>
                            <div className="h-3 w-16 rounded-md bg-[#EAE2D3]" />
                          </div>
                          <div className="h-7 w-[86px] rounded-xl bg-[#EAE2D3]/80 shrink-0" />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {crossSellProducts.map(({ product, reason, timeBadge }) => {
                        const isJustAdded = Boolean(justQuickAddedIds[product.id]);
                        return (
                          <div
                            key={product.id}
                            className="rounded-2xl border border-outline-variant/45 bg-[#FBF9F5]/75 hover:bg-[#FBF9F5] hover:border-[#7FA882]/60 p-2.5 flex items-center gap-3 transition-all"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onSelectProduct(product.id);
                              }}
                              className="w-14 h-14 rounded-xl overflow-hidden bg-surface-container shrink-0 cursor-pointer"
                            >
                              <SafeImage
                                src={product.image}
                                alt={product.name}
                                className="w-full h-full object-cover"
                              />
                            </button>

                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onClose();
                                    onSelectProduct(product.id);
                                  }}
                                  className="text-left font-display text-xs sm:text-sm font-bold text-espresso hover:text-primary truncate cursor-pointer"
                                >
                                  {product.name}
                                </button>
                              </div>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                {timeBadge && (
                                  <span className="px-1.5 py-0.5 rounded-md bg-[#7FA882]/20 text-[#2c4c35] text-[10px] font-bold shrink-0">
                                    {timeBadge}
                                  </span>
                                )}
                                <p className="text-[11px] text-secondary truncate">
                                  {reason}
                                </p>
                              </div>
                              <p className="font-mono-num text-xs font-bold text-[#2c4c35] mt-0.5">
                                {formatVnd(product.basePrice)}
                              </p>
                            </div>

                            {!disableOrdering && (
                              <button
                                type="button"
                                onClick={() => handleQuickAddSuggested(product)}
                                className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer shrink-0 ${
                                  isJustAdded
                                    ? 'bg-[#7FA882] text-[#132216]'
                                    : 'border border-[#7FA882] text-[#2c4c35] bg-white hover:bg-[#7FA882] hover:text-[#132216]'
                                }`}
                              >
                                {isJustAdded ? '✓ Đã thêm' : '+ Thêm nhanh'}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Danh sách sản phẩm hiện có trong giỏ hàng */}
              <div className="space-y-2.5 pt-2 border-t border-outline-variant/35">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                    Món trong giỏ ({totalQuantity})
                  </h3>
                </div>

                {cart.length === 0 ? (
                  <div className="py-6 text-center space-y-2">
                    <span className="material-symbols-outlined text-3xl text-outline">
                      local_cafe
                    </span>
                    <p className="text-xs text-on-surface-variant">
                      Giỏ hàng của bạn đang trống. Hãy chọn một thức uống thanh mát nhé!
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {cart.map((item) => (
                      <div
                        key={item.cartKey}
                        className="flex items-center gap-3 py-2 border-b border-outline-variant/25 last:border-b-0"
                      >
                        <div className="w-12 h-12 rounded-xl overflow-hidden bg-surface-container-low shrink-0">
                          <SafeImage
                            src={item.image}
                            alt={item.name}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-display text-xs font-bold text-espresso truncate">
                            {item.name}
                          </p>
                          {(item.size || item.ice || item.sugar) && (
                            <p className="text-[11px] text-on-surface-variant truncate">
                              {[item.size, item.ice, item.sugar].filter(Boolean).join(' · ')}
                            </p>
                          )}
                          <p className="font-mono-num text-xs font-semibold text-primary mt-0.5">
                            {formatVnd(item.unitPrice * item.quantity)}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <div className="inline-flex items-center rounded-xl border border-outline-variant/50 bg-[#FBF9F5]">
                            <button
                              type="button"
                              onClick={() => onUpdateQty(item.cartKey, -1)}
                              className="w-6 h-6 flex items-center justify-center text-espresso hover:text-primary cursor-pointer"
                              aria-label="Giảm số lượng"
                            >
                              <span className="material-symbols-outlined text-[14px]">remove</span>
                            </button>
                            <span className="font-mono-num w-5 text-center text-xs font-bold text-espresso">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => onUpdateQty(item.cartKey, 1)}
                              className="w-6 h-6 flex items-center justify-center text-espresso hover:text-primary cursor-pointer"
                              aria-label="Tăng số lượng"
                            >
                              <span className="material-symbols-outlined text-[14px]">add</span>
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => onRemoveItem(item.cartKey)}
                            className="p-1 text-outline hover:text-error transition-colors cursor-pointer"
                            aria-label="Xóa món"
                          >
                            <span className="material-symbols-outlined text-[16px]">
                              delete_outline
                            </span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* PHẦN DƯỚI: Tóm tắt giỏ hàng + 2 nút CTA */}
            <div className="p-5 border-t border-outline-variant/45 bg-[#FBF9F5] space-y-3.5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-on-surface-variant">
                  Tổng tiền tạm tính
                </span>
                <span className="font-mono-num text-xl font-bold text-espresso">
                  {formatVnd(subtotal)}
                </span>
              </div>

              {disableOrdering && (
                <p className="text-[11px] font-semibold text-[#912018] bg-[#FDECEC] border border-[#F5B5B0] rounded-xl px-3 py-2 text-center">
                  Tài khoản đang tạm khóa chức năng đặt hàng.
                </p>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onViewCart();
                  }}
                  className="py-3 px-4 rounded-2xl border border-espresso/30 bg-white text-espresso text-xs sm:text-sm font-semibold hover:bg-surface-container-low transition-colors cursor-pointer"
                >
                  Xem giỏ hàng
                </button>
                <button
                  type="button"
                  disabled={cart.length === 0 || disableOrdering}
                  onClick={() => {
                    onClose();
                    onCheckoutNow();
                  }}
                  className="py-3 px-4 rounded-2xl bg-[#7FA882] hover:bg-[#6c9670] disabled:opacity-50 disabled:cursor-not-allowed text-[#132216] text-xs sm:text-sm font-bold shadow-sm transition-colors cursor-pointer flex items-center justify-center gap-1"
                >
                  <span>Thanh toán ngay</span>
                  <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
                </button>
              </div>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
};
