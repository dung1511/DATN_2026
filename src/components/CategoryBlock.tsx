import React from 'react';
import { ProductCategory } from '../types';
import { SafeImage } from './SafeImage';

export type CategoryBlockTheme = 'sage' | 'cream' | 'espresso' | 'stone';

export interface CategoryBlockProps {
  id: ProductCategory;
  title: string;
  kicker?: string;
  description: string;
  image: string;
  imageAlt: string;
  theme: CategoryBlockTheme;
  productCount?: number;
  onSelectCategory: (category: ProductCategory) => void;
}

const THEME_STYLES: Record<
  CategoryBlockTheme,
  {
    wrapper: string;
    kicker: string;
    title: string;
    desc: string;
    meta: string;
    button: string;
    imageBg: string;
  }
> = {
  sage: {
    wrapper: 'bg-[#E6EFE4] border-y border-[#CEDDCC]',
    kicker: 'text-[#2c4c35]',
    title: 'text-[#191310]',
    desc: 'text-[#3c3833]',
    meta: 'text-[#2c4c35]/80',
    button:
      'border-[#2c4c35] bg-transparent text-[#2c4c35] group-hover:bg-[#2c4c35] group-hover:text-[#faf6ee]',
    imageBg: 'bg-[#d9e5d6]',
  },
  cream: {
    wrapper: 'bg-[#FAF6EE] border-b border-[#E7DFD1]',
    kicker: 'text-[#a3632e]',
    title: 'text-[#191310]',
    desc: 'text-[#4c453e]',
    meta: 'text-[#776c61]',
    button:
      'border-[#191310] bg-transparent text-[#191310] group-hover:bg-[#191310] group-hover:text-[#faf6ee]',
    imageBg: 'bg-[#f1e9da]',
  },
  espresso: {
    wrapper: 'bg-[#3A291E] border-b border-[#533d2e]',
    kicker: 'text-[#e6c69f]',
    title: 'text-[#FAF6EE]',
    desc: 'text-[#E3D6C3]',
    meta: 'text-[#D6B892]',
    button:
      'border-[#e6c69f] bg-transparent text-[#FAF6EE] group-hover:bg-[#c78b4e] group-hover:border-[#c78b4e] group-hover:text-[#191310]',
    imageBg: 'bg-[#2c1f16]',
  },
  stone: {
    wrapper: 'bg-[#ECEAE4] border-b border-[#D8D4CB]',
    kicker: 'text-[#2c4c35]',
    title: 'text-[#191310]',
    desc: 'text-[#46433e]',
    meta: 'text-[#6c6860]',
    button:
      'border-[#2c4c35] bg-transparent text-[#2c4c35] group-hover:bg-[#2c4c35] group-hover:text-[#faf6ee]',
    imageBg: 'bg-[#e1ded6]',
  },
};

export const CategoryBlock: React.FC<CategoryBlockProps> = ({
  id,
  title,
  kicker,
  description,
  image,
  imageAlt,
  theme,
  productCount,
  onSelectCategory,
}) => {
  const styles = THEME_STYLES[theme];

  return (
    <section
      onClick={() => onSelectCategory(id)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelectCategory(id);
        }
      }}
      aria-label={`Khám phá danh mục ${title}`}
      className={`group w-full cursor-pointer transition-colors duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c78b4e] ${styles.wrapper}`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 lg:gap-14 items-center">
          {/* Cột ảnh sản phẩm lớn (~40% width: 5/12 cột) */}
          <div className="md:col-span-5">
            <div
              className={`relative aspect-[4/3] w-full overflow-hidden rounded-[1.5rem] shadow-[0_14px_34px_rgba(25,19,16,0.12)] ${styles.imageBg}`}
            >
              <SafeImage
                src={image}
                alt={imageAlt}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 ease-out"
                fallbackLabel={title}
              />
            </div>
          </div>

          {/* Cột nội dung nghệ nhân (~60% width: 7/12 cột) */}
          <div className="md:col-span-7 flex flex-col items-start text-left space-y-4">
            {kicker && (
              <span className={`font-editorial italic text-lg sm:text-xl ${styles.kicker}`}>
                {kicker}
              </span>
            )}

            <h2
              className={`font-display text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight leading-[1.12] ${styles.title}`}
            >
              {title}
            </h2>

            <p className={`font-prose text-sm sm:text-base leading-relaxed max-w-2xl ${styles.desc}`}>
              {description}
            </p>

            {typeof productCount === 'number' && productCount > 0 && (
              <p className={`text-xs font-medium tracking-wide font-mono-num ${styles.meta}`}>
                {productCount} lựa chọn thủ công đang sẵn sàng
              </p>
            )}

            <div className="pt-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectCategory(id);
                }}
                className={`inline-flex items-center gap-2.5 px-6 py-3 rounded-full border text-sm font-semibold tracking-wide transition-all duration-300 cursor-pointer ${styles.button}`}
              >
                <span>Khám phá</span>
                <span
                  aria-hidden="true"
                  className="inline-block transition-transform duration-300 group-hover:translate-x-1"
                >
                  →
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
