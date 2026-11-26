import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { formatVnd } from '../data/dauData';

interface FloatingCartBarProps {
  visible: boolean;
  totalCount: number;
  totalAmount: number;
  onOpenCart: () => void;
}

export const FloatingCartBar: React.FC<FloatingCartBarProps> = ({
  visible,
  totalCount,
  totalAmount,
  onOpenCart,
}) => {
  return (
    <AnimatePresence>
      {visible && totalCount > 0 && (
        <motion.div
          initial={{ y: 80, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 80, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 360, damping: 32 }}
          className="fixed bottom-[76px] md:bottom-5 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-1.5rem)] max-w-2xl"
        >
          <button
            type="button"
            onClick={onOpenCart}
            className="w-full px-5 py-3.5 rounded-2xl bg-[#00b14f] hover:bg-[#009944] active:scale-[0.99] text-white shadow-[0_12px_32px_rgba(0,177,79,0.32)] flex items-center justify-between gap-4 transition-all cursor-pointer border border-white/15"
            aria-label={`Xem giỏ hàng ${totalCount} món tổng cộng ${formatVnd(totalAmount)}`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-white/18 flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[20px]">shopping_bag</span>
              </div>
              <div className="text-left min-w-0">
                <p className="font-display text-sm sm:text-base font-bold leading-tight truncate">
                  Giỏ hàng · <span className="font-mono-num">{totalCount}</span> món
                </p>
                <p className="text-[11px] text-white/85 hidden sm:block">
                  Tiếp tục chọn thêm hoặc bấm để thanh toán ngay
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span className="font-mono-num text-base sm:text-lg font-extrabold tracking-tight">
                {formatVnd(totalAmount)}
              </span>
              <span className="material-symbols-outlined text-[20px]">arrow_forward</span>
            </div>
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
