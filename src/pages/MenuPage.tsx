import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  AlgorithmSettings,
  InteractionAction,
  InteractionSource,
  Order,
  Product,
  ProductCategory,
  ScreenRoute,
  TimeContextInfo,
  UserProfile,
} from '../types';
import { INITIAL_USER_PROFILE, PRODUCTS, STORY_IMAGES } from '../data/dauData';
import { sortMenuProducts } from '../utils/crossSell';
import {
  DEFAULT_ALGORITHM_SETTINGS,
  getProductAttributes,
  RankedProductResult,
  rankProductsForUser,
} from '../utils/recommendationEngine';
import { SafeImage } from '../components/SafeImage';
import { MenuRecommendationItem } from '../components/RecommendationSection';
import { TimeContextBanner } from '../components/menu/TimeContextBanner';
import { SmartRecommendationCarousel } from '../components/menu/SmartRecommendationCarousel';
import { CollectionSection } from '../components/menu/CollectionSection';
import { ProductCardMinimal } from '../components/menu/ProductCardMinimal';

import milkTeaConceptImg from '../assets/images/collection_milk_tea_concept_1796481202035.jpg';
import originalTeaConceptImg from '../assets/images/collection_original_tea_concept_1796481203489.jpg';
import coffeePhinImg from '../assets/images/menu_cat_coffee_phin_1796317691461.jpg';
import peachTeaImg from '../assets/images/menu_cat_peach_tea_1796317688974.jpg';
import butterCookieImg from '../assets/images/menu_cat_butter_cookie_1796317690281.jpg';
import teaGiftboxImg from '../assets/images/menu_cat_tea_giftbox_1796317691184.jpg';

interface MenuPageProps {
  products?: Product[];
  user?: UserProfile;
  guestSessionId?: string;
  orders?: Order[];
  allOrders?: Order[];
  algorithmSettings?: AlgorithmSettings;
  initialCategory?: 'all' | ProductCategory;
  onCategoryChange?: (cat: 'all' | ProductCategory) => void;
  onNavigate?: (route: ScreenRoute) => void;
  onSelectProduct: (productId: string) => void;
  onOpenProductDetail?: (productId: string) => void;
  onQuickAdd: (product: Product) => void;
  disableOrdering?: boolean;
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

function buildClientReasonLine(product: Product, idx: number): string {
  const attr = getProductAttributes(product);
  const nameLower = product.name.toLowerCase();
  const candidates: string[] = [];

  if (product.category === 'pastries' || attr.flavorProfile === 'Bánh ngọt') {
    candidates.push(
      'Chút ngọt ngào giòn xốp để nạp lại năng lượng nhẹ nhàng',
      'Bánh mộc nướng mới ít ngọt, tròn vị khi nhâm nhi cùng trà'
    );
  } else if (attr.flavorProfile === 'Trái cây') {
    candidates.push(
      'Vị chua thanh nhẹ nhàng giúp đánh thức vị giác đầy sảng khoái',
      'Cốt trà ủ lạnh hòa quyện trái cây chín mọng mát lành, thanh dịu'
    );
  } else if (!attr.hasCaffeine || attr.flavorProfile === 'Thảo mộc') {
    candidates.push(
      'Thả lỏng tâm trí với hương thơm thảo mộc dịu êm, không caffeine',
      'Vị thanh lành tự nhiên từ hoa mộc và hạt rang giúp cân bằng cơ thể'
    );
  } else if (attr.flavorProfile === 'Cà phê') {
    candidates.push(
      'Hương rang mộc Cầu Đất đậm đà giúp tỉnh táo tinh thần',
      'Chiết xuất chậm giữ trọn hậu ngọt tự nhiên, không gắt cổ'
    );
  } else if (
    attr.flavorProfile === 'Sữa hạt' ||
    attr.flavorProfile === 'Cacao & Matcha' ||
    nameLower.includes('sữa')
  ) {
    candidates.push(
      'Vị trà hòa sữa thanh béo cân bằng, không ngấy',
      'Sữa hạt dịu nhẹ quyện cùng hương trà mộc êm ái'
    );
  } else {
    candidates.push(
      'Nốt trà cao nguyên thanh khiết, hậu ngọt sâu lắng',
      'Ủ lạnh chậm rãi để giữ trọn hương thơm nguyên bản của lá trà'
    );
  }

  const seed = product.id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0) + idx;
  return candidates[seed % candidates.length];
}

interface DynamicCollection {
  key: string;
  category: ProductCategory;
  presetSubCategory: string;
  seriesLabel: string;
  title: string;
  subtitle: string;
  description: string;
  coverImage: string;
  theme: 'forest' | 'beige';
  items: Product[];
  totalInCollection: number;
}

const DRINK_SUBCOLLECTION_META: Record<
  string,
  {
    key: string;
    title: string;
    subtitle: string;
    description: string;
    coverImage: string;
    presetSubCategory: string;
    matchGroups: string[];
  }
> = {
  'milk-tea': {
    key: 'milk-tea-series',
    title: 'Trà Sữa & Sữa Hạt',
    subtitle: 'matcha Uji · trà sữa oolong · sữa hạt thanh nhẹ',
    description:
      'Sự kết hợp hài hòa giữa bột matcha Uji nghiền cối đá, cốt trà Ô Long nướng thơm và các dòng sữa hạt hữu cơ thanh béo, dịu nhẹ và ít ngọt.',
    coverImage: milkTeaConceptImg,
    presetSubCategory: 'Sữa hạt',
    matchGroups: ['Cacao & Matcha', 'Sữa hạt'],
  },
  coffee: {
    key: 'viet-coffee-series',
    title: 'Cà phê Việt',
    subtitle: 'rang mộc Cầu Đất · ủ lạnh 16 giờ',
    description:
      'Hạt Arabica Cầu Đất rang vừa kết hợp kỹ thuật chiết xuất Cold Brew chậm và lớp kem muối Himalaya, giữ trọn hương thơm quyến rũ và vị ngọt hậu tự nhiên.',
    coverImage: coffeePhinImg,
    presetSubCategory: 'Cà phê',
    matchGroups: ['Cà phê'],
  },
  'fruit-tea': {
    key: 'fruit-tea-series',
    title: 'Trà Trái Cây',
    subtitle: 'trà mộc cao nguyên · trái cây chín vườn',
    description:
      'Cốt trà Ô Long và hồng trà Bảo Lộc ủ lạnh 12 tiếng cùng đào hồng Vân Nam, vải thiều hoa hồng và sả tươi — thanh mát, ít ngọt và cân bằng vị giác.',
    coverImage: peachTeaImg,
    presetSubCategory: 'Trà trái cây',
    matchGroups: ['Trà trái cây'],
  },
  'original-tea': {
    key: 'original-tea-series',
    title: 'Trà Nguyên Bản & Thảo Mộc',
    subtitle: 'shan tuyết cổ thụ · sen bách diệp',
    description:
      'Tuyển chọn những búp trà Shan Tuyết Tà Xùa, trà ướp sen Bách Diệp và thảo mộc dưỡng tâm, giữ nguyên nốt hương thanh khiết của núi rừng.',
    coverImage: originalTeaConceptImg,
    presetSubCategory: 'Trà nguyên bản',
    matchGroups: ['Trà nguyên bản'],
  },
};

const CATEGORY_CATALOG_META: Record<
  ProductCategory,
  {
    title: string;
    collectionTitle: string;
    subtitle: string;
    description: string;
    coverImage: string;
  }
> = {
  drinks: {
    title: 'TRÀ & ĐỒ UỐNG THỦ CÔNG',
    collectionTitle: 'Trà & Đồ Uống Thủ Công',
    subtitle: 'pha chế thủ công từ lá trà mộc & trái cây tươi',
    description:
      'Trà nguyên bản hái tay, trà trái cây ủ lạnh 12 giờ cùng cà phê Cầu Đất rang mộc thanh dịu.',
    coverImage: peachTeaImg,
  },
  pastries: {
    title: 'BÁNH NGỌT NHÀ LÀM',
    collectionTitle: 'Bánh Ngọt Nhà Làm',
    subtitle: 'nướng mới mỗi sáng · ít ngọt tinh tế',
    description:
      'Bánh quy bơ Pháp, tiramisu matcha và bánh mộc nướng mới mỗi sáng, người bạn đồng hành trọn vị bên tách trà chiều.',
    coverImage: butterCookieImg,
  },
  'tea-gifts': {
    title: 'TRÀ KHÔ & QUÀ TẶNG',
    collectionTitle: 'Trà Khô & Quà Tặng',
    subtitle: 'hộp thiếc giữ hương · quà biếu trang nhã',
    description:
      'Tuyển tập trà Ô Long cao nguyên, hồng trà shan tuyết cổ thụ và bộ hộp quà trang nhã dành cho dịp biếu tặng.',
    coverImage: teaGiftboxImg,
  },
  accessories: {
    title: 'PHỤ KIỆN PHA CHẾ',
    collectionTitle: 'Phụ Kiện Pha Chế',
    subtitle: 'phin gốm mộc · chổi chasen thủ công',
    description:
      'Phin cà phê thủ công, ấm trà gốm mộc và chổi tre Chasen cho nghi thức thưởng trà tại gia.',
    coverImage: originalTeaConceptImg,
  },
};

export const MenuPage: React.FC<MenuPageProps> = ({
  products,
  user = INITIAL_USER_PROFILE,
  guestSessionId = '',
  orders = [],
  allOrders = [],
  algorithmSettings = DEFAULT_ALGORITHM_SETTINGS,
  initialCategory = 'all',
  onCategoryChange,
  onNavigate,
  onSelectProduct,
  onOpenProductDetail,
  onQuickAdd,
  disableOrdering = false,
  onTrackInteraction,
}) => {
  const isOrderingDisabled = Boolean(
    disableOrdering || (user.isSignedIn && user.accountStatus === 'suspended')
  );
  const activeProducts = useMemo(
    () => (products || PRODUCTS).filter((p) => !p.isOutOfStock),
    [products]
  );

  const [category, setCategory] = useState<'all' | ProductCategory>(initialCategory);
  const [browseCatalog, setBrowseCatalog] = useState<boolean>(initialCategory !== 'all');
  const [subCategory, setSubCategory] = useState<string>('Tất cả');
  const [tagFilter, setTagFilter] = useState<string>('Tất cả');
  const [searchTerm, setSearchTerm] = useState('');
  const [sortBy, setSortBy] = useState<
    'recommended' | 'featured' | 'price-asc' | 'price-desc' | 'rating'
  >('recommended');

  const [primaryRecs, setPrimaryRecs] = useState<MenuRecommendationItem[]>([]);
  const [primaryLoading, setPrimaryLoading] = useState<boolean>(true);
  const [timeContext, setTimeContext] = useState<TimeContextInfo | null>(null);

  useEffect(() => {
    setCategory(initialCategory);
    setSubCategory('Tất cả');
    if (initialCategory !== 'all') {
      setBrowseCatalog(true);
    }
  }, [initialCategory]);

  const syncMenuUrl = useCallback((nextCat: 'all' | ProductCategory) => {
    try {
      const nextUrl = nextCat === 'all' ? '/menu' : `/menu?category=${nextCat}`;
      if (`${window.location.pathname}${window.location.search}` !== nextUrl) {
        window.history.replaceState(null, '', nextUrl);
      }
    } catch {
      // ignore history errors
    }
  }, []);

  const handleSetCategory = useCallback(
    (nextCat: 'all' | ProductCategory, enterCatalog = true, presetSub = 'Tất cả') => {
      setCategory(nextCat);
      setSubCategory(presetSub);
      setBrowseCatalog(nextCat !== 'all' ? true : enterCatalog);
      onCategoryChange?.(nextCat);
      syncMenuUrl(nextCat);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [onCategoryChange, syncMenuUrl]
  );

  const handleReturnToOverview = useCallback(() => {
    setCategory('all');
    setSubCategory('Tất cả');
    setTagFilter('Tất cả');
    setSearchTerm('');
    setBrowseCatalog(false);
    onCategoryChange?.('all');
    syncMenuUrl('all');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [onCategoryChange, syncMenuUrl]);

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

  // Fetch PHẦN A: Gợi ý thông minh (4-5 món) + ngữ cảnh thời gian thực
  useEffect(() => {
    const controller = new AbortController();
    let mounted = true;
    setPrimaryLoading(true);

    const params = new URLSearchParams();
    if (user.isSignedIn && user.id) {
      params.set('userId', user.id);
    }
    if (guestSessionId) {
      params.set('sessionId', guestSessionId);
    }

    fetch(`/api/recommend/menu?${params.toString()}`, {
      signal: controller.signal,
    })
      .then((res) => {
        if (!res.ok) throw new Error('Menu recommendation request failed');
        return res.json();
      })
      .then((data) => {
        if (!mounted) return;
        const apiItems = Array.isArray(data?.items)
          ? (data.items as MenuRecommendationItem[])
          : [];
        setPrimaryRecs(apiItems.slice(0, 5));
        if (data?.timeContext) {
          setTimeContext(data.timeContext as TimeContextInfo);
        }
      })
      .catch((err) => {
        if (!mounted || err?.name === 'AbortError') return;
        if (!user.isSignedIn) {
          const fallbackBest = activeProducts
            .filter((p) => p.category === 'drinks' || p.category === 'pastries')
            .sort((a, b) => Number(b.isBestSeller) - Number(a.isBestSeller))
            .slice(0, 5)
            .map((product, idx) => ({
              product,
              dynamicTag: product.isBestSeller
                ? 'Bestseller'
                : product.isNewArrival
                ? 'Món mới'
                : null,
              reasonLine: buildClientReasonLine(product, idx),
            }));
          setPrimaryRecs(fallbackBest);
        } else {
          const fallbackRanked = Array.from(rankedResultsMap.values())
            .filter((r) => r.product.category === 'drinks' || r.product.category === 'pastries')
            .slice(0, 5)
            .map((r) => ({
              product: r.product,
              matchPercent: r.matchPercent,
              dynamicTag: `Hợp gu ${r.matchPercent}%`,
              reasonLine: r.reasonLine,
            }));
          setPrimaryRecs(fallbackRanked);
        }
      })
      .finally(() => {
        if (mounted) setPrimaryLoading(false);
      });

    return () => {
      mounted = false;
      controller.abort();
    };
  }, [
    user.isSignedIn,
    user.id,
    user.tasteTags,
    user.tastePreferences,
    guestSessionId,
    activeProducts,
    rankedResultsMap,
  ]);

  const categoryCounts = useMemo(() => {
    return {
      all: activeProducts.length,
      drinks: activeProducts.filter((p) => p.category === 'drinks').length,
      pastries: activeProducts.filter((p) => p.category === 'pastries').length,
      'tea-gifts': activeProducts.filter((p) => p.category === 'tea-gifts').length,
      accessories: activeProducts.filter((p) => p.category === 'accessories').length,
    };
  }, [activeProducts]);

  const categories = useMemo<
    { id: 'all' | ProductCategory; label: string; icon: string; count: number }[]
  >(
    () => [
      { id: 'all', label: 'Tất cả', icon: 'apps', count: categoryCounts.all },
      { id: 'drinks', label: 'Trà & Đồ uống', icon: 'local_cafe', count: categoryCounts.drinks },
      { id: 'pastries', label: 'Bánh ngọt', icon: 'bakery_dining', count: categoryCounts.pastries },
      {
        id: 'tea-gifts',
        label: 'Trà khô & Quà tặng',
        icon: 'card_giftcard',
        count: categoryCounts['tea-gifts'],
      },
      { id: 'accessories', label: 'Phụ kiện', icon: 'eco', count: categoryCounts.accessories },
    ],
    [categoryCounts]
  );

  // Định nghĩa Bộ sưu tập (Collections) ĐỘNG trực tiếp từ mảng `categories` và `activeProducts`, không hard-code ID món
  const dynamicCollections = useMemo<DynamicCollection[]>(() => {
    const result: DynamicCollection[] = [];
    let collectionIndex = 1;

    const sortCollectionProducts = (list: Product[]) =>
      [...list].sort((a, b) => {
        const scoreA = (a.isBestSeller ? 10 : 0) + a.rating;
        const scoreB = (b.isBestSeller ? 10 : 0) + b.rating;
        return scoreB - scoreA;
      });

    for (const cat of categories) {
      if (cat.id === 'all' || cat.count === 0) continue;
      const catProducts = activeProducts.filter((p) => p.category === cat.id);

      if (cat.id === 'drinks') {
        const subOrder = ['milk-tea', 'coffee', 'fruit-tea', 'original-tea'];
        const usedDrinkIds = new Set<string>();

        for (const subKey of subOrder) {
          const meta = DRINK_SUBCOLLECTION_META[subKey];
          const matched = sortCollectionProducts(
            catProducts.filter((p) => {
              if (usedDrinkIds.has(p.id)) return false;
              const groups = getProductGroups(p);
              return meta.matchGroups.some((g) => groups.includes(g));
            })
          );
          if (matched.length === 0) continue;

          const topItems = matched.slice(0, 4);
          matched.forEach((p) => usedDrinkIds.add(p.id));

          const numStr = String(collectionIndex).padStart(2, '0');
          result.push({
            key: meta.key,
            category: 'drinks',
            presetSubCategory: meta.presetSubCategory,
            seriesLabel: `BỘ SƯU TẬP ${numStr} · ${meta.title.toUpperCase()}`,
            title: meta.title,
            subtitle: meta.subtitle,
            description: meta.description,
            coverImage: meta.coverImage,
            theme: collectionIndex % 2 === 1 ? 'forest' : 'beige',
            items: topItems,
            totalInCollection: matched.length,
          });
          collectionIndex += 1;
        }
      } else if (cat.id === 'pastries' || cat.id === 'tea-gifts') {
        const meta = CATEGORY_CATALOG_META[cat.id];
        const sorted = sortCollectionProducts(catProducts);
        if (sorted.length === 0) continue;

        const numStr = String(collectionIndex).padStart(2, '0');
        result.push({
          key: `collection-${cat.id}`,
          category: cat.id,
          presetSubCategory: 'Tất cả',
          seriesLabel: `BỘ SƯU TẬP ${numStr} · ${cat.label.toUpperCase()}`,
          title: meta.collectionTitle,
          subtitle: meta.subtitle,
          description: meta.description,
          coverImage: meta.coverImage,
          theme: collectionIndex % 2 === 1 ? 'forest' : 'beige',
          items: sorted.slice(0, 4),
          totalInCollection: sorted.length,
        });
        collectionIndex += 1;
      }
    }

    return result;
  }, [categories, activeProducts]);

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
      return [...filtered].sort((a, b) => {
        const scoreA = rankedResultsMap.get(a.id)?.hybridScore ?? 0;
        const scoreB = rankedResultsMap.get(b.id)?.hybridScore ?? 0;
        return scoreB - scoreA;
      });
    }

    return sortMenuProducts(filtered, sortBy);
  }, [activeProducts, category, subCategory, tagFilter, searchTerm, sortBy, rankedResultsMap]);

  const handleTrackRecommendedClick = useCallback(
    (productId: string) => {
      onTrackInteraction?.(productId, 'click', 'menu', true);
    },
    [onTrackInteraction]
  );

  const handleSelectWithTracking = useCallback(
    (productId: string) => {
      const r = rankedResultsMap.get(productId);
      onTrackInteraction?.(productId, 'click', 'menu', Boolean(r?.dynamicTag));
      onSelectProduct(productId);
    },
    [onSelectProduct, onTrackInteraction, rankedResultsMap]
  );

  const handleInspectProduct = useCallback(
    (productId: string) => {
      const r = rankedResultsMap.get(productId);
      onTrackInteraction?.(productId, 'click', 'menu', Boolean(r?.dynamicTag));
      if (onOpenProductDetail) {
        onOpenProductDetail(productId);
      } else {
        onSelectProduct(productId);
      }
    },
    [onOpenProductDetail, onSelectProduct, onTrackInteraction, rankedResultsMap]
  );

  const handleQuickAddWithTracking = useCallback(
    (product: Product) => {
      const r = rankedResultsMap.get(product.id);
      onTrackInteraction?.(product.id, 'click', 'menu', Boolean(r?.dynamicTag));
      onQuickAdd(product);
    },
    [onQuickAdd, onTrackInteraction, rankedResultsMap]
  );

  const isCatalogView =
    browseCatalog ||
    category !== 'all' ||
    Boolean(searchTerm.trim()) ||
    subCategory !== 'Tất cả' ||
    tagFilter !== 'Tất cả';

  const shortMemberName = user.name.split(' ').slice(-2).join(' ') || user.name;
  const activeCategoryMeta = category !== 'all' ? CATEGORY_CATALOG_META[category] : undefined;

  return (
    <div className="bg-artisan-tea-pattern min-h-screen w-full pb-24">
      {/* BANNER ĐẦU TRANG + THANH TÌM KIẾM NỔI BẬT */}
      <section className="relative bg-[#FAF6EE]/90 text-[#191310] overflow-hidden border-b border-[#DCD2C2]">
        <SafeImage
          src={STORY_IMAGES.plantation}
          alt="Đồi trà nguyên bản DAU Tea"
          className="absolute inset-0 w-full h-full object-cover opacity-20"
          fallbackLabel="Đồi trà DAU Tea"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#FAF6EE]/95 via-[#FAF6EE]/90 to-[#E8EFE5]/80" />

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-8">
          <div className="space-y-2.5 max-w-2xl">
            <div className="flex items-center gap-2.5 text-xs uppercase tracking-[0.22em] text-[#2C4C35] font-semibold">
              <span>DAU Concept Store</span>
              <span aria-hidden="true">·</span>
              <span className="font-caveat normal-case tracking-normal text-xl text-[#9E2A2B]">
                thủ công nguyên bản mỗi ngày
              </span>
            </div>
            <h1 className="font-display text-4xl sm:text-5xl font-bold text-[#191310] leading-tight">
              Thực đơn DAU Tea
            </h1>
            <p className="font-prose text-sm sm:text-base text-[#464039] leading-relaxed">
              Hương vị tự nhiên, trải nghiệm an yên — pha chế từ lá trà mộc, trái cây tươi và hạt cà phê Cầu Đất.
            </p>
          </div>

          {/* Thanh tìm kiếm lớn nổi bật + Nút Xem toàn bộ (N món) ngay bên cạnh */}
          <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3.5 max-w-4xl">
            <div className="relative flex-1 group">
              <span className="material-symbols-outlined text-[#2C4C35] text-[22px] absolute left-5 top-1/2 -translate-y-1/2 pointer-events-none">
                search
              </span>
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  if (e.target.value.trim()) setBrowseCatalog(true);
                }}
                placeholder="Tìm kiếm trà ủ lạnh, matcha, cà phê rang mộc, bánh ngọt..."
                aria-label="Tìm kiếm món trong thực đơn"
                className="w-full h-13 sm:h-14 pl-13 pr-11 rounded-full bg-[#FFFDF9] border border-[#C9BFA9] text-sm sm:text-base text-[#191310] placeholder:text-[#787066] shadow-sm hover:border-[#2C4C35] hover:shadow-md focus:outline-none focus:border-[#2C4C35] focus:ring-2 focus:ring-[#2C4C35]/20 transition-all duration-200"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  aria-label="Xóa từ khóa tìm kiếm"
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full hover:bg-[#EFE7D8] text-[#6D655B] flex items-center justify-center transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px]">close</span>
                </button>
              )}
            </div>

            {isCatalogView ? (
              <button
                type="button"
                onClick={handleReturnToOverview}
                className="h-13 sm:h-14 px-6 rounded-full border-2 border-[#191310] bg-[#FFFDF9] text-[#191310] hover:bg-[#191310] hover:text-[#FAF6EE] text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center justify-center gap-2"
              >
                <span className="material-symbols-outlined text-[18px]">arrow_back</span>
                <span>Về Bộ sưu tập</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleSetCategory('all', true)}
                className="h-13 sm:h-14 px-7 rounded-full bg-[#2C4C35] hover:bg-[#1B2F21] text-[#FAF6EE] text-sm font-semibold shadow-sm hover:shadow-md transition-all whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center justify-center gap-2"
              >
                <span>Xem toàn bộ ({activeProducts.length} món)</span>
                <span className="material-symbols-outlined text-[18px]">east</span>
              </button>
            )}
          </div>

          {/* Thanh phân chia danh mục nhanh giúp tìm kiếm dễ dàng hơn */}
          <nav
            aria-label="Danh mục thực đơn nhanh"
            className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-2"
          >
            <button
              type="button"
              onClick={handleReturnToOverview}
              className={`px-4 py-2 rounded-full text-xs sm:text-sm font-semibold whitespace-nowrap transition-all cursor-pointer shrink-0 ${
                !isCatalogView
                  ? 'bg-[#191310] text-[#FAF6EE] shadow-sm'
                  : 'bg-[#FFFDF9]/90 text-[#464039] border border-[#D9D0C3] hover:border-[#2C4C35] hover:text-[#191310]'
              }`}
            >
              Bộ sưu tập nổi bật
            </button>
            {[
              { label: 'Trà trái cây', cat: 'drinks' as ProductCategory, sub: 'Trà trái cây', icon: 'local_bar' },
              { label: 'Trà sữa & Sữa hạt', cat: 'drinks' as ProductCategory, sub: 'Sữa hạt', icon: 'emoji_food_beverage' },
              { label: 'Cà phê', cat: 'drinks' as ProductCategory, sub: 'Cà phê', icon: 'coffee' },
              { label: 'Cacao & Matcha', cat: 'drinks' as ProductCategory, sub: 'Cacao & Matcha', icon: 'spa' },
              { label: 'Trà nguyên bản', cat: 'drinks' as ProductCategory, sub: 'Trà nguyên bản', icon: 'eco' },
              { label: 'Bánh ngọt', cat: 'pastries' as ProductCategory, sub: 'Tất cả', icon: 'bakery_dining' },
              { label: 'Trà khô & Quà tặng', cat: 'tea-gifts' as ProductCategory, sub: 'Tất cả', icon: 'card_giftcard' },
              { label: 'Phụ kiện', cat: 'accessories' as ProductCategory, sub: 'Tất cả', icon: 'local_cafe' },
            ].map((item) => {
              const isSelected =
                isCatalogView &&
                category === item.cat &&
                (item.sub === 'Tất cả' ? subCategory === 'Tất cả' : subCategory === item.sub);
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => {
                    setTagFilter('Tất cả');
                    handleSetCategory(item.cat, true, item.sub);
                  }}
                  className={`px-4 py-2 rounded-full text-xs sm:text-sm font-semibold whitespace-nowrap transition-all cursor-pointer inline-flex items-center gap-1.5 shrink-0 ${
                    isSelected
                      ? 'bg-[#2C4C35] text-[#FAF6EE] shadow-sm'
                      : 'bg-[#FFFDF9]/90 text-[#464039] border border-[#D9D0C3] hover:border-[#2C4C35] hover:text-[#191310]'
                  }`}
                >
                  <span className="material-symbols-outlined text-[15px]">{item.icon}</span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </section>

      {!isCatalogView ? (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12">
          {/* Ngữ cảnh thời gian thực (tách biệt >= 48px bằng mb-12) */}
          <TimeContextBanner timeContext={timeContext} loading={primaryLoading} />

          {/* PHẦN A: GỢI Ý THÔNG MINH (Horizontal Slider 4-5 món) */}
          <SmartRecommendationCarousel
            eyebrow={
              user.isSignedIn
                ? `Phần A · Dành riêng cho ${shortMemberName}`
                : 'Phần A · Gợi ý thông minh'
            }
            title={user.isSignedIn ? 'Dành riêng cho bạn' : 'Gợi ý theo khung giờ'}
            subtitle={
              timeContext
                ? `${timeContext.subtitle} — mỗi món được tuyển chọn theo hương vị riêng hợp với lúc này.`
                : user.isSignedIn
                ? 'Được cá nhân hóa từ hồ sơ khẩu vị và lịch sử thưởng thức của riêng bạn.'
                : 'Những thức uống thủ công và bánh nướng được khách ghé DAU yêu thích nhất.'
            }
            items={primaryRecs}
            loading={primaryLoading}
            disableOrdering={isOrderingDisabled}
            badgeMode={user.isSignedIn ? 'match' : 'bestseller'}
            actionLabel={user.isSignedIn && onNavigate ? 'Hồ sơ khẩu vị →' : undefined}
            onActionClick={user.isSignedIn && onNavigate ? () => onNavigate('for-you') : undefined}
            onSelectProduct={handleInspectProduct}
            onQuickAdd={onQuickAdd}
            onTrackClick={handleTrackRecommendedClick}
          />

          {/* PHẦN B: BỘ SƯU TẬP (Collections - Sinh động từ mảng categories) */}
          <section
            aria-label="Bộ sưu tập Thực đơn DAU Tea"
            className="mt-16 sm:mt-20 space-y-10"
          >
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#DCD2C2] pb-5">
              <div className="space-y-1.5">
                <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[#9E2A2B] block">
                  Phần B · Bộ sưu tập
                </span>
                <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#191310] leading-tight">
                  Bộ sưu tập Hương vị Thủ công
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm font-semibold text-[#2C4C35]">
                <button
                  type="button"
                  onClick={() => handleSetCategory('tea-gifts', true)}
                  className="hover:underline underline-offset-4 cursor-pointer whitespace-nowrap"
                >
                  Trà khô &amp; Quà tặng ({categoryCounts['tea-gifts']}) →
                </button>
                <span aria-hidden="true" className="text-[#857C71]">
                  ·
                </span>
                <button
                  type="button"
                  onClick={() => handleSetCategory('accessories', true)}
                  className="hover:underline underline-offset-4 cursor-pointer whitespace-nowrap"
                >
                  Phụ kiện pha chế ({categoryCounts.accessories}) →
                </button>
              </div>
            </div>

            <div className="space-y-12">
              {dynamicCollections.map((col) => (
                <CollectionSection
                  key={col.key}
                  seriesLabel={col.seriesLabel}
                  title={col.title}
                  subtitle={col.subtitle}
                  description={col.description}
                  coverImage={col.coverImage}
                  theme={col.theme}
                  items={col.items}
                  totalInCollection={col.totalInCollection}
                  disableOrdering={isOrderingDisabled}
                  onExploreCollection={() =>
                    handleSetCategory(col.category, true, col.presetSubCategory)
                  }
                  onSelectProduct={handleInspectProduct}
                  onQuickAdd={handleQuickAddWithTracking}
                />
              ))}
            </div>
          </section>
        </div>
      ) : (
        /* CHẾ ĐỘ LỌC & XEM TOÀN BỘ THỰC ĐƠN (Responsive 1 / 2 / 4 cột) */
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <button
                type="button"
                onClick={handleReturnToOverview}
                className="text-xs font-semibold text-[#2C4C35] hover:underline inline-flex items-center gap-1 cursor-pointer mb-1"
              >
                <span className="material-symbols-outlined text-[15px]">arrow_back</span>
                <span>Quay lại Thực đơn Bộ sưu tập</span>
              </button>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#191310]">
                {activeCategoryMeta ? activeCategoryMeta.title : 'TOÀN BỘ THỰC ĐƠN DAU TEA'}
              </h2>
              {activeCategoryMeta && (
                <p className="font-prose text-sm text-[#564F47] max-w-2xl">
                  {activeCategoryMeta.description}
                </p>
              )}
            </div>

            <select
              value={sortBy}
              onChange={(e) =>
                setSortBy(
                  e.target.value as
                    | 'recommended'
                    | 'featured'
                    | 'price-asc'
                    | 'price-desc'
                    | 'rating'
                )
              }
              aria-label="Sắp xếp sản phẩm"
              className="px-4 py-2.5 rounded-full bg-[#FFFDF9] border border-[#D9D0C3] text-sm font-medium text-[#191310] focus:outline-none focus:border-[#2C4C35] cursor-pointer self-start sm:self-auto"
            >
              <option value="recommended">Sắp xếp: Hợp gu của bạn</option>
              <option value="featured">Sắp xếp: Bán chạy → Món mới</option>
              <option value="rating">Sắp xếp: Đánh giá cao nhất</option>
              <option value="price-asc">Giá: Thấp đến Cao</option>
              <option value="price-desc">Giá: Cao đến Thấp</option>
            </select>
          </div>

          {/* Thanh bộ lọc danh mục, nhóm món & gu vị giác */}
          <div className="bg-[#F4EEE3] rounded-3xl p-5 border border-[#D9D0C3] space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => handleSetCategory(cat.id, true)}
                  className={`px-4 py-2 rounded-full text-xs sm:text-sm font-semibold transition-all cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap ${
                    category === cat.id
                      ? 'bg-[#191310] text-[#FAF6EE] shadow-sm'
                      : 'bg-[#FFFDF9] text-[#564F47] hover:text-[#191310] border border-[#D9D0C3]'
                  }`}
                >
                  <span className="material-symbols-outlined text-[16px]">{cat.icon}</span>
                  <span>{cat.label}</span>
                  <span
                    className={`font-mono-num text-[11px] px-1.5 rounded-full ${
                      category === cat.id
                        ? 'bg-white/15 text-[#E6C69F]'
                        : 'bg-[#F4EEE3] text-[#564F47]'
                    }`}
                  >
                    {cat.count}
                  </span>
                </button>
              ))}
            </div>

            {availableSubCategories.length > 2 && (
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-3 border-t border-[#D9D0C3]/80">
                <span className="font-editorial italic text-sm text-[#5A4636] shrink-0 mr-1">
                  Nhóm món:
                </span>
                {availableSubCategories.map((sub) => (
                  <button
                    key={sub.label}
                    type="button"
                    onClick={() => setSubCategory(sub.label)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                      subCategory === sub.label
                        ? 'bg-[#C78B4E]/25 text-[#191310] border border-[#C78B4E]/60'
                        : 'bg-[#FFFDF9] text-[#564F47] hover:text-[#191310] border border-[#D9D0C3]/70'
                    }`}
                  >
                    <span>{sub.label}</span>
                    <span className="font-mono-num text-[10px] opacity-75">{sub.count}</span>
                  </button>
                ))}
              </div>
            )}

            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
              <span className="font-editorial italic text-sm text-[#5A4636] shrink-0 mr-1">
                Lọc theo gu:
              </span>
              {tasteTags.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTagFilter(t)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    tagFilter === t
                      ? 'bg-[#2C4C35] text-[#FAF6EE] font-semibold'
                      : 'bg-[#FFFDF9] text-[#564F47] hover:text-[#191310] border border-[#D9D0C3]/70'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          {/* Lưới sản phẩm 1 / 2 / 4 cột responsive */}
          {filteredProducts.length === 0 ? (
            <div className="bg-[#FFFDF9] rounded-3xl p-12 text-center border border-[#D9D0C3] space-y-4">
              <span className="material-symbols-outlined text-4xl text-[#C78B4E]">local_cafe</span>
              <h3 className="font-display text-xl font-bold text-[#191310]">
                Không tìm thấy món phù hợp với bộ lọc hiện tại
              </h3>
              <div className="flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setSubCategory('Tất cả');
                    setTagFilter('Tất cả');
                    setSearchTerm('');
                  }}
                  className="px-5 py-2.5 rounded-full bg-[#2C4C35] text-[#FAF6EE] text-sm font-semibold cursor-pointer"
                >
                  Xóa bộ lọc tìm kiếm
                </button>
                <button
                  type="button"
                  onClick={handleReturnToOverview}
                  className="px-5 py-2.5 rounded-full border border-[#D9D0C3] text-[#191310] text-sm font-semibold cursor-pointer"
                >
                  Về danh mục Thực đơn
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs font-semibold text-[#564F47]">
                  Hiển thị{' '}
                  <span className="font-mono-num text-[#2C4C35] font-bold">
                    {filteredProducts.length}
                  </span>{' '}
                  món thủ công
                </p>
                {(subCategory !== 'Tất cả' || tagFilter !== 'Tất cả' || searchTerm.trim()) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSubCategory('Tất cả');
                      setTagFilter('Tất cả');
                      setSearchTerm('');
                    }}
                    className="text-xs font-semibold text-[#9E2A2B] hover:underline cursor-pointer"
                  >
                    Đặt lại bộ lọc phụ
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                {filteredProducts.map((product) => {
                  const rank = rankedResultsMap.get(product.id);
                  const catalogBadge =
                    rank?.dynamicTag === 'Hợp gu bạn' && rank?.matchPercent
                      ? `Hợp gu ${rank.matchPercent}%`
                      : rank?.dynamicTag || undefined;
                  return (
                    <ProductCardMinimal
                      key={product.id}
                      product={product}
                      badgeLabel={catalogBadge}
                      reasonLine={sortBy === 'recommended' ? rank?.reasonLine : undefined}
                      disableOrdering={isOrderingDisabled}
                      onSelectProduct={handleSelectWithTracking}
                      onQuickAdd={handleQuickAddWithTracking}
                    />
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
