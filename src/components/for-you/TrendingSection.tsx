import React from 'react';
import { Flame, ShoppingBag } from 'lucide-react';
import { Product, TrendingProductItem } from '../../types';
import { formatVnd } from '../../data/dauData';
import { SafeImage } from '../SafeImage';

interface TrendingSectionProps {
  items: TrendingProductItem[];
  loading: boolean;
  disableOrdering?: boolean;
  onSelectProduct: (productId: string) => void;
  onQuickAdd: (product: Product) => void;
}

export const TrendingSection: React.FC<TrendingSectionProps> = ({
  items,
  loading,
  disableOrdering = false,
  onSelectProduct,
  onQuickAdd,
}) => {
  return (
    <section aria-label="Mọi người đang uống gì hôm nay?" className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[#9e3328]/10 text-[#9e3328] flex items-center justify-center shrink-0">
            <Flame className="w-5 h-5" />
          </div>
          <div>
            <span className="text-xs font-semibold uppercase tracking-[0.18em] text-[#9e3328]">
              Xu hướng 24 giờ qua
            </span>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-espresso">
              Mọi người đang uống gì hôm nay?
            </h2>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="rounded-[1.5rem] bg-surface-container-lowest border border-outline-variant/40 p-3.5 animate-pulse"
            >
              <div className="aspect-[4/3] rounded-2xl bg-[#e8dfd1] mb-3.5" />
              <div className="h-4 w-2/3 rounded bg-[#e8dfd1] mb-2" />
              <div className="h-4 w-1/2 rounded bg-[#e8dfd1]" />
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl bg-[#f5efe4] border border-outline-variant/45 p-6 text-center text-sm text-on-surface-variant">
          Chưa ghi nhận dữ liệu xu hướng hôm nay.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {items.map((item) => {
            const { product, purchaseCount24h, isFallback } = item;
            return (
              <article
                key={product.id}
                onClick={() => onSelectProduct(product.id)}
                className="group bg-surface-container-lowest rounded-[1.5rem] p-3.5 hover:-translate-y-0.5 hover:shadow-[0_14px_34px_rgba(25,19,16,0.08)] border border-outline-variant/45 transition-all duration-300 flex flex-col cursor-pointer"
              >
                <div className="relative overflow-hidden rounded-2xl bg-surface-container-low aspect-[4/3] mb-3.5">
                  <SafeImage
                    src={product.image}
                    alt={product.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                  <span className="absolute top-3 left-3 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#3d281e]/92 backdrop-blur-sm text-[#faf6ee] text-[11px] font-semibold shadow-sm">
                    <Flame className="w-3 h-3 text-[#e8b97e]" />
                    Trending 24h
                  </span>
                </div>

                <div className="flex-1 flex flex-col px-1">
                  <p className="font-editorial italic text-xs text-secondary truncate mb-0.5">
                    {product.subCategory || product.categoryLabel}
                  </p>
                  <h3 className="font-display font-bold text-on-surface text-lg leading-snug group-hover:text-[#2c4c35] transition-colors line-clamp-2">
                    {product.name}
                  </h3>
                  <p className="text-xs text-on-surface-variant mt-1.5 line-clamp-2">
                    {!isFallback && purchaseCount24h > 0
                      ? `${purchaseCount24h} lượt đặt trong 24 giờ qua`
                      : product.shortDesc}
                  </p>

                  <div className="mt-auto pt-4 flex items-center justify-between gap-2">
                    <span className="font-mono-num font-semibold text-espresso text-base">
                      {formatVnd(product.basePrice)}
                    </span>
                    {!disableOrdering && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onQuickAdd(product);
                        }}
                        className="min-h-[40px] px-3.5 py-2 rounded-full bg-[#f5efe4] text-espresso hover:bg-[#2c4c35] hover:text-[#faf6ee] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                      >
                        <ShoppingBag className="w-3.5 h-3.5" />
                        <span>Thêm vào giỏ</span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
