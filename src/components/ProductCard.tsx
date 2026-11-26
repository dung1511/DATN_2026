import React from 'react';
import { Product } from '../types';
import { formatVnd } from '../data/dauData';
import { SafeImage } from './SafeImage';

interface ProductCardProps {
  product: Product;
  onSelectProduct: (productId: string) => void;
  onQuickAdd: (product: Product) => void;
  reasonLine?: string;
  showMatchBadge?: boolean;
  compact?: boolean;
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  onSelectProduct,
  onQuickAdd,
  reasonLine,
  showMatchBadge = false,
  compact = false,
}) => {
  const primaryGroups =
    product.subCategories && product.subCategories.length > 0
      ? product.subCategories.filter((g) => g !== 'Best Seller').slice(0, 2)
      : product.subCategory
      ? [product.subCategory]
      : [product.categoryLabel];

  const kickerParts = [
    ...primaryGroups,
    product.caffeineLevel === 'none' && product.category === 'drinks' ? '0% Caffeine' : null,
  ].filter(Boolean);

  return (
    <div
      onClick={() => onSelectProduct(product.id)}
      className="group bg-surface-container-lowest rounded-[1.5rem] p-3.5 hover:-translate-y-0.5 hover:shadow-zen border border-outline-variant/45 transition-all duration-300 flex flex-col cursor-pointer"
    >
      <div
        className={`relative overflow-hidden rounded-2xl bg-surface-container-low mb-3.5 ${
          compact ? 'aspect-[4/3]' : 'aspect-square'
        }`}
      >
        <SafeImage
          src={product.image}
          alt={product.name}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
        />
        {showMatchBadge && product.tasteMatch ? (
          <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-espresso/85 backdrop-blur-sm text-[#f7eee2] text-[11px] font-semibold">
            Hợp gu {product.tasteMatch}%
          </span>
        ) : product.isBestSeller ? (
          <span className="absolute top-3 left-3 px-3 py-1 rounded-full bg-gradient-to-r from-[#D6453A] to-[#E59335] text-white text-[11px] font-bold shadow-sm">
            🔥 Bán chạy nhất
          </span>
        ) : product.isNewArrival ? (
          <span className="absolute top-3 left-3 px-3 py-1 rounded-full bg-[#2E6F40] text-white text-[11px] font-bold shadow-sm">
            ✨ Món mới
          </span>
        ) : product.badge ? (
          <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-surface-container-lowest/90 backdrop-blur-sm text-espresso text-[11px] font-semibold shadow-xs">
            {product.badge}
          </span>
        ) : null}
      </div>

      <div className="flex-1 flex flex-col px-1">
        <p className="font-editorial italic text-sm text-secondary truncate mb-0.5">
          {kickerParts.join(' · ')}
        </p>

        <h3 className="font-display font-bold text-on-surface text-lg leading-snug group-hover:text-primary transition-colors line-clamp-2">
          {product.name}
        </h3>

        <p className="font-prose text-xs text-on-surface-variant mt-1.5 line-clamp-2 leading-relaxed">
          {product.shortDesc}
        </p>

        {reasonLine && (
          <p className="mt-2.5 text-[11px] text-primary font-medium leading-snug line-clamp-2 border-t border-outline-variant/35 pt-2">
            {reasonLine}
          </p>
        )}

        <div className="mt-auto pt-4 flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-1.5 min-w-0">
            <span className="font-mono-num font-semibold text-espresso text-base">
              {formatVnd(product.basePrice)}
            </span>
            {product.originalPrice && (
              <span className="font-mono-num text-xs text-outline line-through">
                {formatVnd(product.originalPrice)}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onQuickAdd(product);
            }}
            className="px-3 py-1.5 rounded-full border border-[#7FA882] bg-[#FBF9F5] text-[#2c4c35] hover:bg-[#7FA882] hover:text-[#132216] text-xs font-bold transition-colors flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
            aria-label={`Thêm ${product.name} vào giỏ`}
          >
            <span className="material-symbols-outlined text-[15px]">add_shopping_cart</span>
            <span>Thêm vào giỏ</span>
          </button>
        </div>
      </div>
    </div>
  );
};
