import React, { useRef } from 'react';
import { Product } from '../types';
import { ProductCard } from './ProductCard';

export interface MenuRecommendationItem {
  product: Product;
  matchPercent?: number;
  dynamicTag?: string | null;
  reasonLine?: string;
}

interface RecommendationSectionProps {
  title: string;
  subtitle?: string;
  items: MenuRecommendationItem[];
  loading?: boolean;
  layout: 'horizontal' | 'grid';
  badgeMode: 'bestseller' | 'match' | 'explore';
  actionLabel?: string;
  onActionClick?: () => void;
  emptyMessage?: string;
  onSelectProduct: (productId: string) => void;
  onQuickAdd: (product: Product) => void;
  onTrackClick?: (productId: string) => void;
}

export const RecommendationSection: React.FC<RecommendationSectionProps> = ({
  title,
  subtitle,
  items,
  loading = false,
  layout,
  badgeMode,
  actionLabel,
  onActionClick,
  emptyMessage = 'Chưa có gợi ý phù hợp tại thời điểm này.',
  onSelectProduct,
  onQuickAdd,
  onTrackClick,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const handleCardSelect = (productId: string) => {
    onTrackClick?.(productId);
    onSelectProduct(productId);
  };

  const handleCardQuickAdd = (product: Product) => {
    onTrackClick?.(product.id);
    onQuickAdd(product);
  };

  const scrollHorizontal = (direction: 'left' | 'right') => {
    if (!scrollContainerRef.current) return;
    const step = 340;
    scrollContainerRef.current.scrollBy({
      left: direction === 'right' ? step : -step,
      behavior: 'smooth',
    });
  };

  const resolveBadgeLabel = (item: MenuRecommendationItem): string | null => {
    if (badgeMode === 'bestseller') {
      return 'Bestseller';
    }
    if (badgeMode === 'match') {
      if (typeof item.matchPercent === 'number') {
        return `Hợp gu ${item.matchPercent}%`;
      }
      return item.dynamicTag || 'Hợp gu bạn';
    }
    if (item.dynamicTag && item.dynamicTag.toLowerCase().includes('hợp gu')) {
      return typeof item.matchPercent === 'number'
        ? `Hợp gu ${item.matchPercent}%`
        : item.dynamicTag;
    }
    return 'Khám phá mới';
  };

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
        <div className="space-y-1">
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#191310] leading-tight">
            {title}
          </h2>
          {subtitle && (
            <p className="font-prose text-sm text-on-surface-variant">{subtitle}</p>
          )}
        </div>

        <div className="flex items-center gap-3 self-start sm:self-auto">
          {layout === 'horizontal' && !loading && items.length > 0 && (
            <div className="hidden sm:flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => scrollHorizontal('left')}
                aria-label="Cuộn sang trái"
                className="w-9 h-9 rounded-full border border-outline-variant/60 bg-surface-container-lowest text-espresso hover:border-[#2c4c35] hover:text-[#2c4c35] flex items-center justify-center transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">chevron_left</span>
              </button>
              <button
                type="button"
                onClick={() => scrollHorizontal('right')}
                aria-label="Cuộn sang phải"
                className="w-9 h-9 rounded-full border border-outline-variant/60 bg-surface-container-lowest text-espresso hover:border-[#2c4c35] hover:text-[#2c4c35] flex items-center justify-center transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">chevron_right</span>
              </button>
            </div>
          )}

          {actionLabel && onActionClick && (
            <button
              type="button"
              onClick={onActionClick}
              className="text-sm font-semibold text-[#2c4c35] hover:text-[#191310] hover:underline whitespace-nowrap cursor-pointer transition-colors"
            >
              {actionLabel}
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div
          className={
            layout === 'horizontal'
              ? 'flex gap-5 overflow-x-auto no-scrollbar pb-2'
              : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6'
          }
          aria-busy="true"
          aria-label="Đang tải gợi ý thực đơn"
        >
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className={`bg-surface-container-lowest rounded-[1.5rem] p-3.5 border border-outline-variant/35 animate-pulse space-y-3 ${
                layout === 'horizontal'
                  ? 'min-w-[270px] sm:min-w-[295px] lg:flex-1 shrink-0'
                  : ''
              }`}
            >
              <div className="aspect-[4/3] rounded-2xl bg-surface-container-low" />
              <div className="space-y-2 px-1">
                <div className="h-3 w-24 rounded bg-surface-container-low" />
                <div className="h-5 w-4/5 rounded bg-surface-container-low" />
                <div className="h-3.5 w-full rounded bg-surface-container-low" />
                <div className="pt-3 flex items-center justify-between">
                  <div className="h-4 w-20 rounded bg-surface-container-low" />
                  <div className="h-7 w-24 rounded-full bg-surface-container-low" />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-3xl bg-surface-container-lowest border border-outline-variant/40 p-10 text-center space-y-2">
          <span className="material-symbols-outlined text-3xl text-[#c78b4e]">local_cafe</span>
          <p className="font-prose text-sm text-on-surface-variant">{emptyMessage}</p>
        </div>
      ) : layout === 'horizontal' ? (
        <div
          ref={scrollContainerRef}
          className="flex gap-5 overflow-x-auto no-scrollbar snap-x snap-mandatory pb-2"
        >
          {items.slice(0, 4).map((item) => (
            <div
              key={item.product.id}
              className="min-w-[270px] sm:min-w-[295px] lg:min-w-0 lg:flex-1 shrink-0 snap-start"
            >
              <ProductCard
                product={item.product}
                compact
                badgeLabelOverride={resolveBadgeLabel(item)}
                matchPercent={item.matchPercent}
                reasonLine={badgeMode === 'bestseller' ? undefined : item.reasonLine}
                onSelectProduct={handleCardSelect}
                onQuickAdd={handleCardQuickAdd}
              />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {items.slice(0, 4).map((item) => (
            <ProductCard
              key={item.product.id}
              product={item.product}
              compact
              badgeLabelOverride={resolveBadgeLabel(item)}
              matchPercent={item.matchPercent}
              reasonLine={item.reasonLine}
              onSelectProduct={handleCardSelect}
              onQuickAdd={handleCardQuickAdd}
            />
          ))}
        </div>
      )}
    </section>
  );
};
