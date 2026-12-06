import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LogIn, Sparkles, UserCheck } from 'lucide-react';
import {
  ForYouRecommendationItem,
  InteractionAction,
  InteractionSource,
  Product,
  ScreenRoute,
  TastePreferences,
  TrendingProductItem,
  UserProfile,
} from '../types';
import { SafeImage } from '../components/SafeImage';
import { PreferencePanel } from '../components/for-you/PreferencePanel';
import { ProductGrid } from '../components/for-you/ProductGrid';
import { RecentlyViewed } from '../components/for-you/RecentlyViewed';
import { RecommendationShelf } from '../components/for-you/RecommendationShelf';
import { TrendingSection } from '../components/for-you/TrendingSection';

interface ForYouPageProps {
  user: UserProfile;
  guestSessionId: string;
  disableOrdering?: boolean;
  onSelectProduct: (productId: string) => void;
  onQuickAdd: (product: Product) => void;
  onUpdateTastePreferences?: (
    prefs: TastePreferences,
    silent?: boolean
  ) => Promise<void> | void;
  onNavigate: (route: ScreenRoute) => void;
  onOpenAuth?: () => void;
  onTrackInteraction?: (
    productId: string,
    action: InteractionAction,
    source: InteractionSource,
    isRecommended?: boolean
  ) => void;
}

const DEFAULT_TASTE_PREFS: TastePreferences = {
  caffeineStrength: 2,
  sweetness: 2,
  sourness: 3,
  milkType: 'none',
};

const PAGE_LIMIT = 14;
const COLLECTION_LIMIT = 10;

type CollectionKind = 'collaborative' | 'discovery';

interface CollectionState {
  items: Product[];
  total: number;
  hasMore: boolean;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
}

const EMPTY_COLLECTION: CollectionState = {
  items: [],
  total: 0,
  hasMore: false,
  loading: true,
  loadingMore: false,
  error: null,
};

export const ForYouPage: React.FC<ForYouPageProps> = ({
  user,
  guestSessionId,
  disableOrdering = false,
  onSelectProduct,
  onQuickAdd,
  onUpdateTastePreferences,
  onNavigate,
  onOpenAuth,
  onTrackInteraction,
}) => {
  const isOrderingDisabled = Boolean(
    disableOrdering || (user.isSignedIn && user.accountStatus === 'suspended')
  );
  const [tastePrefs, setTastePrefs] = useState<TastePreferences>(
    user.tastePreferences || DEFAULT_TASTE_PREFS
  );
  const [isSyncingPrefs, setIsSyncingPrefs] = useState(false);

  const [forYouItems, setForYouItems] = useState<ForYouRecommendationItem[]>([]);
  const [forYouTotal, setForYouTotal] = useState(0);
  const [forYouHasMore, setForYouHasMore] = useState(false);
  const [forYouLoading, setForYouLoading] = useState(true);
  const [forYouLoadingMore, setForYouLoadingMore] = useState(false);
  const [forYouError, setForYouError] = useState<string | null>(null);

  const [recentItems, setRecentItems] = useState<Product[]>([]);
  const [recentLoading, setRecentLoading] = useState(true);

  const [trendingItems, setTrendingItems] = useState<TrendingProductItem[]>([]);
  const [trendingLoading, setTrendingLoading] = useState(true);
  const [similarItems, setSimilarItems] = useState<Product[]>([]);
  const [similarHasMore, setSimilarHasMore] = useState(false);
  const [similarLoading, setSimilarLoading] = useState(false);
  const [similarLoadingMore, setSimilarLoadingMore] = useState(false);
  const [similarError, setSimilarError] = useState<string | null>(null);
  const [collections, setCollections] = useState<Record<CollectionKind, CollectionState>>({
    collaborative: { ...EMPTY_COLLECTION },
    discovery: { ...EMPTY_COLLECTION },
  });
  const [similarToProduct, setSimilarToProduct] = useState<Product | null>(null);

  const fetchSeqRef = useRef(0);

  useEffect(() => {
    if (user.tastePreferences) {
      setTastePrefs(user.tastePreferences);
    }
  }, [user.tastePreferences]);

  const buildActorParams = useCallback(
    (extra?: Record<string, string | number>) => {
      const params = new URLSearchParams();
      if (user.isSignedIn && user.id) {
        params.set('userId', user.id);
      }
      if (guestSessionId) {
        params.set('sessionId', guestSessionId);
      }
      if (extra) {
        Object.entries(extra).forEach(([k, v]) => params.set(k, String(v)));
      }
      return params.toString();
    },
    [user.isSignedIn, user.id, guestSessionId]
  );

  const priorityFieldRef = useRef<keyof TastePreferences | undefined>(undefined);

  const fetchForYouRecommendations = useCallback(
    async (
      offset = 0,
      append = false,
      prefsOverride?: TastePreferences,
      priorityField?: keyof TastePreferences
    ) => {
      const seq = ++fetchSeqRef.current;
      if (append) {
        setForYouLoadingMore(true);
      } else {
        setForYouLoading(true);
        setForYouError(null);
      }

      try {
        const extra: Record<string, string | number> = {
          limit: PAGE_LIMIT,
          offset,
        };
        extra.prefs = JSON.stringify(prefsOverride || tastePrefs);
        const resolvedPriority = priorityField || priorityFieldRef.current;
        if (resolvedPriority) {
          extra.priority = resolvedPriority;
        }
        const query = buildActorParams(extra);
        const res = await fetch(`/api/recommend/for-you?${query}`);
        if (!res.ok) {
          throw new Error('Không thể tải danh sách gợi ý cá nhân hóa.');
        }
        const data = await res.json();
        if (seq !== fetchSeqRef.current) return;

        const nextItems: ForYouRecommendationItem[] = Array.isArray(data.items)
          ? data.items
          : [];
        setForYouItems((prev) => (append ? [...prev, ...nextItems] : nextItems));
        setForYouTotal(Number(data.pagination?.total ?? nextItems.length));
        setForYouHasMore(Boolean(data.pagination?.hasMore));
        setForYouError(null);
      } catch (err) {
        if (seq !== fetchSeqRef.current) return;
        setForYouError(
          err instanceof Error
            ? err.message
            : 'Đã có lỗi xảy ra khi tải gợi ý Dành riêng cho bạn.'
        );
      } finally {
        if (seq === fetchSeqRef.current) {
          setForYouLoading(false);
          setForYouLoadingMore(false);
        }
      }
    },
    [buildActorParams, tastePrefs]
  );

  const fetchRecentlyViewed = useCallback(async () => {
    setRecentLoading(true);
    try {
      const query = buildActorParams({ limit: 5 });
      const res = await fetch(`/api/recommend/recently-viewed?${query}`);
      if (!res.ok) throw new Error('Lỗi tải lịch sử xem');
      const data = await res.json();
      setRecentItems(Array.isArray(data.items) ? data.items : []);
    } catch {
      setRecentItems([]);
    } finally {
      setRecentLoading(false);
    }
  }, [buildActorParams]);

  const fetchTrending = useCallback(async () => {
    setTrendingLoading(true);
    try {
      const res = await fetch('/api/recommend/trending?limit=4');
      if (!res.ok) throw new Error('Lỗi tải xu hướng');
      const data = await res.json();
      setTrendingItems(Array.isArray(data.items) ? data.items : []);
    } catch {
      setTrendingItems([]);
    } finally {
      setTrendingLoading(false);
    }
  }, []);

  const fetchSimilar = useCallback(
    async (productId: string, offset = 0, append = false) => {
      if (append) setSimilarLoadingMore(true);
      else {
        setSimilarLoading(true);
        setSimilarError(null);
      }
      try {
        const params = new URLSearchParams({ limit: String(COLLECTION_LIMIT), offset: String(offset) });
        const res = await fetch(`/api/recommend/similar/${encodeURIComponent(productId)}?${params}`);
        if (!res.ok) throw new Error('Không thể tải các món tương tự.');
        const data = await res.json();
        const nextItems: Product[] = Array.isArray(data.similar)
          ? data.similar.map((item: { product: Product }) => item.product)
          : [];
        setSimilarItems((previous) => (append ? [...previous, ...nextItems] : nextItems));
        setSimilarHasMore(Boolean(data.pagination?.hasMore));
      } catch (err) {
        setSimilarError(
          err instanceof Error ? err.message : 'Đã xảy ra lỗi khi tải món tương tự.'
        );
        if (!append) setSimilarItems([]);
      } finally {
        setSimilarLoading(false);
        setSimilarLoadingMore(false);
      }
    },
    []
  );

  const fetchCollection = useCallback(
    async (kind: CollectionKind, offset = 0, append = false) => {
      setCollections((previous) => ({
        ...previous,
        [kind]: {
          ...previous[kind],
          loading: !append,
          loadingMore: append,
          error: null,
        },
      }));
      try {
        const params = new URLSearchParams(
          buildActorParams({
            kind,
            limit: COLLECTION_LIMIT,
            offset,
            prefs: JSON.stringify(tastePrefs),
          })
        );
        const res = await fetch(`/api/recommend/collections?${params}`);
        if (!res.ok) throw new Error('Không thể tải bộ sưu tập gợi ý.');
        if (!res.headers.get('content-type')?.includes('application/json')) {
          throw new Error('Máy chủ chưa nạp API gợi ý mới. Hãy khởi động lại `npm run dev`.');
        }
        const data = await res.json();
        const nextItems: Product[] = Array.isArray(data.items)
          ? data.items.map((item: { product: Product }) => item.product)
          : [];
        setCollections((previous) => ({
          ...previous,
          [kind]: {
            items: append ? [...previous[kind].items, ...nextItems] : nextItems,
            total: Number(data.pagination?.total ?? nextItems.length),
            hasMore: Boolean(data.pagination?.hasMore),
            loading: false,
            loadingMore: false,
            error: null,
          },
        }));
      } catch (err) {
        setCollections((previous) => ({
          ...previous,
          [kind]: {
            ...previous[kind],
            loading: false,
            loadingMore: false,
            error:
              err instanceof Error ? err.message : 'Đã xảy ra lỗi khi tải bộ sưu tập gợi ý.',
          },
        }));
      }
    },
    [buildActorParams, tastePrefs]
  );

  useEffect(() => {
    void fetchForYouRecommendations(0, false, tastePrefs);
    void fetchRecentlyViewed();
    void fetchTrending();
  }, [fetchForYouRecommendations, fetchRecentlyViewed, fetchTrending, tastePrefs]);

  useEffect(() => {
    void fetchCollection('collaborative');
    void fetchCollection('discovery');
  }, [fetchCollection]);

  useEffect(() => {
    const mostRecent = recentItems[0] || null;
    setSimilarToProduct(mostRecent);
    if (mostRecent) {
      void fetchSimilar(mostRecent.id);
    } else {
      setSimilarItems([]);
      setSimilarHasMore(false);
      setSimilarLoading(false);
    }
  }, [recentItems, fetchSimilar]);

  const handleDebouncedPrefsChange = useCallback(
    async (nextPrefs: TastePreferences, changedField?: keyof TastePreferences) => {
      priorityFieldRef.current = changedField;
      setTastePrefs(nextPrefs);
      setIsSyncingPrefs(true);
      try {
        if (user.isSignedIn) {
          if (onUpdateTastePreferences) {
            await onUpdateTastePreferences(nextPrefs, true);
          } else {
            const response = await fetch('/api/user/preferences', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                userId: user.id,
                sessionId: guestSessionId,
                tastePreferences: nextPrefs,
                tasteTags: user.tasteTags,
              }),
            });
            if (!response.ok) {
              throw new Error('Không thể lưu khẩu vị của bạn.');
            }
          }
        }
      } finally {
        setIsSyncingPrefs(false);
      }
    },
    [
      onUpdateTastePreferences,
      user.isSignedIn,
      user.id,
      user.tasteTags,
      guestSessionId,
    ]
  );

  const handleSelectWithTracking = useCallback(
    (productId: string, isRecommended: boolean) => {
      onTrackInteraction?.(productId, 'click', 'for_you', isRecommended);
      onSelectProduct(productId);
    },
    [onSelectProduct, onTrackInteraction]
  );

  const handleQuickAddWithTracking = useCallback(
    (product: Product, isRecommended: boolean) => {
      onTrackInteraction?.(product.id, 'add_to_cart', 'for_you', isRecommended);
      onQuickAdd(product);
    },
    [onQuickAdd, onTrackInteraction]
  );

  return (
    <div className="min-h-screen bg-zen-beige pb-24">
      <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-12 pt-8 sm:pt-12 space-y-12">
        {/* 1. Header Cá Nhân Hóa */}
        <header className="rounded-[2rem] bg-[#f5efe4] border border-[#2c4c35]/15 p-6 sm:p-9 shadow-[0_12px_36px_rgba(25,19,16,0.05)]">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex items-start sm:items-center gap-4 sm:gap-5">
              {user.isSignedIn ? (
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full overflow-hidden border-2 border-[#2c4c35]/25 bg-[#e5dccf] shrink-0 shadow-sm">
                  <SafeImage
                    src={user.avatar}
                    alt={user.name}
                    className="w-full h-full object-cover"
                    fallbackLabel={user.name.slice(0, 2).toUpperCase()}
                  />
                </div>
              ) : (
                <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-[#2c4c35]/10 text-[#2c4c35] flex items-center justify-center shrink-0">
                  <Sparkles className="w-7 h-7" />
                </div>
              )}

              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-[#2c4c35] mb-1.5">
                  <UserCheck className="w-3.5 h-3.5 text-[#c78b4e]" />
                  <span>
                    {user.isSignedIn
                      ? `${user.tier} · Minh bạch hóa gợi ý (XAI)`
                      : 'Trải nghiệm cá nhân hóa DAU Tea'}
                  </span>
                </div>

                <h1 className="font-display text-2xl sm:text-4xl font-bold text-espresso leading-tight">
                  {user.isSignedIn
                    ? `Chào ${user.name}, đây là gu của bạn hôm nay!`
                    : 'Khám phá gu của bạn'}
                </h1>

                <p className="font-prose text-sm text-on-surface-variant mt-2 max-w-2xl leading-relaxed">
                  {user.isSignedIn
                    ? 'Mỗi thức uống được chấm điểm từ hồ sơ khẩu vị, lịch sử thưởng trà và xu hướng cộng đồng — kèm giải thích rõ ràng vì sao món này hợp với bạn.'
                    : 'Điều chỉnh thanh trượt vị giác bên dưới để xem ngay các gợi ý phù hợp, hoặc đăng nhập để DAU Tea ghi nhớ lịch sử đặt món của riêng bạn.'}
                </p>
              </div>
            </div>

            {!user.isSignedIn && (
              <div className="shrink-0">
                <button
                  type="button"
                  onClick={() => (onOpenAuth ? onOpenAuth() : onNavigate('auth'))}
                  className="min-h-[46px] px-6 py-3 rounded-full bg-[#2c4c35] text-[#faf6ee] hover:bg-[#233d2a] text-sm font-semibold inline-flex items-center gap-2 shadow-sm transition-colors cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  <span>Đăng nhập để cá nhân hóa</span>
                </button>
              </div>
            )}
          </div>
        </header>

        {/* 2. Thanh Tinh Chỉnh Khẩu Vị (Live Preferences) */}
        <PreferencePanel
          preferences={tastePrefs}
          isSyncing={isSyncingPrefs}
          isSignedIn={user.isSignedIn}
          onDebouncedChange={handleDebouncedPrefsChange}
        />

        <p className="text-sm text-on-surface-variant -mt-8">
          {user.isSignedIn
            ? 'Khẩu vị đã lưu trong hồ sơ của bạn.'
            : 'Đăng nhập để lưu gu của bạn. Khẩu vị hiện tại chỉ dùng thử trong phiên này.'}{' '}
          Đang hiển thị kết quả dựa trên gu: Độ đậm {tastePrefs.caffeineStrength}/5, Độ ngọt{' '}
          {tastePrefs.sweetness}/5, Độ chua {tastePrefs.sourness}/5,{' '}
          {tastePrefs.milkType === 'none'
            ? 'Không sữa'
            : tastePrefs.milkType === 'plant'
            ? 'Sữa hạt'
            : 'Sữa tươi'}
          .
        </p>

        {/* 3. Grid Gợi Ý Chính + Explainable AI (XAI) */}
        <ProductGrid
          items={forYouItems}
          totalCount={forYouTotal}
          loading={forYouLoading}
          loadingMore={forYouLoadingMore}
          error={forYouError}
          hasMore={forYouHasMore}
          disableOrdering={isOrderingDisabled}
          onRetry={() => void fetchForYouRecommendations(0, false)}
          onLoadMore={() => void fetchForYouRecommendations(forYouItems.length, true)}
          onSelectProduct={(pid) => handleSelectWithTracking(pid, true)}
          onQuickAdd={(prod) => handleQuickAddWithTracking(prod, true)}
        />

        {similarToProduct && (
          <RecommendationShelf
            title={`Vì bạn vừa xem ${similarToProduct.name}`}
            subtitle="Khám phá thêm những món có hương vị và đặc trưng tương tự."
            items={similarItems}
            loading={similarLoading}
            loadingMore={similarLoadingMore}
            hasMore={similarHasMore}
            error={similarError}
            disableOrdering={isOrderingDisabled}
            onLoadMore={() => void fetchSimilar(similarToProduct.id, similarItems.length, true)}
            onSelectProduct={(pid) => handleSelectWithTracking(pid, true)}
            onQuickAdd={(product) => handleQuickAddWithTracking(product, true)}
          />
        )}

        <RecommendationShelf
          title="Người có gu giống bạn cũng thích"
          subtitle="Xếp hạng từ tín hiệu mua chung và tương tác của cộng đồng."
          items={collections.collaborative.items}
          loading={collections.collaborative.loading}
          loadingMore={collections.collaborative.loadingMore}
          hasMore={collections.collaborative.hasMore}
          error={collections.collaborative.error}
          disableOrdering={isOrderingDisabled}
          onLoadMore={() =>
            void fetchCollection(
              'collaborative',
              collections.collaborative.items.length,
              true
            )
          }
          onSelectProduct={(pid) => handleSelectWithTracking(pid, true)}
          onQuickAdd={(product) => handleQuickAddWithTracking(product, true)}
        />

        <RecommendationShelf
          title="Khám phá hương vị mới"
          subtitle="Món chưa từng mua, ưu tiên những lựa chọn gần với khẩu vị của bạn."
          items={collections.discovery.items}
          loading={collections.discovery.loading}
          loadingMore={collections.discovery.loadingMore}
          hasMore={collections.discovery.hasMore}
          error={collections.discovery.error}
          disableOrdering={isOrderingDisabled}
          onLoadMore={() =>
            void fetchCollection('discovery', collections.discovery.items.length, true)
          }
          onSelectProduct={(pid) => handleSelectWithTracking(pid, true)}
          onQuickAdd={(product) => handleQuickAddWithTracking(product, true)}
        />

        {/* 4. Bạn đã xem gần đây */}
        <RecentlyViewed
          items={recentItems}
          loading={recentLoading}
          disableOrdering={isOrderingDisabled}
          onSelectProduct={(pid) => handleSelectWithTracking(pid, false)}
          onQuickAdd={(prod) => handleQuickAddWithTracking(prod, false)}
          onBrowseMenu={() => onNavigate('menu')}
        />

        {/* 5. Mọi người đang uống gì hôm nay? (Trending 24h) */}
        <TrendingSection
          items={trendingItems}
          loading={trendingLoading}
          disableOrdering={isOrderingDisabled}
          onSelectProduct={(pid) => handleSelectWithTracking(pid, true)}
          onQuickAdd={(prod) => handleQuickAddWithTracking(prod, true)}
        />
      </div>
    </div>
  );
};
