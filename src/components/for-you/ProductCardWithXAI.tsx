import React, { useEffect, useRef, useState } from 'react';
import {
  HelpCircle,
  History,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { Product, XaiReason, XaiReasonType } from '../../types';
import { formatVnd } from '../../data/dauData';
import { SafeImage } from '../SafeImage';

interface ProductCardWithXAIProps {
  product: Product;
  matchPercent: number;
  reasons: XaiReason[];
  disableOrdering?: boolean;
  onSelectProduct: (productId: string) => void;
  onQuickAdd: (product: Product) => void;
}

const REASON_ICON_MAP: Record<
  XaiReasonType,
  { Icon: React.ComponentType<{ className?: string }>; badgeClass: string }
> = {
  history: {
    Icon: History,
    badgeClass: 'bg-[#3d281e]/10 text-[#3d281e]',
  },
  content: {
    Icon: SlidersHorizontal,
    badgeClass: 'bg-[#2c4c35]/12 text-[#2c4c35]',
  },
  collab: {
    Icon: Users,
    badgeClass: 'bg-[#c78b4e]/18 text-[#7a4b1c]',
  },
  bestseller: {
    Icon: TrendingUp,
    badgeClass: 'bg-[#9e3328]/12 text-[#9e3328]',
  },
};

export const ProductCardWithXAI: React.FC<ProductCardWithXAIProps> = ({
  product,
  matchPercent,
  reasons,
  disableOrdering = false,
  onSelectProduct,
  onQuickAdd,
}) => {
  const [popoverOpen, setPopoverOpen] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!popoverOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (cardRef.current && !cardRef.current.contains(e.target as Node)) {
        setPopoverOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPopoverOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [popoverOpen]);

  return (
    <article
      ref={cardRef}
      onClick={() => onSelectProduct(product.id)}
      className="group relative bg-surface-container-lowest rounded-[1.5rem] p-3.5 hover:-translate-y-0.5 hover:shadow-[0_14px_34px_rgba(25,19,16,0.08)] border border-outline-variant/45 transition-all duration-300 flex flex-col cursor-pointer"
    >
      {/* Image Wrapper (overflow-hidden kept strictly inside image box so XAI popover is never clipped) */}
      <div className="relative mb-3.5">
        <div className="relative overflow-hidden rounded-2xl bg-[#F4EEE3] aspect-[4/3]">
          <SafeImage
            src={product.image}
            alt={product.name}
            fallbackLabel={product.name}
            loading="lazy"
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          />
          <span className="absolute top-3 left-3 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#2c4c35]/95 backdrop-blur-sm text-[#faf6ee] text-[11px] font-semibold font-mono-num shadow-sm">
            <Sparkles className="w-3 h-3 text-[#e8b97e]" />
            Hợp gu {matchPercent}%
          </span>
        </div>

        {/* Nút "Tại sao?" minh bạch hóa thuật toán (XAI) */}
        <button
          type="button"
          aria-expanded={popoverOpen}
          aria-label={`Xem lý do gợi ý món ${product.name}`}
          onClick={(e) => {
            e.stopPropagation();
            setPopoverOpen((prev) => !prev);
          }}
          className={`absolute top-3 right-3 z-20 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-semibold transition-all cursor-pointer shadow-sm border ${
            popoverOpen
              ? 'bg-[#3d281e] text-[#faf6ee] border-[#3d281e]'
              : 'bg-[#faf6ee]/95 backdrop-blur-sm text-espresso border-[#3d281e]/15 hover:bg-[#3d281e] hover:text-[#faf6ee]'
          }`}
        >
          <HelpCircle className="w-3.5 h-3.5" />
          <span>Tại sao?</span>
        </button>

        {/* XAI Explanation Popover */}
        {popoverOpen && (
          <div
            role="dialog"
            aria-label="Giải thích lý do gợi ý"
            onClick={(e) => e.stopPropagation()}
            className="absolute top-13 right-2 left-2 z-30 rounded-2xl bg-[#faf6ee] border border-[#3d281e]/20 shadow-[0_18px_40px_rgba(25,19,16,0.18)] p-3.5 text-left"
          >
            <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-outline-variant/45">
              <span className="text-xs font-bold uppercase tracking-wider text-[#2c4c35]">
                Lý do DAU gợi ý
              </span>
              <button
                type="button"
                aria-label="Đóng giải thích"
                onClick={() => setPopoverOpen(false)}
                className="w-6 h-6 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-espresso/10 hover:text-espresso cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <ul className="space-y-2">
              {reasons.map((reason, idx) => {
                const { Icon, badgeClass } =
                  REASON_ICON_MAP[reason.type] || REASON_ICON_MAP.content;
                return (
                  <li key={`${reason.type}-${idx}`} className="flex items-start gap-2.5">
                    <span
                      className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${badgeClass}`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </span>
                    <span className="text-xs text-espresso leading-relaxed">
                      {reason.text}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>

      {/* Product Info */}
      <div className="flex-1 flex flex-col px-1">
        <p className="font-editorial italic text-xs text-secondary truncate mb-0.5">
          {product.subCategory || product.categoryLabel}
        </p>

        <h3 className="font-display font-bold text-on-surface text-lg leading-snug group-hover:text-[#2c4c35] transition-colors line-clamp-2">
          {product.name}
        </h3>

        {reasons[0] && (
          <p className="mt-2 text-xs text-on-surface-variant leading-relaxed line-clamp-2">
            {reasons[0].text}
          </p>
        )}

        <div className="mt-auto pt-4 flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-1.5 min-w-0">
            <span className="font-mono-num font-semibold text-espresso text-base">
              {formatVnd(product.basePrice)}
            </span>
            {product.originalPrice && product.originalPrice > product.basePrice && (
              <span className="font-mono-num text-xs text-outline line-through">
                {formatVnd(product.originalPrice)}
              </span>
            )}
          </div>

          {!disableOrdering && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onQuickAdd(product);
              }}
              className="min-h-[40px] px-3.5 py-2 rounded-full bg-[#2c4c35] text-[#faf6ee] hover:bg-[#233d2a] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 shadow-xs"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>Thêm vào giỏ</span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
};
