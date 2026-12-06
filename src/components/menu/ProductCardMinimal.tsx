import React from 'react';
import { Product } from '../../types';
import { formatVnd } from '../../data/dauData';
import { SafeImage } from '../SafeImage';

export interface ProductCardMinimalProps {
  product: Product;
  badgeLabel?: string | null;
  reasonLine?: string;
  disableOrdering?: boolean;
  onSelectProduct: (productId: string) => void;
  onQuickAdd: (product: Product) => void;
}

export const ProductCardMinimal: React.FC<ProductCardMinimalProps> = ({
  product,
  badgeLabel,
  reasonLine,
  disableOrdering = false,
  onSelectProduct,
  onQuickAdd,
}) => {
  const primaryGroup =
    product.subCategories && product.subCategories.length > 0
      ? product.subCategories.find((g) => g !== 'Best Seller') || product.subCategories[0]
      : product.subCategory || product.categoryLabel;

  const kickerParts = [
    primaryGroup,
    product.caffeineLevel === 'none' && product.category === 'drinks' ? '0% Caffeine' : null,
  ].filter(Boolean);

  const resolvedBadge =
    badgeLabel !== undefined
      ? badgeLabel
      : product.isBestSeller
      ? 'Bestseller'
      : product.isNewArrival
      ? 'Món mới'
      : null;

  const badgeClass =
    resolvedBadge && resolvedBadge.toLowerCase().includes('hợp gu')
      ? 'bg-[#2C4C35]/95 text-[#FAF6EE]'
      : resolvedBadge && resolvedBadge.toLowerCase().includes('khám phá')
      ? 'bg-[#C78B4E] text-[#191310]'
      : 'bg-[#191310]/85 text-[#FAF6EE]';

  const hasDiscount =
    typeof product.originalPrice === 'number' && product.originalPrice > product.basePrice;

  return (
    <article
      onClick={() => onSelectProduct(product.id)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelectProduct(product.id);
        }
      }}
      className="group bg-[#FFFDF9] rounded-2xl border border-[#D9D0C3]/80 overflow-hidden transition-all duration-300 hover:-translate-y-0.5 hover:shadow-zen flex flex-col cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2C4C35]"
    >
      {/* Square edge-to-edge photo */}
      <div
        onClick={(e) => {
          e.stopPropagation();
          onSelectProduct(product.id);
        }}
        className="relative aspect-square w-full overflow-hidden bg-[#F4EEE3] cursor-pointer"
      >
        <SafeImage
          src={product.image}
          alt={product.name}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 ease-out"
          fallbackLabel={product.name}
          loading="lazy"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent opacity-35 group-hover:opacity-70 transition-opacity duration-300" />

        {resolvedBadge && (
          <span
            className={`absolute top-3 left-3 px-2.5 py-1 rounded-full backdrop-blur-sm text-[11px] font-semibold tracking-wide font-mono-num ${badgeClass}`}
          >
            {resolvedBadge}
          </span>
        )}

        {/* Smooth hover reveal quick-add CTA */}
        {!disableOrdering && (
          <div className="absolute inset-x-3 bottom-3 flex justify-end opacity-100 md:opacity-0 md:translate-y-1.5 md:group-hover:opacity-100 md:group-hover:translate-y-0 md:group-focus-within:opacity-100 md:group-focus-within:translate-y-0 transition-all duration-300">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onQuickAdd(product);
              }}
              aria-label={`Thêm ${product.name} vào giỏ`}
              className="min-h-[40px] px-4 py-2 rounded-full bg-[#FAF6EE]/95 hover:bg-[#2C4C35] text-[#191310] hover:text-[#FAF6EE] text-xs font-bold shadow-md backdrop-blur-sm transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[16px]">add_shopping_cart</span>
              <span>Thêm vào giỏ</span>
            </button>
          </div>
        )}
      </div>

      {/* Minimal editorial metadata */}
      <div className="p-4 flex-1 flex flex-col justify-between gap-2.5">
        <div className="space-y-1">
          <p className="text-xs text-[#6D655B] truncate">{kickerParts.join(' · ')}</p>

          <h3
            onClick={(e) => {
              e.stopPropagation();
              onSelectProduct(product.id);
            }}
            className="font-display font-bold text-base sm:text-lg text-[#191310] leading-snug line-clamp-1 group-hover:text-[#2C4C35] transition-colors cursor-pointer"
          >
            {product.name}
          </h3>

          <p className="text-xs text-[#2C4C35]/90 leading-relaxed line-clamp-2 min-h-[2.25rem]">
            {reasonLine || product.shortDesc}
          </p>
        </div>

        <div className="pt-3 border-t border-[#E6DFD3] flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-2 min-w-0">
            <span className="font-mono-num font-bold text-base sm:text-lg text-[#191310]">
              {formatVnd(product.basePrice)}
            </span>
            {hasDiscount && (
              <span className="font-mono-num text-xs text-[#857C71] line-through">
                {formatVnd(product.originalPrice!)}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelectProduct(product.id);
            }}
            className="px-3 py-1.5 rounded-full border border-[#D9D0C3] bg-[#FAF6EE] text-[#191310] group-hover:border-[#2C4C35] hover:bg-[#2C4C35] hover:text-[#FAF6EE] text-xs font-semibold transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Chi tiết</span>
            <span className="material-symbols-outlined text-[14px]">arrow_forward</span>
          </button>
        </div>
      </div>
    </article>
  );
};
