import React, { useRef } from 'react';
import { Product } from '../../types';
import { ProductCard } from '../ProductCard';

interface RecommendationShelfProps {
  title: string;
  subtitle: string;
  items: Product[];
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  error?: string | null;
  disableOrdering: boolean;
  onLoadMore: () => void;
  onSelectProduct: (productId: string) => void;
  onQuickAdd: (product: Product) => void;
}

export const RecommendationShelf: React.FC<RecommendationShelfProps> = ({
  title,
  subtitle,
  items,
  loading,
  loadingMore,
  hasMore,
  error,
  disableOrdering,
  onLoadMore,
  onSelectProduct,
  onQuickAdd,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);

  const scroll = (direction: 'left' | 'right') => {
    scrollRef.current?.scrollBy({
      left: direction === 'right' ? 320 : -320,
      behavior: 'smooth',
    });
  };

  return (
    <section className="space-y-4">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-espresso">{title}</h2>
          <p className="mt-1 text-sm text-on-surface-variant">{subtitle}</p>
        </div>
        <div className="hidden sm:flex shrink-0 gap-1.5">
          <button
            type="button"
            onClick={() => scroll('left')}
            aria-label={`Cuộn ${title} sang trái`}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-outline-variant/60 bg-white text-espresso hover:border-[#2c4c35] cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">chevron_left</span>
          </button>
          <button
            type="button"
            onClick={() => scroll('right')}
            aria-label={`Cuộn ${title} sang phải`}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-outline-variant/60 bg-white text-espresso hover:border-[#2c4c35] cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">chevron_right</span>
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-xs text-red-700">
          {error}
        </p>
      )}

      <div
        ref={scrollRef}
        className="flex gap-4 overflow-x-auto no-scrollbar snap-x snap-mandatory pb-3"
        aria-busy={loading}
      >
        {loading && items.length === 0
          ? [0, 1, 2, 3].map((item) => (
              <div
                key={item}
                className="min-w-[245px] sm:min-w-[270px] snap-start animate-pulse rounded-3xl border border-outline-variant/35 bg-white p-3.5"
              >
                <div className="aspect-[4/3] rounded-2xl bg-surface-container-low" />
                <div className="mt-4 h-4 w-3/4 rounded bg-surface-container-low" />
                <div className="mt-2 h-3 w-full rounded bg-surface-container-low" />
              </div>
            ))
          : items.length === 0
          ? (
            <p className="w-full rounded-2xl bg-white px-5 py-6 text-sm text-on-surface-variant">
              Hiện chưa có món phù hợp hoặc sản phẩm đang tạm hết hàng.
            </p>
          )
          : items.map((product) => (
              <div
                key={product.id}
                className="min-w-[245px] max-w-[280px] sm:min-w-[270px] sm:max-w-[300px] shrink-0 snap-start"
              >
                <ProductCard
                  product={product}
                  compact
                  disableOrdering={disableOrdering}
                  onSelectProduct={onSelectProduct}
                  onQuickAdd={onQuickAdd}
                />
              </div>
            ))}
      </div>

      {hasMore && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={onLoadMore}
            disabled={loadingMore}
            className="rounded-full border border-[#2c4c35]/30 bg-white px-5 py-2.5 text-xs font-bold text-[#2c4c35] hover:border-[#2c4c35] disabled:opacity-60 cursor-pointer"
          >
            {loadingMore ? 'Đang tải thêm...' : 'Xem thêm'}
          </button>
        </div>
      )}
    </section>
  );
};
