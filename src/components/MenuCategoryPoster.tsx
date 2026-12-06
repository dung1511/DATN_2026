import React from 'react';
import { Product, ProductCategory } from '../types';
import { formatVnd } from '../data/dauData';
import { SafeImage } from './SafeImage';
import { DoodleInkTone, DoodleOverlay, DoodleVariant } from './DoodleOverlay';

export type PosterTheme = 'moss' | 'paper-crimson' | 'sunlit-beige' | 'espresso-oak';

export interface MenuCategoryPosterProps {
  id: ProductCategory;
  seriesLabel: string;
  title: string;
  handwrittenNote: string;
  description: string;
  featuredProducts: Product[];
  theme: PosterTheme;
  doodleVariant: DoodleVariant;
  productCount: number;
  disableOrdering?: boolean;
  onSelectCategory: (category: ProductCategory) => void;
  onInspectProduct: (productId: string) => void;
  onQuickAdd: (product: Product) => void;
}

const POSTER_THEMES: Record<
  PosterTheme,
  {
    surface: string;
    seriesText: string;
    titleText: string;
    scriptText: string;
    bodyText: string;
    metaText: string;
    priceText: string;
    cardRing: string;
    divider: string;
    ctaButton: string;
    quickAddBtn: string;
    inkTone: DoodleInkTone;
    shadowTone: string;
  }
> = {
  moss: {
    surface: 'bg-moss-editorial border border-[#3E5C42]',
    seriesText: 'text-[#D6E9D6]/85',
    titleText: 'text-[#FAF6EE]',
    scriptText: 'text-[#E6C69F]',
    bodyText: 'text-[#E1EBDD]/85',
    metaText: 'text-[#B4D1B5]',
    priceText: 'text-[#E6C69F]',
    cardRing: 'ring-1 ring-[#FAF6EE]/18',
    divider: 'border-[#FAF6EE]/15',
    ctaButton:
      'border-[#E6C69F]/70 text-[#FAF6EE] hover:bg-[#FAF6EE] hover:text-[#1B2F21]',
    quickAddBtn:
      'border-[#FAF6EE]/40 text-[#FAF6EE] hover:bg-[#E6C69F] hover:text-[#191310] hover:border-[#E6C69F]',
    inkTone: 'cream',
    shadowTone: 'shadow-[0_24px_48px_rgba(9,18,11,0.55)]',
  },
  'paper-crimson': {
    surface: 'bg-coffee-grain-paper border border-[#DDD3C3]',
    seriesText: 'text-[#9E2A2B]',
    titleText: 'text-[#191310]',
    scriptText: 'text-[#9E2A2B]',
    bodyText: 'text-[#4B4239]',
    metaText: 'text-[#6D655B]',
    priceText: 'text-[#9E2A2B]',
    cardRing: 'ring-1 ring-[#191310]/12',
    divider: 'border-[#191310]/12',
    ctaButton:
      'border-[#191310] text-[#191310] hover:bg-[#9E2A2B] hover:border-[#9E2A2B] hover:text-[#FAF6EE]',
    quickAddBtn:
      'border-[#191310]/35 text-[#191310] hover:bg-[#191310] hover:text-[#FAF6EE]',
    inkTone: 'crimson',
    shadowTone: 'shadow-[0_24px_44px_rgba(38,26,18,0.22)]',
  },
  'sunlit-beige': {
    surface: 'bg-artisan-tea-pattern border border-[#D8CEBC]',
    seriesText: 'text-[#2C4C35]',
    titleText: 'text-[#191310]',
    scriptText: 'text-[#9E2A2B]',
    bodyText: 'text-[#4A433A]',
    metaText: 'text-[#2C4C35]/85',
    priceText: 'text-[#2C4C35]',
    cardRing: 'ring-1 ring-[#2C4C35]/15',
    divider: 'border-[#2C4C35]/15',
    ctaButton:
      'border-[#2C4C35] text-[#2C4C35] hover:bg-[#2C4C35] hover:text-[#FAF6EE]',
    quickAddBtn:
      'border-[#2C4C35]/35 text-[#2C4C35] hover:bg-[#2C4C35] hover:text-[#FAF6EE]',
    inkTone: 'crimson',
    shadowTone: 'shadow-[0_24px_44px_rgba(44,76,53,0.2)]',
  },
  'espresso-oak': {
    surface:
      'bg-[#2A1D16] bg-[radial-gradient(circle_at_15%_15%,rgba(199,139,78,0.18),transparent_55%)] border border-[#4D372A]',
    seriesText: 'text-[#E6C69F]',
    titleText: 'text-[#FAF6EE]',
    scriptText: 'text-[#D4A039]',
    bodyText: 'text-[#E3D6C3]/90',
    metaText: 'text-[#C78B4E]',
    priceText: 'text-[#E6C69F]',
    cardRing: 'ring-1 ring-[#E6C69F]/20',
    divider: 'border-[#FAF6EE]/15',
    ctaButton:
      'border-[#E6C69F]/70 text-[#FAF6EE] hover:bg-[#C78B4E] hover:border-[#C78B4E] hover:text-[#191310]',
    quickAddBtn:
      'border-[#E6C69F]/40 text-[#FAF6EE] hover:bg-[#E6C69F] hover:text-[#191310]',
    inkTone: 'cream',
    shadowTone: 'shadow-[0_24px_48px_rgba(12,7,5,0.6)]',
  },
};

export const MenuCategoryPoster: React.FC<MenuCategoryPosterProps> = ({
  id,
  seriesLabel,
  title,
  handwrittenNote,
  description,
  featuredProducts,
  theme,
  doodleVariant,
  productCount,
  disableOrdering = false,
  onSelectCategory,
  onInspectProduct,
  onQuickAdd,
}) => {
  const t = POSTER_THEMES[theme];
  const showcaseItems = featuredProducts.slice(0, 3);

  return (
    <article
      aria-label={`Poster danh mục ${title}`}
      className={`relative rounded-[2rem] overflow-hidden px-6 py-10 sm:px-10 sm:py-14 lg:px-14 lg:py-16 transition-shadow duration-300 ${t.surface}`}
    >
      {/* Hand-drawn SVG Editorial Doodles */}
      <DoodleOverlay
        variant={doodleVariant}
        inkTone={t.inkTone}
        primaryCallout={handwrittenNote}
      />

      <div className="relative z-10 space-y-10">
        {/* Editorial Magazine Masthead */}
        <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b pb-7 border-current/0">
          <div className="space-y-2 max-w-2xl">
            <div className="flex items-baseline gap-3 flex-wrap">
              <span
                className={`text-xs font-semibold uppercase tracking-[0.26em] ${t.seriesText}`}
              >
                {seriesLabel}
              </span>
              <span aria-hidden="true" className={`text-xs ${t.metaText}`}>
                ·
              </span>
              <span className={`font-caveat text-xl sm:text-2xl ${t.scriptText}`}>
                {handwrittenNote}
              </span>
            </div>

            <h2
              className={`font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight leading-[1.04] italic ${t.titleText}`}
            >
              {title}
            </h2>

            <p className={`font-prose text-sm sm:text-base leading-relaxed pt-1 ${t.bodyText}`}>
              {description}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row lg:flex-col lg:items-end gap-3 shrink-0">
            <span className={`font-mono-num text-xs tracking-wide ${t.metaText}`}>
              {productCount} lựa chọn thủ công
            </span>
            <button
              type="button"
              onClick={() => onSelectCategory(id)}
              className={`inline-flex items-center justify-center gap-2.5 px-6 py-2.5 rounded-full border text-xs sm:text-sm font-semibold tracking-wide transition-colors cursor-pointer whitespace-nowrap ${t.ctaButton}`}
            >
              <span>Khám phá bộ sưu tập</span>
              <span aria-hidden="true">→</span>
            </button>
          </div>
        </header>

        {/* Featured Cutout-Style Elevated Drink / Product Composition */}
        {showcaseItems.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 lg:gap-10 items-end">
            {showcaseItems.map((item, idx) => {
              const isCenterFeature = idx === 1;
              return (
                <div
                  key={item.id}
                  className={`group flex flex-col ${
                    isCenterFeature ? 'md:-translate-y-4' : ''
                  }`}
                >
                  {/* Studio Photorealistic Frame with Natural Grounded Shadow */}
                  <div
                    onClick={() => onInspectProduct(item.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onInspectProduct(item.id);
                      }
                    }}
                    className={`relative mx-auto w-full max-w-[300px] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C78B4E] ${
                      idx === 0
                        ? 'rounded-t-[7.5rem] rounded-b-[1.5rem]'
                        : idx === 1
                        ? 'rounded-[2rem]'
                        : 'rounded-t-[1.75rem] rounded-b-[6rem]'
                    } overflow-hidden aspect-[4/5] ${t.cardRing} ${t.shadowTone}`}
                  >
                    <SafeImage
                      src={item.image}
                      alt={item.name}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 ease-out"
                      fallbackLabel={item.name}
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-transparent opacity-60 group-hover:opacity-40 transition-opacity" />
                  </div>

                  {/* Editorial Margin Annotation Directly Beside/Below the Glass */}
                  <div
                    className={`mt-5 pt-3 border-t ${t.divider} flex items-start justify-between gap-3`}
                  >
                    <button
                      type="button"
                      onClick={() => onInspectProduct(item.id)}
                      className="text-left space-y-1 min-w-0 cursor-pointer group/text"
                    >
                      <h3
                        className={`font-display text-lg font-bold uppercase tracking-wide leading-snug group-hover/text:underline underline-offset-4 ${t.titleText}`}
                      >
                        {item.name}
                      </h3>
                      <p className={`text-xs leading-relaxed line-clamp-2 ${t.bodyText}`}>
                        {item.shortDesc}
                      </p>
                      <div className="flex items-baseline gap-2 pt-1">
                        <span
                          className={`font-mono-num text-base font-bold ${t.priceText}`}
                        >
                          {formatVnd(item.basePrice)}
                        </span>
                        {item.originalPrice && item.originalPrice > item.basePrice && (
                          <span className={`text-xs font-mono-num line-through opacity-75 ${t.metaText}`}>
                            {formatVnd(item.originalPrice)}
                          </span>
                        )}
                      </div>
                    </button>

                    {!disableOrdering && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onQuickAdd(item);
                        }}
                        aria-label={`Thêm nhanh ${item.name}`}
                        title={`Thêm ${item.name} vào giỏ`}
                        className={`w-9 h-9 rounded-full border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${t.quickAddBtn}`}
                      >
                        <span className="material-symbols-outlined text-[18px]">add</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </article>
  );
};
