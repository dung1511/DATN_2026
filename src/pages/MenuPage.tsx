import React, { useState, useMemo, useEffect } from 'react';
import {
  AlgorithmSettings,
  InteractionAction,
  InteractionSource,
  Order,
  Product,
  ProductCategory,
  UserProfile,
} from '../types';
import {
  formatVnd,
  INITIAL_USER_PROFILE,
  PRODUCTS,
  STORY_IMAGES,
} from '../data/dauData';
import { sortMenuProducts } from '../utils/crossSell';
import {
  DEFAULT_ALGORITHM_SETTINGS,
  RankedProductResult,
  rankProductsForUser,
} from '../utils/recommendationEngine';
import { ProductCard } from '../components/ProductCard';
import { SafeImage } from '../components/SafeImage';

interface MenuPageProps {
  products?: Product[];
  user?: UserProfile;
  orders?: Order[];
  allOrders?: Order[];
  algorithmSettings?: AlgorithmSettings;
  initialCategory?: 'all' | ProductCategory;
  onCategoryChange?: (cat: 'all' | ProductCategory) => void;
  onSelectProduct: (productId: string) => void;
  onQuickAdd: (product: Product) => void;
  onTrackInteraction?: (
    productId: string,
    action: InteractionAction,
    source: InteractionSource,
    isRecommended: boolean
  ) => void;
}

function normalizeText(str: string) {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

const CONSOLIDATED_SUBCATEGORIES = [
  'Best Seller',
  'Trà nguyên bản',
  'Trà trái cây',
  'Cà phê',
  'Sữa hạt',
  'Cacao & Matcha',
  'Bánh ngọt',
  'Quà biếu',
];

function getProductGroups(p: Product): string[] {
  if (p.subCategories && p.subCategories.length > 0) {
    return p.subCategories;
  }
  return p.subCategory ? [p.subCategory] : [];
}

function matchesTasteTag(p: Product, tagFilter: string): boolean {
  if (tagFilter === 'Tất cả') return true;
  const tagsLower = p.tags.map((t) => t.toLowerCase());

  if (tagFilter === 'Ít ngọt') {
    return tagsLower.some(
      (t) => t.includes('ít ngọt') || t.includes('ít đường') || t.includes('0% đường')
    );
  }
  if (tagFilter === 'Không caffeine') {
    return p.caffeineLevel === 'none' || tagsLower.some((t) => t.includes('không caffeine'));
  }
  if (tagFilter === 'Thuần chay') {
    return tagsLower.some((t) => t.includes('thuần chay') || t.includes('không sữa bò'));
  }

  return tagsLower.some((t) => t.includes(tagFilter.toLowerCase()));
}

export const MenuPage: React.FC<MenuPageProps> = ({
  products,
  user = INITIAL_USER_PROFILE,
  orders = [],
  allOrders = [],
  algorithmSettings = DEFAULT_ALGORITHM_SETTINGS,
  initialCategory = 'all',
  onCategoryChange,
  onSelectProduct,
  onQuickAdd,
  onTrackInteraction,
}) => {
  const activeProducts = useMemo(
    () => (products || PRODUCTS).filter((p) => !p.isOutOfStock),
    [products]
  );

  const [category, setCategory] = useState<'all' | ProductCategory>(initialCategory);
  const [subCategory, setSubCategory] = useState<string>('Tất cả');
  const [tagFilter, setTagFilter] = useState<string>('Tất cả');
  const [searchTerm, setSearchTerm] = useState('');
  const [sortBy, setSortBy] = useState<
    'recommended' | 'featured' | 'newest' | 'bestseller' | 'price-asc' | 'price-desc' | 'rating'
  >('recommended');
  const [groupedView, setGroupedView] = useState<boolean>(false);
  const [menuData, setMenuData] = useState<{
    topRecommendations: Array<{
      product: Product;
      matchPercent: number;
      dynamicTag: string;
      reasonLine: string;
    }>;
    products: Array<{
      product: Product;
      matchPercent: number;
      dynamicTag: string;
      reasonLine: string;
    }>;
  } | null>(null);

  useEffect(() => {
    setCategory(initialCategory);
    setSubCategory('Tất cả');
  }, [initialCategory]);

  useEffect(() => {
    const controller = new AbortController();
    const fetchMenu = async () => {
      const uid = user.isSignedIn ? user.id : '';
      let sessId = sessionStorage.getItem('dau_session_id');
      if (!sessId) {
        sessId = `dau_sess_${Date.now()}`;
        sessionStorage.setItem('dau_session_id', sessId);
      }

      const serverSortBy =
        sortBy === 'recommended'
          ? 'recommend'
          : sortBy === 'featured'
            ? 'bestseller'
            : sortBy === 'bestseller'
              ? 'bestseller'
              : sortBy === 'newest'
                ? 'newest'
                : sortBy === 'price-asc'
                  ? 'price_asc'
                  : sortBy === 'price-desc'
                    ? 'price_desc'
                    : 'rating';
      const params = new URLSearchParams({
        userId: uid,
        sessionId: sessId,
        tags: user.tasteTags?.join(',') || '',
        prefs: user.tastePreferences ? JSON.stringify(user.tastePreferences) : '',
        category,
        sortBy: serverSortBy,
        limit: '50',
        offset: '0',
      });

      try {
        const response = await fetch(`/api/recommend/menu?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error('Không thể tải gợi ý thực đơn');
        setMenuData(await response.json());
      } catch (error) {
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          setMenuData(null);
        }
      }
    };

    void fetchMenu();
    return () => controller.abort();
  }, [user.isSignedIn, user.id, user.tasteTags, user.tastePreferences, category, sortBy]);

  const handleSetCategory = (nextCat: 'all' | ProductCategory) => {
    setCategory(nextCat);
    setSubCategory('Tất cả');
    onCategoryChange?.(nextCat);
  };

  const categoryCounts = useMemo(() => {
    return {
      all: activeProducts.length,
      drinks: activeProducts.filter((p) => p.category === 'drinks').length,
      pastries: activeProducts.filter((p) => p.category === 'pastries').length,
      'tea-gifts': activeProducts.filter((p) => p.category === 'tea-gifts').length,
      accessories: activeProducts.filter((p) => p.category === 'accessories').length,
    };
  }, [activeProducts]);

  const categories: { id: 'all' | ProductCategory; label: string; icon: string; count: number }[] = [
    { id: 'all', label: 'Tất cả', icon: 'apps', count: categoryCounts.all },
    { id: 'drinks', label: 'Trà & Đồ uống', icon: 'local_cafe', count: categoryCounts.drinks },
    { id: 'pastries', label: 'Bánh ngọt', icon: 'bakery_dining', count: categoryCounts.pastries },
    { id: 'tea-gifts', label: 'Trà khô & Quà tặng', icon: 'card_giftcard', count: categoryCounts['tea-gifts'] },
    { id: 'accessories', label: 'Phụ kiện', icon: 'eco', count: categoryCounts.accessories },
  ];

  const availableSubCategories = useMemo(() => {
    const base =
      category === 'all'
        ? activeProducts
        : activeProducts.filter((p) => p.category === category);

    const groupCounts = new Map<string, number>();
    base.forEach((p) => {
      getProductGroups(p).forEach((g) => {
        groupCounts.set(g, (groupCounts.get(g) || 0) + 1);
      });
    });

    const ordered = CONSOLIDATED_SUBCATEGORIES.filter((g) => (groupCounts.get(g) || 0) > 0).map(
      (g) => ({ label: g, count: groupCounts.get(g) || 0 })
    );

    return [{ label: 'Tất cả', count: base.length }, ...ordered];
  }, [activeProducts, category]);

  const tasteTags = [
    'Tất cả',
    'Ít ngọt',
    'Món nóng',
    'Lạnh thanh mát',
    'Thảo mộc',
    'Thuần chay',
    'Không caffeine',
    'Đậm vị',
  ];

  const rankedResultsMap = useMemo(() => {
    const ranked = rankProductsForUser(
      activeProducts,
      user,
      orders,
      allOrders.length > 0 ? allOrders : orders,
      algorithmSettings
    );
    const map = new Map<string, RankedProductResult>();
    ranked.forEach((r) => map.set(r.product.id, r));
    return map;
  }, [activeProducts, user, orders, allOrders, algorithmSettings]);

  const filteredProducts = useMemo(() => {
    const q = normalizeText(searchTerm.trim());
    const filtered = activeProducts.filter((p) => {
      if (category !== 'all' && p.category !== category) return false;
      if (subCategory !== 'Tất cả' && !getProductGroups(p).includes(subCategory)) return false;
      if (!matchesTasteTag(p, tagFilter)) return false;
      if (q) {
        const hay = normalizeText(
          `${p.name} ${p.shortDesc} ${getProductGroups(p).join(' ')} ${p.tags.join(' ')}`
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (sortBy === 'recommended') {
      if (menuData?.products) {
        const serverOrder = new Map(
          menuData.products.map((item, index) => [item.product.id, index])
        );
        return [...filtered].sort((a, b) => {
          const indexA = serverOrder.get(a.id);
          const indexB = serverOrder.get(b.id);
          if (indexA !== undefined && indexB !== undefined) return indexA - indexB;
          if (indexA !== undefined) return -1;
          if (indexB !== undefined) return 1;
          const scoreA = rankedResultsMap.get(a.id)?.hybridScore ?? 0;
          const scoreB = rankedResultsMap.get(b.id)?.hybridScore ?? 0;
          return scoreB - scoreA;
        });
      }
      return [...filtered].sort((a, b) => {
        const scoreA = rankedResultsMap.get(a.id)?.hybridScore ?? 0;
        const scoreB = rankedResultsMap.get(b.id)?.hybridScore ?? 0;
        return scoreB - scoreA;
      });
    }

    if (sortBy === 'newest') {
      return [...filtered].sort((a, b) =>
        Number(b.isNewArrival === true) - Number(a.isNewArrival === true)
      );
    }

    if (sortBy === 'bestseller') {
      return [...filtered].sort((a, b) =>
        Number(b.isBestSeller === true) - Number(a.isBestSeller === true)
      );
    }

    return sortMenuProducts(filtered, sortBy);
  }, [activeProducts, category, subCategory, tagFilter, searchTerm, sortBy, rankedResultsMap, menuData]);

  const handleSelectWithTracking = (productId: string) => {
    const r = rankedResultsMap.get(productId);
    onTrackInteraction?.(productId, 'click', 'menu', Boolean(r?.dynamicTag));
    onSelectProduct(productId);
  };

  const handleQuickAddWithTracking = (product: Product) => {
    const r = rankedResultsMap.get(product.id);
    onTrackInteraction?.(product.id, 'click', 'menu', Boolean(r?.dynamicTag));
    onQuickAdd(product);
  };

  const showSectionHeaders =
    category === 'all' &&
    subCategory === 'Tất cả' &&
    tagFilter === 'Tất cả' &&
    !searchTerm.trim() &&
    groupedView;

  const groupedSections: { id: ProductCategory; kicker: string; title: string; subtitle: string }[] = [
    {
      id: 'drinks',
      kicker: 'Ủ lạnh & Pha chế tươi',
      title: 'Trà, Cà phê, Cacao & Sữa hạt Thủ công',
      subtitle: 'Trà nguyên bản, trà trái cây ủ lạnh, cà phê Cầu Đất, cacao mộc & sữa hạt thuần chay.',
    },
    {
      id: 'pastries',
      kicker: 'Lò nướng thủ công mỗi sáng',
      title: 'Bánh ngọt & Ăn nhẹ Thuần tự nhiên',
      subtitle: 'Bánh Âu ít ngọt, bánh truyền thống cốt dừa & hạt rang củi làm mới mỗi ngày.',
    },
    {
      id: 'tea-gifts',
      kicker: 'Hộp thiếc giữ hương & Quà biếu',
      title: 'Trà lá khô & Hộp quà An Yên',
      subtitle: 'Hộp thiếc giữ hương, nguyên liệu tự pha tại nhà & set quà tặng Sống Chậm.',
    },
    {
      id: 'accessories',
      kicker: 'Gốm Bát Tràng & Sống Xanh',
      title: 'Phụ kiện Gốm mộc & Sống Xanh',
      subtitle: 'Ấm tách Bát Tràng, chổi Chasen thủ công, bình giữ nhiệt & đồ dùng tái sử dụng.',
    },
  ];

  return (
    <div className="w-full pb-16">
      {/* Editorial Botanical Banner Header */}
      <section className="relative bg-forest-deep text-[#f4efe4] overflow-hidden border-b border-white/10">
        <SafeImage
          src={STORY_IMAGES.plantation}
          alt="Vùng trà nguyên bản DAU"
          className="absolute inset-0 w-full h-full object-cover opacity-20"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-espresso/90 via-forest-deep/85 to-forest-deep/75" />

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 flex flex-col lg:flex-row lg:items-end justify-between gap-8">
          <div className="space-y-3 max-w-2xl">
            <span className="font-script text-2xl sm:text-3xl text-[#e6c69f] block">
              Thực đơn bốn mùa DAU
            </span>
            <h1 className="font-display text-3xl sm:text-5xl font-bold text-[#faf5ea] leading-tight">
              Trà thủ công, bánh mộc &amp; trà cụ an yên
            </h1>
            <p className="font-prose text-sm sm:text-base text-[#ccd6c9] leading-relaxed">
              Tuyển chọn {activeProducts.length} thức uống ủ lạnh, thảo mộc không caffeine, bánh ít đường
              và bộ gốm thưởng trà.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 w-full lg:w-auto">
            <div className="relative flex-1 sm:w-72">
              <span className="material-symbols-outlined text-[#e6c69f] text-[20px] absolute left-4 top-1/2 -translate-y-1/2">
                search
              </span>
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Tìm tên trà, bánh, dụng cụ..."
                className="w-full pl-11 pr-4 py-3 rounded-full bg-white/10 backdrop-blur-md border border-white/20 text-sm text-[#faf5ea] placeholder:text-[#c2ccc0] focus:outline-none focus:border-[#d69b5c]"
              />
            </div>

            <select
              value={sortBy}
              onChange={(e) =>
                setSortBy(
                  e.target.value as
                    | 'recommended'
                    | 'featured'
                    | 'newest'
                    | 'bestseller'
                    | 'price-asc'
                    | 'price-desc'
                    | 'rating'
                )
              }
              className="px-4 py-3 rounded-full bg-white/10 backdrop-blur-md border border-white/20 text-sm font-medium text-[#faf5ea] focus:outline-none focus:border-[#d69b5c] cursor-pointer [&>option]:text-espresso"
            >
              <option value="recommended">Phù hợp gu của bạn (Ưu tiên hàng đầu)</option>
              <option value="featured">Bán chạy → Món mới lên kệ</option>
              <option value="bestseller">Bán chạy nhất</option>
              <option value="newest">Món mới nhất</option>
              <option value="rating">Đánh giá cao nhất</option>
              <option value="price-asc">Giá: Thấp đến Cao</option>
              <option value="price-desc">Giá: Cao đến Thấp</option>
            </select>
          </div>
        </div>
      </section>

      {menuData?.topRecommendations && menuData.topRecommendations.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-xl sm:text-2xl font-bold text-espresso">
              {user.isSignedIn ? `Hợp gu của ${user.name} nhất` : 'Đang được yêu thích nhất hôm nay'}
            </h2>
            <span className="text-xs text-on-surface-variant">
              Dựa trên {user.isSignedIn ? 'gu của bạn' : 'xu hướng cộng đồng'}
            </span>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {menuData.topRecommendations.map((item) => (
              <button
                key={item.product.id}
                type="button"
                className="text-left bg-white rounded-2xl p-3 shadow-sm border border-outline-variant/40 hover:shadow-md transition cursor-pointer"
                onClick={() => {
                  onTrackInteraction?.(item.product.id, 'click', 'menu', true);
                  onSelectProduct(item.product.id);
                }}
              >
                <SafeImage
                  src={item.product.image}
                  alt={item.product.name}
                  className="w-full aspect-square object-cover rounded-xl mb-2"
                />
                <div className="flex items-center gap-1 mb-1">
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#DCE8DD] text-[#23492F]">
                    {item.dynamicTag} · {item.matchPercent}%
                  </span>
                </div>
                <h3 className="font-semibold text-sm line-clamp-1 text-espresso">{item.product.name}</h3>
                <p className="text-xs text-on-surface-variant line-clamp-1 mt-0.5">{item.reasonLine}</p>
                <p className="text-sm font-bold text-espresso mt-1">{formatVnd(item.product.basePrice)}</p>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Main Filter Toolbar + Product Grid */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 space-y-10">
        <div className="bg-surface-container-low/85 rounded-3xl p-5 sm:p-6 border border-outline-variant/45 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => handleSetCategory(cat.id)}
                  className={`px-4 py-2 rounded-full text-xs sm:text-sm font-semibold transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                    category === cat.id
                      ? 'bg-espresso text-[#faf4ea] shadow-sm'
                      : 'bg-surface-container-lowest text-on-surface-variant hover:text-espresso border border-outline-variant/40'
                  }`}
                >
                  <span className="material-symbols-outlined text-[16px]">{cat.icon}</span>
                  <span>{cat.label}</span>
                  <span
                    className={`font-mono-num text-[11px] px-1.5 rounded-full ${
                      category === cat.id
                        ? 'bg-white/15 text-[#e6c69f]'
                        : 'bg-surface-container-low text-on-surface-variant'
                    }`}
                  >
                    {cat.count}
                  </span>
                </button>
              ))}
            </div>

            {category === 'all' && (
              <button
                type="button"
                onClick={() => setGroupedView((v) => !v)}
                className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">
                  {groupedView ? 'grid_view' : 'view_list'}
                </span>
                <span>{groupedView ? 'Xem lưới sắp xếp thông minh' : 'Phân nhóm theo mục'}</span>
              </button>
            )}
          </div>

          {/* Sub-categories */}
          {availableSubCategories.length > 2 && (
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-3 border-t border-outline-variant/30">
              <span className="font-editorial italic text-sm text-secondary shrink-0 mr-1">
                Nhóm món:
              </span>
              {availableSubCategories.map((sub) => (
                <button
                  key={sub.label}
                  type="button"
                  onClick={() => setSubCategory(sub.label)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                    subCategory === sub.label
                      ? 'bg-amber/25 text-espresso border border-amber/60'
                      : 'bg-surface-container-lowest text-on-surface-variant hover:text-espresso border border-outline-variant/30'
                  }`}
                >
                  <span>{sub.label}</span>
                  <span className="font-mono-num text-[10px] opacity-75">{sub.count}</span>
                </button>
              ))}
            </div>
          )}

          {/* Secondary Taste Tags */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
            <span className="font-editorial italic text-sm text-secondary shrink-0 mr-1">
              Lọc theo gu:
            </span>
            {tasteTags.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTagFilter(t)}
                className={`px-3.5 py-1 rounded-full text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  tagFilter === t
                    ? 'bg-primary text-on-primary font-semibold shadow-xs'
                    : 'bg-surface-container-lowest/70 text-on-surface-variant hover:bg-surface-container-lowest border border-outline-variant/25'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        {/* Result Grid / Grouped Sections */}
        {filteredProducts.length === 0 ? (
          <div className="bg-surface-container-lowest rounded-3xl p-12 text-center border border-outline-variant/40 space-y-4">
            <span className="material-symbols-outlined text-4xl text-amber">local_cafe</span>
            <h3 className="font-display text-xl font-bold text-espresso">
              Không tìm thấy món phù hợp với bộ lọc hiện tại
            </h3>
            <button
              type="button"
              onClick={() => {
                handleSetCategory('all');
                setSubCategory('Tất cả');
                setTagFilter('Tất cả');
                setSearchTerm('');
              }}
              className="px-6 py-2.5 rounded-full bg-primary text-on-primary text-sm font-semibold cursor-pointer"
            >
              Đặt lại bộ lọc
            </button>
          </div>
        ) : showSectionHeaders ? (
          <div className="space-y-16">
            {groupedSections.map((sec) => {
              const items = filteredProducts.filter((p) => p.category === sec.id);
              if (items.length === 0) return null;
              return (
                <section key={sec.id} className="space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-outline-variant/45 pb-4">
                    <div>
                      <span className="font-editorial italic text-base text-terracotta block">
                        {sec.kicker}
                      </span>
                      <h2 className="font-display text-2xl sm:text-3xl font-bold text-espresso mt-0.5">
                        {sec.title}
                      </h2>
                      <p className="font-prose text-xs sm:text-sm text-on-surface-variant mt-1">
                        {sec.subtitle}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleSetCategory(sec.id)}
                      className="text-xs sm:text-sm font-semibold text-primary hover:underline shrink-0 cursor-pointer"
                    >
                      Xem riêng mục này ({items.length}) →
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                    {items.map((product) => {
                      const rank = rankedResultsMap.get(product.id);
                      return (
                        <ProductCard
                          key={product.id}
                          product={product}
                          dynamicTag={rank?.dynamicTag}
                          matchPercent={rank?.matchPercent}
                          reasonLine={sortBy === 'recommended' ? rank?.reasonLine : undefined}
                          onSelectProduct={handleSelectWithTracking}
                          onQuickAdd={handleQuickAddWithTracking}
                        />
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-xs font-semibold text-on-surface-variant">
                  Hiển thị <span className="font-mono-num text-primary font-bold">{filteredProducts.length}</span> sản phẩm phù hợp
                  {(subCategory !== 'Tất cả' || tagFilter !== 'Tất cả') && (
                    <span className="ml-2 text-secondary font-normal">
                      ({[subCategory !== 'Tất cả' ? `Nhóm: ${subCategory}` : null, tagFilter !== 'Tất cả' ? `Gu: ${tagFilter}` : null].filter(Boolean).join(' · ')})
                    </span>
                  )}
                </p>
                {sortBy === 'recommended' ? (
                  <div className="hidden sm:flex items-center gap-2 text-[11px] text-on-surface-variant">
                    <span className="px-2 py-0.5 rounded-md bg-[#2C4C35] text-white font-semibold">
                      Hợp gu bạn ({algorithmSettings.contentWeight}% Content)
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-espresso text-[#e6c69f] font-semibold">
                      Món quen ({algorithmSettings.collabWeight}% Collab)
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-[#7FA882]/30 text-[#132216] font-semibold">
                      Món mới nên thử
                    </span>
                  </div>
                ) : sortBy === 'featured' ? (
                  <div className="hidden sm:flex items-center gap-2 text-[11px] text-on-surface-variant">
                    <span className="px-2 py-0.5 rounded-full bg-gradient-to-r from-[#D6453A] to-[#E59335] text-white font-semibold">
                      1. 🔥 Bán chạy nhất
                    </span>
                    <span className="text-outline">→</span>
                    <span className="px-2 py-0.5 rounded-full bg-[#2E6F40] text-white font-semibold">
                      2. ✨ Món mới
                    </span>
                    <span className="text-outline">→</span>
                    <span className="px-2 py-0.5 rounded-full bg-surface-container-low text-espresso font-medium border border-outline-variant/40">
                      3. Danh mục &amp; A–Z
                    </span>
                  </div>
                ) : null}
              </div>
              {(category !== 'all' || subCategory !== 'Tất cả' || tagFilter !== 'Tất cả' || searchTerm.trim()) && (
                <button
                  type="button"
                  onClick={() => {
                    handleSetCategory('all');
                    setSubCategory('Tất cả');
                    setTagFilter('Tất cả');
                    setSearchTerm('');
                  }}
                  className="text-xs font-semibold text-terracotta hover:underline cursor-pointer"
                >
                  Xóa bộ lọc
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {filteredProducts.map((product) => {
                const rank = rankedResultsMap.get(product.id);
                return (
                  <ProductCard
                    key={product.id}
                    product={product}
                    dynamicTag={rank?.dynamicTag}
                    matchPercent={rank?.matchPercent}
                    reasonLine={sortBy === 'recommended' ? rank?.reasonLine : undefined}
                    onSelectProduct={handleSelectWithTracking}
                    onQuickAdd={handleQuickAddWithTracking}
                  />
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
