import React, { useRef } from 'react';
import { Product } from '../../types';
import { MenuRecommendationItem } from '../RecommendationSection';
import { ProductCardMinimal } from './ProductCardMinimal';

interface SmartRecommendationCarouselProps {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  items: MenuRecommendationItem[];
  loading?: boolean;
  disableOrdering?: boolean;
  badgeMode: 'bestseller' | 'match';
  actionLabel?: string;
  onActionClick?: () => void;
  onSelectProduct: (productId: string) => void;
  onQuickAdd: (product: Product) => void;
  onTrackClick?: (productId: string) => void;
}

export const SmartRecommendationCarousel: React.FC<SmartRecommendationCarouselProps> = ({
  eyebrow = 'Gợi ý thông minh',
  title,
  subtitle,
  items,
  loading = false,
  disableOrdering = false,
  badgeMode,
  actionLabel,
  onActionClick,
  onSelectProduct,
  onQuickAdd,
  onTrackClick,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const scrollHorizontal = (direction: 'left' | 'right') => {
    if (!scrollContainerRef.current) return;
    const step = 320;
    scrollContainerRef.current.scrollBy({
      left: direction === 'right' ? step : -step,
      behavior: 'smooth',
    });
  };

  const resolveBadgeLabel = (item: MenuRecommendationItem): string | null => {
    if (badgeMode === 'match') {
      if (typeof item.matchPercent === 'number') {
        return `Hợp gu ${item.matchPercent}%`;
      }
      return item.dynamicTag || null;
    }
    if (item.dynamicTag) return item.dynamicTag;
    if (item.product.isBestSeller) return 'Bestseller';
    if (item.product.isNewArrival) return 'Món mới';
    return null;
  };

  const handleCardSelect = (productId: string) => {
    onTrackClick?.(productId);
    onSelectProduct(productId);
  };

  const handleCardQuickAdd = (product: Product) => {
    onTrackClick?.(product.id);
    onQuickAdd(product);
  };

  return (
    <section aria-label={title} className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#DCD2C2] pb-5">
        <div className="space-y-1.5 max-w-2xl">
          <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[#2C4C35] block">
            {eyebrow}
          </span>
          <h2 className="font-display text-2xl sm:text-4xl font-bold text-[#191310] leading-tight">
            {title}
          </h2>
          {subtitle && (
            <p className="font-prose text-sm text-[#564F47] leading-relaxed">{subtitle}</p>
          )}
        </div>

        <div className="flex items-center gap-3 self-start sm:self-auto shrink-0">
          {!loading && items.length > 0 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => scrollHorizontal('left')}
                aria-label="Cuộn gợi ý sang trái"
                className="w-10 h-10 rounded-full border border-[#D9D0C3] bg-[#FFFDF9] text-[#191310] hover:border-[#2C4C35] hover:text-[#2C4C35] flex items-center justify-center transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">chevron_left</span>
              </button>
              <button
                type="button"
                onClick={() => scrollHorizontal('right')}
                aria-label="Cuộn gợi ý sang phải"
                className="w-10 h-10 rounded-full border border-[#D9D0C3] bg-[#FFFDF9] text-[#191310] hover:border-[#2C4C35] hover:text-[#2C4C35] flex items-center justify-center transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">chevron_right</span>
              </button>
            </div>
          )}

          {actionLabel && onActionClick && (
            <button
              type="button"
              onClick={onActionClick}
              className="text-xs sm:text-sm font-semibold text-[#2C4C35] hover:text-[#191310] hover:underline whitespace-nowrap cursor-pointer transition-colors"
            >
              {actionLabel}
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div
          className="flex gap-6 overflow-x-auto no-scrollbar pb-2"
          aria-busy="true"
          aria-label="Đang tải gợi ý thông minh"
        >
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="w-[260px] sm:w-[280px] lg:w-[calc((100%-4.5rem)/4)] shrink-0 rounded-2xl bg-[#FFFDF9] border border-[#D9D0C3]/70 overflow-hidden animate-pulse"
            >
              <div className="aspect-square bg-[#EFE7D8]" />
              <div className="p-4 space-y-2.5">
                <div className="h-3 w-24 rounded bg-[#EFE7D8]" />
                <div className="h-5 w-4/5 rounded bg-[#EFE7D8]" />
                <div className="h-3.5 w-full rounded bg-[#EFE7D8]" />
                <div className="h-4 w-20 rounded bg-[#EFE7D8] pt-2" />
              </div>
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl bg-[#FFFDF9] border border-[#D9D0C3] p-10 text-center space-y-2">
          <span className="material-symbols-outlined text-3xl text-[#C78B4E]">local_cafe</span>
          <p className="font-prose text-sm text-[#564F47]">
            Chưa có gợi ý phù hợp tại thời điểm này.
          </p>
        </div>
      ) : (
        <div
          ref={scrollContainerRef}
          className="flex gap-6 overflow-x-auto no-scrollbar snap-x snap-mandatory pb-3"
        >
          {items.slice(0, 5).map((item) => (
            <div
              key={item.product.id}
              className="w-[260px] sm:w-[280px] lg:w-[calc((100%-4.5rem)/4)] shrink-0 snap-start"
            >
              <ProductCardMinimal
                product={item.product}
                badgeLabel={resolveBadgeLabel(item)}
                reasonLine={item.reasonLine}
                disableOrdering={disableOrdering}
                onSelectProduct={handleCardSelect}
                onQuickAdd={handleCardQuickAdd}
              />
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
