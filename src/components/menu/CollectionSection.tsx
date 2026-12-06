import React from 'react';
import { Product } from '../../types';
import { formatVnd } from '../../data/dauData';
import { SafeImage } from '../SafeImage';

export interface CollectionSectionProps {
  seriesLabel: string;
  title: string;
  subtitle: string;
  description: string;
  coverImage: string;
  theme: 'forest' | 'beige';
  items: Product[];
  totalInCollection: number;
  disableOrdering?: boolean;
  onExploreCollection: () => void;
  onSelectProduct: (productId: string) => void;
  onQuickAdd: (product: Product) => void;
}

export const CollectionSection: React.FC<CollectionSectionProps> = ({
  seriesLabel,
  title,
  subtitle,
  description,
  coverImage,
  theme,
  items,
  totalInCollection,
  disableOrdering = false,
  onExploreCollection,
  onSelectProduct,
  onQuickAdd,
}) => {
  const isForest = theme === 'forest';

  const containerCls = isForest
    ? 'bg-[#2C4C35] text-[#FAF6EE] border-[#3E5C42]'
    : 'bg-[#F4EEE3] text-[#191310] border-[#D9D0C3]';

  const dividerCls = isForest ? 'divide-[#FAF6EE]/15' : 'divide-[#191310]/12';
  const borderCls = isForest ? 'border-[#FAF6EE]/15' : 'border-[#191310]/12';
  const mutedCls = isForest ? 'text-[#D6E9D6]/85' : 'text-[#564F47]';
  const priceCls = isForest ? 'text-[#E6C69F]' : 'text-[#2C4C35]';
  const btnCls = isForest
    ? 'border-[#E6C69F]/60 text-[#FAF6EE] hover:bg-[#E6C69F] hover:text-[#191310] hover:border-[#E6C69F]'
    : 'border-[#2C4C35]/40 text-[#2C4C35] hover:bg-[#2C4C35] hover:text-[#FAF6EE] hover:border-[#2C4C35]';
  const ctaCls = isForest
    ? 'bg-[#FAF6EE] text-[#1B2F21] hover:bg-[#E6C69F]'
    : 'bg-[#2C4C35] text-[#FAF6EE] hover:bg-[#1B2F21]';

  return (
    <article
      aria-label={`Bộ sưu tập ${title}`}
      className={`rounded-3xl border overflow-hidden transition-shadow duration-300 ${containerCls}`}
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
        {/* Left Concept Art Column — Full-Bleed Photorealistic Background + Editorial Serif Typography */}
        <div className="lg:col-span-5 relative min-h-[340px] sm:min-h-[400px] lg:min-h-full overflow-hidden group bg-[#1B2F21]">
          <SafeImage
            src={coverImage}
            alt={title}
            className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-700 ease-out"
            fallbackLabel={title}
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#120D0A]/90 via-[#120D0A]/40 to-black/15" />

          <div className="relative z-10 h-full min-h-[340px] sm:min-h-[400px] lg:min-h-full flex flex-col justify-end p-7 sm:p-9 space-y-3 text-[#FAF6EE]">
            <span className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[#E6C69F] block">
              {seriesLabel}
            </span>

            <h3 className="font-display italic font-bold text-3xl sm:text-4xl lg:text-[2.65rem] leading-[1.1] bg-gradient-to-r from-[#FFFDF9] via-[#FAF6EE] to-[#E6C69F] bg-clip-text text-transparent drop-shadow-[0_2px_12px_rgba(0,0,0,0.45)]">
              {title}
            </h3>

            <div className="border-t border-[#E6C69F]/35 pt-2.5">
              <p className="font-caveat text-xl sm:text-2xl text-[#E6C69F]">{subtitle}</p>
            </div>
          </div>
        </div>

        {/* Right Editorial Menu List Column */}
        <div className="lg:col-span-7 p-6 sm:p-9 lg:p-11 flex flex-col justify-between gap-7">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-4">
              <span className={`text-xs font-semibold uppercase tracking-[0.18em] ${mutedCls}`}>
                Danh sách tuyển chọn
              </span>
              <span className={`font-mono-num text-xs ${mutedCls}`}>
                {totalInCollection} món trong bộ sưu tập
              </span>
            </div>
            <p className={`font-prose text-sm leading-relaxed ${mutedCls}`}>{description}</p>
          </div>

          <ul className={`divide-y ${dividerCls} border-y ${borderCls}`}>
            {items.map((item) => {
              const hasDiscount =
                typeof item.originalPrice === 'number' && item.originalPrice > item.basePrice;
              return (
                <li
                  key={item.id}
                  onClick={() => onSelectProduct(item.id)}
                  className="py-4 sm:py-5 flex items-center justify-between gap-5 group/row cursor-pointer"
                >
                  <div className="flex items-center gap-4 min-w-0 flex-1 pr-2">
                    <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl overflow-hidden shrink-0 bg-black/10">
                      <SafeImage
                        src={item.image}
                        alt={item.name}
                        className="w-full h-full object-cover group-hover/row:scale-105 transition-transform duration-300"
                        fallbackLabel={item.name}
                      />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <h4 className="font-display font-bold text-base sm:text-lg leading-snug truncate group-hover/row:underline underline-offset-4">
                        {item.name}
                      </h4>
                      <p className={`text-xs leading-relaxed line-clamp-1 ${mutedCls}`}>
                        {item.shortDesc}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 sm:gap-5 shrink-0">
                    <div className="min-w-[84px] text-right">
                      <span
                        className={`font-mono-num text-sm sm:text-base font-bold whitespace-nowrap ${priceCls}`}
                      >
                        {formatVnd(item.basePrice)}
                      </span>
                      {hasDiscount && (
                        <span
                          className={`block font-mono-num text-[11px] line-through whitespace-nowrap ${mutedCls}`}
                        >
                          {formatVnd(item.originalPrice!)}
                        </span>
                      )}
                    </div>

                    {!disableOrdering && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onQuickAdd(item);
                        }}
                        aria-label={`Thêm ${item.name} vào giỏ`}
                        className={`min-h-[40px] px-4 rounded-full border text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${btnCls}`}
                      >
                        <span className="material-symbols-outlined text-[16px]">add</span>
                        <span className="hidden sm:inline">Thêm</span>
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="flex items-center justify-between gap-4 flex-wrap pt-1">
            <span className={`text-xs ${mutedCls}`}>
              Nhấn vào từng món để xem chi tiết hoặc bấm + Thêm để thêm nhanh vào giỏ
            </span>
            <button
              type="button"
              onClick={onExploreCollection}
              className={`min-h-[42px] px-6 py-2.5 rounded-full text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${ctaCls}`}
            >
              Xem bộ sưu tập →
            </button>
          </div>
        </div>
      </div>
    </article>
  );
};
