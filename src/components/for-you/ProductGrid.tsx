import React from 'react';
import { AlertCircle, ChevronDown, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import { ForYouRecommendationItem, Product } from '../../types';
import { ProductCardWithXAI } from './ProductCardWithXAI';

interface ProductGridProps {
  items: ForYouRecommendationItem[];
  totalCount: number;
  loading: boolean;
  loadingMore?: boolean;
  error: string | null;
  hasMore: boolean;
  disableOrdering?: boolean;
  onRetry: () => void;
  onLoadMore: () => void;
  onSelectProduct: (productId: string) => void;
  onQuickAdd: (product: Product) => void;
}

export const ProductGrid: React.FC<ProductGridProps> = ({
  items,
  totalCount,
  loading,
  loadingMore = false,
  error,
  hasMore,
  disableOrdering = false,
  onRetry,
  onLoadMore,
  onSelectProduct,
  onQuickAdd,
}) => {
  return (
    <section aria-label="Có thể bạn sẽ thích" className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <span className="text-xs font-semibold uppercase tracking-[0.18em] text-[#2c4c35] inline-flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#c78b4e]" />
            Đề xuất cá nhân hóa
          </span>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-espresso mt-1">
            Có thể bạn sẽ thích{' '}
            <span className="font-mono-num text-lg sm:text-xl font-medium text-on-surface-variant">
              ({totalCount || items.length})
            </span>
          </h2>
        </div>
        <p className="text-xs sm:text-sm text-on-surface-variant">
          Nhấn vào nút <strong className="text-espresso">“Tại sao?”</strong> trên từng thẻ để xem lý do thuật toán chọn món.
        </p>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div
              key={idx}
              className="rounded-[1.5rem] bg-surface-container-lowest border border-outline-variant/40 p-3.5 animate-pulse"
            >
              <div className="aspect-[4/3] rounded-2xl bg-[#e8dfd1] mb-4" />
              <div className="h-3 w-20 rounded bg-[#e8dfd1] mb-2" />
              <div className="h-5 w-3/4 rounded bg-[#e8dfd1] mb-2" />
              <div className="h-4 w-full rounded bg-[#e8dfd1]/80 mb-5" />
              <div className="flex items-center justify-between pt-2">
                <div className="h-5 w-20 rounded bg-[#e8dfd1]" />
                <div className="h-9 w-28 rounded-full bg-[#e8dfd1]" />
              </div>
            </div>
          ))}
        </div>
      ) : error && items.length === 0 ? (
        <div className="rounded-3xl bg-[#f5efe4] border border-outline-variant/50 p-8 text-center">
          <AlertCircle className="w-8 h-8 text-[#9e3328] mx-auto mb-3" />
          <p className="text-sm font-medium text-espresso mb-4">{error}</p>
          <button
            type="button"
            onClick={onRetry}
            className="min-h-[42px] px-5 py-2 rounded-full bg-[#2c4c35] text-[#faf6ee] text-sm font-semibold inline-flex items-center gap-2 hover:bg-[#233d2a] cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            Thử tải lại
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-3xl bg-[#f5efe4] border border-outline-variant/50 p-10 text-center">
          <p className="font-display text-lg font-bold text-espresso mb-1">
            Chưa có gợi ý phù hợp lúc này
          </p>
          <p className="text-sm text-on-surface-variant">
            Hãy thử điều chỉnh thanh trượt khẩu vị phía trên để khám phá thêm các thức uống mới.
          </p>
        </div>
      ) : (
        <>
          <div>
            <h3 className="font-display text-xl font-bold text-espresso mb-4">
              Món hợp gu nhất
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {items.slice(0, 4).map((item) => (
                <ProductCardWithXAI
                  key={item.product.id}
                  product={item.product}
                  matchPercent={item.matchPercent}
                  reasons={item.reasons}
                  disableOrdering={disableOrdering}
                  onSelectProduct={onSelectProduct}
                  onQuickAdd={onQuickAdd}
                />
              ))}
            </div>
          </div>

          {items.length > 4 && (
            <div>
              <h3 className="font-display text-xl font-bold text-espresso mb-4">
                Khám phá thêm
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                {items.slice(4).map((item) => (
                  <ProductCardWithXAI
                    key={item.product.id}
                    product={item.product}
                    matchPercent={item.matchPercent}
                    reasons={item.reasons}
                    disableOrdering={disableOrdering}
                    onSelectProduct={onSelectProduct}
                    onQuickAdd={onQuickAdd}
                  />
                ))}
              </div>
            </div>
          )}

          {hasMore && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                disabled={loadingMore}
                onClick={onLoadMore}
                className="min-h-[44px] px-6 py-2.5 rounded-full border border-[#2c4c35]/30 bg-[#faf6ee] text-[#2c4c35] hover:bg-[#2c4c35] hover:text-[#faf6ee] text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
              >
                {loadingMore ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Đang tải thêm món...
                  </>
                ) : (
                  <>
                    <span>Xem thêm gợi ý</span>
                    <ChevronDown className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
};
