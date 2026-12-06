import React from 'react';
import { Clock, ShoppingBag } from 'lucide-react';
import { Product } from '../../types';
import { formatVnd } from '../../data/dauData';
import { SafeImage } from '../SafeImage';

interface RecentlyViewedProps {
  items: Product[];
  loading: boolean;
  disableOrdering?: boolean;
  onSelectProduct: (productId: string) => void;
  onQuickAdd: (product: Product) => void;
  onBrowseMenu: () => void;
}

export const RecentlyViewed: React.FC<RecentlyViewedProps> = ({
  items,
  loading,
  disableOrdering = false,
  onSelectProduct,
  onQuickAdd,
  onBrowseMenu,
}) => {
  return (
    <section aria-label="Bạn đã xem gần đây" className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-2xl bg-espresso/8 text-espresso flex items-center justify-center">
            <Clock className="w-4 h-4" />
          </div>
          <div>
            <h2 className="font-display text-2xl font-bold text-espresso">
              Bạn đã xem gần đây
            </h2>
            <p className="text-xs text-on-surface-variant">
              Tối đa 5 thức uống & bánh bạn vừa ghé thăm gần nhất
            </p>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="flex gap-5 overflow-x-auto pb-2">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="min-w-[235px] sm:min-w-[250px] rounded-2xl bg-surface-container-lowest border border-outline-variant/40 p-3 animate-pulse shrink-0"
            >
              <div className="aspect-[4/3] rounded-xl bg-[#e8dfd1] mb-3" />
              <div className="h-4 w-3/4 rounded bg-[#e8dfd1] mb-2" />
              <div className="h-4 w-1/3 rounded bg-[#e8dfd1]" />
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl bg-[#f5efe4]/80 border border-outline-variant/45 px-6 py-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <p className="text-sm text-on-surface-variant">
            Bạn chưa xem món nào trong phiên này. Khám phá thực đơn để DAU Tea ghi nhớ hương vị bạn quan tâm.
          </p>
          <button
            type="button"
            onClick={onBrowseMenu}
            className="min-h-[40px] px-4 py-2 rounded-full border border-[#2c4c35]/30 text-[#2c4c35] text-xs font-semibold hover:bg-[#2c4c35] hover:text-[#faf6ee] transition-colors cursor-pointer shrink-0"
          >
            Khám phá thực đơn
          </button>
        </div>
      ) : (
        <div className="flex gap-5 overflow-x-auto pb-3 snap-x snap-mandatory">
          {items.map((product) => (
            <article
              key={product.id}
              onClick={() => onSelectProduct(product.id)}
              className="group min-w-[235px] sm:min-w-[255px] max-w-[265px] snap-start shrink-0 rounded-2xl bg-surface-container-lowest border border-outline-variant/45 p-3 hover:-translate-y-0.5 hover:shadow-[0_10px_26px_rgba(25,19,16,0.07)] transition-all duration-300 cursor-pointer flex flex-col"
            >
              <div className="relative overflow-hidden rounded-xl bg-surface-container-low aspect-[4/3] mb-3">
                <SafeImage
                  src={product.image}
                  alt={product.name}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                />
              </div>
              <p className="font-editorial italic text-xs text-secondary truncate">
                {product.subCategory || product.categoryLabel}
              </p>
              <h3 className="font-display font-bold text-base text-on-surface leading-snug line-clamp-1 group-hover:text-[#2c4c35] transition-colors mt-0.5">
                {product.name}
              </h3>

              <div className="mt-auto pt-3 flex items-center justify-between gap-2">
                <span className="font-mono-num text-sm font-semibold text-espresso">
                  {formatVnd(product.basePrice)}
                </span>
                {!disableOrdering && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onQuickAdd(product);
                    }}
                    aria-label={`Thêm ${product.name} vào giỏ`}
                    className="min-h-[36px] px-3 py-1.5 rounded-full bg-[#f5efe4] text-espresso hover:bg-[#2c4c35] hover:text-[#faf6ee] text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <ShoppingBag className="w-3.5 h-3.5" />
                    <span>Thêm</span>
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
};
