import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CartItem, Product } from '../types';
import { formatVnd, FREESHIP_THRESHOLD, PRODUCTS } from '../data/dauData';
import { getCrossSellSuggestions } from '../utils/crossSell';
import { SafeImage } from './SafeImage';

interface SideCartDrawerProps {
  open: boolean;
  cart: CartItem[];
  lastAddedProduct: Product | null;
  lastAddedNote?: string | null;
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
  cart,
  lastAddedProduct,
  lastAddedNote,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onQuickAddCrossSell,
  onSelectProduct,
  onViewCart,
  onCheckoutNow,
}) => {
  const [justQuickAddedIds, setJustQuickAddedIds] = useState<Record<string, boolean>>({});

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

  // Xác định sản phẩm neo để tính Cross-sell (ưu tiên món vừa thêm, nếu không có lấy món đầu giỏ)
  const anchorProduct = useMemo(() => {
    if (lastAddedProduct) return lastAddedProduct;
    if (cart.length > 0) {
      return PRODUCTS.find((p) => p.id === cart[cart.length - 1].productId) || PRODUCTS[0];
    }
    return PRODUCTS[0];
  }, [lastAddedProduct, cart]);

  const crossSellSuggestions = useMemo(
    () => getCrossSellSuggestions(anchorProduct, cart, PRODUCTS, 3),
    [anchorProduct, cart]
  );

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

              {/* PHẦN GIỮA: Gợi ý mua kèm (Cross-sell) */}
              {crossSellSuggestions.length > 0 && (
                <div className="space-y-3 pt-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-[18px] text-[#7FA882]">
                        auto_awesome
                      </span>
                      <h3 className="font-display text-sm font-bold text-espresso">
                        Khách mua món này thường thích kèm...
                      </h3>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {crossSellSuggestions.map(({ product, reason }) => {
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
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onSelectProduct(product.id);
                              }}
                              className="text-left font-display text-xs sm:text-sm font-bold text-espresso hover:text-primary truncate block w-full cursor-pointer"
                            >
                              {product.name}
                            </button>
                            <p className="text-[11px] text-secondary truncate mt-0.5">
                              {reason}
                            </p>
                            <p className="font-mono-num text-xs font-bold text-[#2c4c35] mt-0.5">
                              {formatVnd(product.basePrice)}
                            </p>
                          </div>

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
                        </div>
                      );
                    })}
                  </div>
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
                  disabled={cart.length === 0}
                  onClick={() => {
                    onClose();
                    onCheckoutNow();
                  }}
                  className="py-3 px-4 rounded-2xl bg-[#7FA882] hover:bg-[#6c9670] disabled:opacity-50 text-[#132216] text-xs sm:text-sm font-bold shadow-sm transition-colors cursor-pointer flex items-center justify-center gap-1"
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
