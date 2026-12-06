import React, { useState } from 'react';
import { Product } from '../types';
import { formatVnd, getProductIngredientsAndOrigin } from '../data/dauData';
import { SafeImage } from './SafeImage';
import { DoodleInkTone, DoodleOverlay, DoodleVariant } from './DoodleOverlay';

export interface ProductShowcaseProps {
  product: Product;
  gallery: string[];
  activeImage: string;
  onSelectImage: (imgUrl: string) => void;
  onOpenZoom: () => void;
  isWishlisted: boolean;
  onToggleWishlist: () => void;
  reviewTotalCount: number;
  selectedSizeIdx: number;
  onSelectSizeIdx: (idx: number) => void;
  selectedIce: string;
  onSelectIce: (ice: string) => void;
  selectedSugar: string;
  onSelectSugar: (sugar: string) => void;
  quantity: number;
  onChangeQuantity: (nextQty: number) => void;
  unitPrice: number;
  disableOrdering?: boolean;
  onAddToCart: (goToCart: boolean) => void;
}

function resolveProductEditorialConfig(product: Product): {
  variant: DoodleVariant;
  backdropClass: string;
  inkTone: DoodleInkTone;
  primaryCallout: string;
  secondaryCallout: string;
  quote: string;
} {
  const nameLower = product.name.toLowerCase();
  const subJoined = `${product.subCategory || ''} ${(product.subCategories || []).join(' ')}`.toLowerCase();

  if (nameLower.includes('matcha') || subJoined.includes('matcha')) {
    return {
      variant: 'matcha',
      backdropClass: 'bg-moss-editorial border border-[#3C5B40]',
      inkTone: 'cream',
      primaryCallout: product.sensoryNotes?.[0]?.label || 'matcha Uji nghiền đá',
      secondaryCallout: product.sensoryNotes?.[1]?.label || 'sữa hạt thanh mịn',
      quote: 'a sip of serenity',
    };
  }

  if (nameLower.includes('cà phê') || subJoined.includes('cà phê') || subJoined.includes('coffee')) {
    return {
      variant: 'coffee',
      backdropClass: 'bg-coffee-grain-paper border border-[#DDD2C0]',
      inkTone: 'crimson',
      primaryCallout: nameLower.includes('muối') || nameLower.includes('phô mai')
        ? 'foam kem mây béo mịn'
        : 'bọt cà phê rang mộc',
      secondaryCallout: 'Cầu Đất ủ chậm',
      quote: 'slow brew, deep aroma',
    };
  }

  if (product.category === 'pastries' || product.category === 'tea-gifts' || product.category === 'accessories') {
    return {
      variant: 'pastry',
      backdropClass: 'bg-artisan-tea-pattern border border-[#DCD2C1]',
      inkTone: 'crimson',
      primaryCallout: product.category === 'pastries' ? 'nướng mới mỗi sáng' : 'thủ công tinh tuyển',
      secondaryCallout: product.sensoryNotes?.[0]?.label || 'nguyên liệu tự nhiên',
      quote: 'crafted with quiet care',
    };
  }

  return {
    variant: 'fruit-tea',
    backdropClass: 'bg-artisan-tea-pattern border border-[#D8CEBC]',
    inkTone: 'crimson',
    primaryCallout: product.sensoryNotes?.[1]?.label || 'cốt trà ủ lạnh 12h',
    secondaryCallout: product.sensoryNotes?.[0]?.label || 'trái cây tươi giòn ngọt',
    quote: 'a sip of summer',
  };
}

export const ProductShowcase: React.FC<ProductShowcaseProps> = ({
  product,
  gallery,
  activeImage,
  onSelectImage,
  onOpenZoom,
  isWishlisted,
  onToggleWishlist,
  reviewTotalCount,
  selectedSizeIdx,
  onSelectSizeIdx,
  selectedIce,
  onSelectIce,
  selectedSugar,
  onSelectSugar,
  quantity,
  onChangeQuantity,
  unitPrice,
  disableOrdering = false,
  onAddToCart,
}) => {
  const [expandedDesc, setExpandedDesc] = useState(false);
  const editorial = resolveProductEditorialConfig(product);
  const isDarkStage = editorial.inkTone === 'cream';
  const ingredientsMeta = getProductIngredientsAndOrigin(product);

  const kickerLabel = product.subCategories?.length
    ? product.subCategories.join(' · ')
    : product.subCategory || product.categoryLabel;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-8 lg:gap-12 items-start">
      {/* CỘT TRÁI (60%): Ảnh chụp cận cảnh + Nét vẽ tay DoodleOverlay */}
      <div className="space-y-4">
        <div
          className={`relative rounded-[2rem] overflow-hidden px-6 py-12 sm:px-12 sm:py-16 lg:px-14 lg:py-16 flex items-center justify-center min-h-[380px] sm:min-h-[480px] ${editorial.backdropClass}`}
        >
          {/* SVG Hand-drawn Doodles around the drink */}
          <DoodleOverlay
            variant={editorial.variant}
            inkTone={editorial.inkTone}
            primaryCallout={editorial.primaryCallout}
            secondaryCallout={editorial.secondaryCallout}
            quote={editorial.quote}
          />

          {/* Centered Photorealistic Drink Close-up */}
          <div className="relative z-10 w-full max-w-[330px] sm:max-w-[380px] mx-auto">
            <div
              className={`relative aspect-[4/5] w-full rounded-[2rem] overflow-hidden ${
                isDarkStage
                  ? 'ring-1 ring-[#FAF6EE]/20 shadow-[0_32px_64px_rgba(8,14,10,0.65)]'
                  : 'ring-1 ring-[#191310]/10 shadow-[0_28px_56px_rgba(25,19,16,0.22)]'
              }`}
            >
              <SafeImage
                src={activeImage}
                alt={product.name}
                className="w-full h-full object-cover transition-transform duration-500 hover:scale-[1.03]"
              />
            </div>
          </div>

          {/* Minimal Zoom Button */}
          <button
            type="button"
            onClick={onOpenZoom}
            aria-label="Phóng to hình ảnh"
            title="Phóng to hình ảnh"
            className={`absolute top-4 right-4 sm:top-5 sm:right-5 z-20 w-10 h-10 rounded-full border backdrop-blur-sm flex items-center justify-center transition-colors cursor-pointer ${
              isDarkStage
                ? 'bg-[#191310]/45 border-[#FAF6EE]/25 text-[#FAF6EE] hover:bg-[#FAF6EE] hover:text-[#191310]'
                : 'bg-[#FAF6EE]/85 border-[#191310]/20 text-[#191310] hover:bg-[#191310] hover:text-[#FAF6EE]'
            }`}
          >
            <span className="material-symbols-outlined text-[19px]">zoom_in</span>
          </button>
        </div>

        {/* Thumbnails Row + 3 Quiet Unboxed Commitments */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
          {gallery.length > 1 && (
            <div className="flex items-center gap-2.5">
              {gallery.slice(0, 4).map((imgUrl, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => onSelectImage(imgUrl)}
                  aria-label={`${product.name} góc ${idx + 1}`}
                  className={`w-16 h-16 rounded-xl overflow-hidden border transition-all cursor-pointer ${
                    activeImage === imgUrl
                      ? 'border-[#191310] ring-1 ring-[#191310] opacity-100'
                      : 'border-[#D9D0C3] opacity-65 hover:opacity-100'
                  }`}
                >
                  <SafeImage
                    src={imgUrl}
                    alt={`${product.name} góc ${idx + 1}`}
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#564F47]">
            <span>100% nguyên liệu mộc</span>
            <span aria-hidden="true">·</span>
            <span>Pha chế khi đặt</span>
            <span aria-hidden="true">·</span>
            <span>Ly sinh học xanh</span>
          </div>
        </div>
      </div>

      {/* CỘT PHẢI (40%): Thông tin Editorial + CTA viền mảnh tối giản */}
      <div className="bg-[#FFFDF9]/90 backdrop-blur-sm rounded-[2rem] p-6 sm:p-8 lg:p-9 border border-[#DCD2C2] space-y-6">
        {/* Top Metadata + Wishlist */}
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-2 min-w-0">
            <p className="text-xs uppercase tracking-[0.18em] text-[#564F47] font-medium">
              {kickerLabel}
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold uppercase tracking-tight text-[#191310] leading-[1.1]">
              {product.name}
            </h1>
          </div>

          <button
            type="button"
            onClick={onToggleWishlist}
            aria-label="Yêu thích"
            className={`w-10 h-10 rounded-full border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
              isWishlisted
                ? 'border-[#9E2A2B] bg-[#9E2A2B]/10 text-[#9E2A2B]'
                : 'border-[#D9D0C3] text-[#564F47] hover:border-[#191310] hover:text-[#191310]'
            }`}
          >
            <span
              className={`material-symbols-outlined text-[20px] ${
                isWishlisted ? 'fill-icon' : ''
              }`}
            >
              favorite
            </span>
          </button>
        </div>

        {/* Price with Hand-Drawn Crimson Underline + Unboxed Rating */}
        <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-[#E6DFD3]">
          <div className="relative inline-block pb-2">
            <span className="font-mono-num text-2xl sm:text-3xl font-bold text-[#191310]">
              {formatVnd(unitPrice)}
            </span>
            {product.originalPrice && (
              <span className="font-mono-num text-sm text-[#857C71] line-through ml-2.5">
                {formatVnd(product.originalPrice)}
              </span>
            )}
            {/* Hand-drawn crimson editorial underline stroke */}
            <svg
              aria-hidden="true"
              viewBox="0 0 130 12"
              fill="none"
              className="absolute left-0 bottom-0 w-32 h-3 text-[#9E2A2B]"
            >
              <path
                d="M2 7 C36 2, 86 10, 126 4"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
              />
            </svg>
          </div>

          <div className="flex items-center gap-1.5 text-xs text-[#564F47]">
            <span className="font-mono-num font-bold text-[#191310]">
              {product.rating.toFixed(1)} ★
            </span>
            <span aria-hidden="true">·</span>
            <span>{reviewTotalCount} đánh giá</span>
            {product.soldCountLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#2C4C35] font-medium">{product.soldCountLabel}</span>
              </>
            )}
          </div>
        </div>

        {/* Concise Editorial Description (2-3 lines) */}
        <div className="space-y-1.5">
          <p
            className={`font-prose text-sm text-[#463F38] leading-relaxed ${
              expandedDesc ? '' : 'line-clamp-3'
            }`}
          >
            {product.description}
          </p>
          {product.description.length > 135 && (
            <button
              type="button"
              onClick={() => setExpandedDesc((v) => !v)}
              className="font-caveat text-base font-semibold text-[#9E2A2B] hover:underline cursor-pointer"
            >
              {expandedDesc ? 'Thu gọn ghi chú' : 'Đọc thêm câu chuyện hương vị →'}
            </button>
          )}
        </div>

        {/* Ingredients & Origin */}
        <div className="rounded-2xl bg-[#F4EEE3]/75 border border-[#E6DFD3] p-4 space-y-2 text-xs text-[#463F38] leading-relaxed">
          <div>
            <span className="font-semibold text-[#2C4C35] uppercase tracking-wider text-[11px]">
              Thành phần:{' '}
            </span>
            <span>{ingredientsMeta.ingredients}</span>
          </div>
          <div>
            <span className="font-semibold text-[#2C4C35] uppercase tracking-wider text-[11px]">
              Nguồn gốc:{' '}
            </span>
            <span>{ingredientsMeta.origin}</span>
          </div>
        </div>

        {/* Sensory Tasting Matrix */}
        {product.sensoryNotes && product.sensoryNotes.length > 0 && (
          <div className="pt-4 border-t border-[#E6DFD3] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs uppercase tracking-[0.16em] text-[#564F47] font-semibold">
                Ghi chú vị giác
              </span>
              <span className="font-caveat text-base text-[#2C4C35]">
                tỷ lệ chuẩn nghệ nhân
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              {product.sensoryNotes.map((note) => (
                <div key={note.label} className="space-y-1">
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="font-medium text-[#191310] truncate">{note.label}</span>
                    <span className="font-editorial italic text-xs text-[#2C4C35] shrink-0">
                      {note.levelLabel}
                    </span>
                  </div>
                  <div className="flex gap-1">
                    {[1, 2, 3, 4, 5].map((step) => (
                      <span
                        key={step}
                        className={`h-1 flex-1 ${
                          step <= note.level ? 'bg-[#2C4C35]' : 'bg-[#E6DFD3]'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Drink Customizations */}
        {product.isDrinkCustomizable && (
          <div className="pt-4 border-t border-[#E6DFD3] space-y-4">
            {product.sizes && (
              <div className="space-y-2">
                <label className="text-xs uppercase tracking-[0.14em] text-[#564F47] font-semibold block">
                  Kích cỡ ly
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {product.sizes.map((sz, idx) => (
                    <button
                      key={sz.code}
                      type="button"
                      onClick={() => onSelectSizeIdx(idx)}
                      className={`py-2 px-2.5 border text-center transition-colors cursor-pointer ${
                        selectedSizeIdx === idx
                          ? 'border-[#191310] bg-[#191310] text-[#FAF6EE]'
                          : 'border-[#D9D0C3] text-[#463F38] hover:border-[#191310]'
                      }`}
                    >
                      <div className="text-xs font-semibold">{sz.label}</div>
                      <div className="font-mono-num text-[11px] opacity-85 mt-0.5">
                        {formatVnd(sz.price)}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <label className="text-xs uppercase tracking-[0.14em] text-[#564F47] font-semibold block">
                  Lượng đá
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {['30% đá', '70% đá', '100% đá'].map((iceOpt) => (
                    <button
                      key={iceOpt}
                      type="button"
                      onClick={() => onSelectIce(iceOpt)}
                      className={`px-3 py-1.5 text-xs border transition-colors cursor-pointer whitespace-nowrap ${
                        selectedIce === iceOpt
                          ? 'bg-[#2C4C35] text-[#FAF6EE] border-[#2C4C35] font-semibold'
                          : 'border-[#D9D0C3] text-[#463F38] hover:border-[#2C4C35]'
                      }`}
                    >
                      {iceOpt}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs uppercase tracking-[0.14em] text-[#564F47] font-semibold block">
                  Độ ngọt
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {['0% đường', '50% đường', '100% đường'].map((sugarOpt) => (
                    <button
                      key={sugarOpt}
                      type="button"
                      onClick={() => onSelectSugar(sugarOpt)}
                      className={`px-3 py-1.5 text-xs border transition-colors cursor-pointer whitespace-nowrap ${
                        selectedSugar === sugarOpt
                          ? 'bg-[#2C4C35] text-[#FAF6EE] border-[#2C4C35] font-semibold'
                          : 'border-[#D9D0C3] text-[#463F38] hover:border-[#2C4C35]'
                      }`}
                    >
                      {sugarOpt}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Minimalist Quantity & Thin-Bordered CTA Buttons */}
        {disableOrdering ? (
          <div className="pt-4 border-t border-[#E6DFD3]">
            <div className="rounded-xl border border-[#F5B5B0] bg-[#FDECEC] px-4 py-3 text-xs font-semibold text-[#912018]">
              Tài khoản của bạn đang bị khóa chức năng đặt hàng. Vui lòng liên hệ hotline 1900 6868.
            </div>
          </div>
        ) : (
          <div className="pt-4 border-t border-[#E6DFD3] space-y-3">
            <div className="flex items-stretch gap-3">
              <div className="inline-flex items-center border border-[#191310]/30 bg-transparent px-1">
                <button
                  type="button"
                  onClick={() => onChangeQuantity(Math.max(1, quantity - 1))}
                  aria-label="Giảm số lượng"
                  className="w-9 h-10 flex items-center justify-center text-[#191310] hover:text-[#2C4C35] cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[17px]">remove</span>
                </button>
                <span className="font-mono-num w-8 text-center font-semibold text-sm text-[#191310]">
                  {quantity}
                </span>
                <button
                  type="button"
                  onClick={() => onChangeQuantity(quantity + 1)}
                  aria-label="Tăng số lượng"
                  className="w-9 h-10 flex items-center justify-center text-[#191310] hover:text-[#2C4C35] cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[17px]">add</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => onAddToCart(false)}
                className="flex-1 py-3 px-5 border border-[#191310] bg-transparent text-[#191310] hover:bg-[#191310] hover:text-[#FAF6EE] text-sm font-semibold tracking-wide transition-colors flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <span>Thêm vào giỏ hàng</span>
                <span className="font-mono-num text-xs opacity-80">
                  · {formatVnd(unitPrice * quantity)}
                </span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => onAddToCart(true)}
              className="w-full py-3 px-5 bg-[#2C4C35] text-[#FAF6EE] hover:bg-[#1B2F21] text-sm font-semibold tracking-wide transition-colors cursor-pointer"
            >
              Mua ngay &amp; Thanh toán
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
