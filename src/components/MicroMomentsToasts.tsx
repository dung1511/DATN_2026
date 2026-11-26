import React, { useEffect } from 'react';
import { Product } from '../types';
import { formatVnd } from '../data/dauData';
import { SafeImage } from './SafeImage';

export interface CrossSellToastState {
  visible: boolean;
  addedProductName: string;
  suggestedProduct: Product;
  keyId: number;
}

export interface PostPurchaseToastState {
  visible: boolean;
  orderId: string;
  keyId: number;
}

interface MicroMomentsToastsProps {
  crossSellToast: CrossSellToastState | null;
  onDismissCrossSell: () => void;
  onAcceptCrossSell: (product: Product) => void;
  postPurchaseToast: PostPurchaseToastState | null;
  onDismissPostPurchase: () => void;
  onExploreForYou: () => void;
  snackbarMessage: string | null;
  onDismissSnackbar: () => void;
}

export const MicroMomentsToasts: React.FC<MicroMomentsToastsProps> = ({
  crossSellToast,
  onDismissCrossSell,
  onAcceptCrossSell,
  postPurchaseToast,
  onDismissPostPurchase,
  onExploreForYou,
  snackbarMessage,
  onDismissSnackbar,
}) => {
  useEffect(() => {
    if (!crossSellToast?.visible) return;
    const timer = setTimeout(() => {
      onDismissCrossSell();
    }, 5500);
    return () => clearTimeout(timer);
  }, [crossSellToast?.keyId, crossSellToast?.visible, onDismissCrossSell]);

  useEffect(() => {
    if (!snackbarMessage) return;
    const timer = setTimeout(() => {
      onDismissSnackbar();
    }, 3600);
    return () => clearTimeout(timer);
  }, [snackbarMessage, onDismissSnackbar]);

  return (
    <>
      {/* Top-Right Cart Cross-sell Toast (code_27fd4f73.html) */}
      {crossSellToast?.visible && (
        <div
          key={crossSellToast.keyId}
          className="fixed top-24 right-4 sm:right-6 z-50 w-[calc(100%-2rem)] max-w-sm bg-surface-container-lowest rounded-3xl shadow-zen-lg border border-outline-variant/40 overflow-hidden animate-slide-in-right"
        >
          <div className="p-4 flex items-start gap-3.5">
            <div className="w-16 h-16 rounded-2xl overflow-hidden shrink-0 bg-surface-container">
              <SafeImage
                src={crossSellToast.suggestedProduct.image}
                alt={crossSellToast.suggestedProduct.name}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-primary">
                  <span className="material-symbols-outlined text-[14px]">check_circle</span>
                  Đã thêm {crossSellToast.addedProductName}
                </span>
                <button
                  type="button"
                  onClick={onDismissCrossSell}
                  className="text-on-surface-variant hover:text-on-surface p-0.5 cursor-pointer"
                  aria-label="Đóng"
                >
                  <span className="material-symbols-outlined text-[16px]">close</span>
                </button>
              </div>
              <p className="font-display text-sm font-bold text-espresso mt-1 leading-snug">
                Thử thêm {crossSellToast.suggestedProduct.name} cho tròn vị nhé?
              </p>
              <p className="font-prose text-xs text-on-surface-variant mt-0.5 line-clamp-1">
                95% khách uống trà trái cây chọn dùng kèm món này.
              </p>
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onAcceptCrossSell(crossSellToast.suggestedProduct)}
                  className="font-mono-num px-3.5 py-1.5 rounded-full bg-espresso text-[#faf4ea] text-xs font-semibold hover:bg-primary transition-colors cursor-pointer"
                >
                  + Thêm ngay ({formatVnd(crossSellToast.suggestedProduct.basePrice)})
                </button>
              </div>
            </div>
          </div>
          {/* 5s Countdown Bar */}
          <div className="h-1 bg-surface-container-low w-full">
            <div className="h-full bg-amber animate-toast-countdown" />
          </div>
        </div>
      )}

      {/* Bottom-Left Post-Purchase AI Profiling Toast */}
      {postPurchaseToast?.visible && (
        <div
          key={postPurchaseToast.keyId}
          className="fixed bottom-20 md:bottom-6 left-4 sm:left-6 z-50 w-[calc(100%-2rem)] max-w-md bg-espresso text-[#f5efe6] rounded-3xl shadow-zen-lg p-5 border border-amber/35 animate-slide-in-up"
        >
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-amber/20 text-[#e6c69f] flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined fill-icon text-[22px]">auto_awesome</span>
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#e6c69f]">
                  DAU AI Taste Engine™ · Đơn {postPurchaseToast.orderId}
                </span>
                <button
                  type="button"
                  onClick={onDismissPostPurchase}
                  className="text-[#f5efe6]/70 hover:text-[#f5efe6] cursor-pointer"
                  aria-label="Đóng"
                >
                  <span className="material-symbols-outlined text-[18px]">close</span>
                </button>
              </div>
              <h4 className="font-display text-base font-bold mt-1 leading-snug">
                Gu thưởng thức của bạn vừa được cập nhật
              </h4>
              <p className="font-prose text-xs text-[#cfc4b6] mt-1 leading-relaxed">
                Hệ thống đã ghi nhận gu thanh mát ít đường và mở khóa{' '}
                <strong className="text-[#e6c69f]">3 loại trà Oolong &amp; Bạch trà mới</strong>{' '}
                hợp gu 94% dành riêng cho bạn.
              </p>
              <div className="mt-3.5 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    onDismissPostPurchase();
                    onExploreForYou();
                  }}
                  className="px-4 py-2 rounded-full bg-amber text-espresso text-xs font-bold hover:bg-amber-soft transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  <span>Khám phá ngay</span>
                  <span className="material-symbols-outlined text-[15px]">arrow_forward</span>
                </button>
                <button
                  type="button"
                  onClick={onDismissPostPurchase}
                  className="px-3 py-2 rounded-full text-xs font-medium text-[#cfc4b6] hover:text-white cursor-pointer"
                >
                  Để sau
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Centered Bottom General Confirmation Snackbar */}
      {snackbarMessage && (
        <div className="fixed bottom-20 md:bottom-6 right-4 sm:right-6 z-50 bg-inverse-surface text-inverse-on-surface px-4 py-3 rounded-2xl shadow-zen-lg flex items-center gap-2.5 text-sm font-medium max-w-sm animate-slide-in-up">
          <span className="material-symbols-outlined text-primary-fixed text-[19px]">
            check_circle
          </span>
          <span className="flex-1">{snackbarMessage}</span>
          <button
            type="button"
            onClick={onDismissSnackbar}
            className="text-inverse-on-surface/60 hover:text-inverse-on-surface cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px]">close</span>
          </button>
        </div>
      )}
    </>
  );
};
