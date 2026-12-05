import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  InteractionAction,
  Product,
  ScreenRoute,
  TastePreferences,
  UserProfile,
} from '../types';
import { formatVnd } from '../data/dauData';
import {
  getProductAttributes,
  inferTasteProfileFromLikes,
} from '../utils/recommendationEngine';
import { SafeImage } from '../components/SafeImage';

interface SwipeCardsPageProps {
  user: UserProfile;
  guestSessionId?: string;
  onNavigate: (route: ScreenRoute) => void;
  onSwipeRecorded?: (productId: string, action: 'like' | 'dislike') => void;
  onApplyTasteProfile?: (
    inferredTags: string[],
    inferredPrefs?: TastePreferences
  ) => void;
}

const CAFFEINE_LABELS: Record<'none' | 'low' | 'medium' | 'high', string> = {
  none: 'Không caffeine',
  low: 'Caffeine nhẹ',
  medium: 'Caffeine vừa',
  high: 'Tỉnh táo cao',
};

export const SwipeCardsPage: React.FC<SwipeCardsPageProps> = ({
  user,
  guestSessionId,
  onNavigate,
  onSwipeRecorded,
  onApplyTasteProfile,
}) => {
  const [deck, setDeck] = useState<Product[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [currentIndex, setCurrentIndex] = useState<number>(0);

  const [likedProducts, setLikedProducts] = useState<Product[]>([]);
  const [serverTags, setServerTags] = useState<string[] | null>(null);
  const [serverPrefs, setServerPrefs] = useState<TastePreferences | null>(null);
  const [isCompleted, setIsCompleted] = useState<boolean>(false);

  // Pure CSS Pointer Drag & Fly-off State
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [exitDirection, setExitDirection] = useState<'left' | 'right' | null>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const swipeLockRef = useRef<boolean>(false);

  const fetchDeck = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    setCurrentIndex(0);
    setLikedProducts([]);
    setServerTags(null);
    setServerPrefs(null);
    setIsCompleted(false);

    try {
      const params = new URLSearchParams({ limit: '10' });
      if (user.isSignedIn && user.id) {
        params.set('userId', user.id);
      } else if (guestSessionId) {
        params.set('sessionId', guestSessionId);
      }
      const res = await fetch(`/api/recommend/swipe-deck?${params.toString()}`);
      if (!res.ok) throw new Error('Không thể tải bộ thẻ khám phá khẩu vị');
      const data = await res.json();
      const rawItems = Array.isArray(data?.items) ? data.items : [];
      const items: Product[] = rawItems
        .map(
          (
            entry:
              | Product
              | { product?: Product; attributes?: Product['attributes'] }
          ): Product | null => {
            if (entry && 'product' in entry && entry.product) {
              return {
                ...entry.product,
                attributes: entry.attributes || entry.product.attributes,
              };
            }
            return (entry as Product) || null;
          }
        )
        .filter((p: Product | null): p is Product => Boolean(p && p.id));
      setDeck(items);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Có lỗi xảy ra khi tải thẻ khám phá gu.'
      );
    } finally {
      setLoading(false);
    }
  }, [user.isSignedIn, user.id, guestSessionId]);

  useEffect(() => {
    void fetchDeck();
  }, [fetchDeck]);

  // Auto redirect to home shortly after completion so user immediately sees updated recommendations
  useEffect(() => {
    if (!isCompleted) return;
    const timer = window.setTimeout(() => {
      onNavigate('home');
    }, 2800);
    return () => window.clearTimeout(timer);
  }, [isCompleted, onNavigate]);

  const finishDeck = useCallback(
    (finalLikes: Product[], latestTags: string[] | null, latestPrefs: TastePreferences | null) => {
      const computed = inferTasteProfileFromLikes(finalLikes);
      const resolvedTags =
        latestTags && latestTags.length > 0 ? latestTags : computed.tasteTags;
      const resolvedPrefs = latestPrefs || computed.tastePreferences;

      if (resolvedTags.length > 0) {
        setServerTags(resolvedTags);
      }
      setServerPrefs(resolvedPrefs);
      onApplyTasteProfile?.(resolvedTags, resolvedPrefs);
      setIsCompleted(true);
    },
    [onApplyTasteProfile]
  );

  const commitSwipe = useCallback(
    async (direction: 'left' | 'right') => {
      if (swipeLockRef.current || currentIndex >= deck.length) return;
      const card = deck[currentIndex];
      if (!card) return;

      swipeLockRef.current = true;
      setExitDirection(direction);
      setIsDragging(false);

      const action: InteractionAction = direction === 'right' ? 'like' : 'dislike';
      const nextLikes = direction === 'right' ? [...likedProducts, card] : likedProducts;
      if (direction === 'right') {
        setLikedProducts(nextLikes);
      }
      onSwipeRecorded?.(card.id, action as 'like' | 'dislike');

      let nextTags = serverTags;
      let nextPrefs = serverPrefs;

      const actorId = user.isSignedIn ? user.id : guestSessionId || 'dau_sess_default';
      const interactionPromise = fetch('/api/interactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: actorId,
          sessionId: guestSessionId,
          product_id: card.id,
          action,
          source: 'swipe',
          is_recommended: true,
        }),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data?.inferredTasteTags && Array.isArray(data.inferredTasteTags)) {
            nextTags = data.inferredTasteTags;
            setServerTags(data.inferredTasteTags);
          }
          if (data?.inferredPreferences) {
            nextPrefs = data.inferredPreferences;
            setServerPrefs(data.inferredPreferences);
          }
        })
        .catch(() => undefined);

      window.setTimeout(async () => {
        await interactionPromise;
        setDragOffset({ x: 0, y: 0 });
        setExitDirection(null);

        const nextIdx = currentIndex + 1;
        setCurrentIndex(nextIdx);
        swipeLockRef.current = false;

        if (nextIdx >= deck.length) {
          finishDeck(nextLikes, nextTags, nextPrefs);
        }
      }, 240);
    },
    [
      currentIndex,
      deck,
      likedProducts,
      onSwipeRecorded,
      serverTags,
      serverPrefs,
      user.isSignedIn,
      user.id,
      guestSessionId,
      finishDeck,
    ]
  );

  // Keyboard support (Left/Right arrow) for desktop accessibility
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (loading || isCompleted || deck.length === 0) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        void commitSwipe('left');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        void commitSwipe('right');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [loading, isCompleted, deck.length, commitSwipe]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (swipeLockRef.current || isCompleted) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartRef.current = { x: e.clientX, y: e.clientY };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || !dragStartRef.current || swipeLockRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = (e.clientY - dragStartRef.current.y) * 0.28;
    setDragOffset({ x: dx, y: dy });
  };

  const handlePointerEnd = () => {
    if (!isDragging) return;
    setIsDragging(false);
    dragStartRef.current = null;

    if (dragOffset.x >= 85) {
      void commitSwipe('right');
    } else if (dragOffset.x <= -85) {
      void commitSwipe('left');
    } else {
      setDragOffset({ x: 0, y: 0 });
    }
  };

  const visibleCards = useMemo(
    () => deck.slice(currentIndex, currentIndex + 3),
    [deck, currentIndex]
  );

  const displayTags = useMemo(() => {
    if (serverTags && serverTags.length > 0) return serverTags;
    return inferTasteProfileFromLikes(likedProducts).tasteTags;
  }, [serverTags, likedProducts]);

  const swipeIntent: 'like' | 'dislike' | null =
    exitDirection === 'right' || dragOffset.x > 35
      ? 'like'
      : exitDirection === 'left' || dragOffset.x < -35
      ? 'dislike'
      : null;

  const intentOpacity = exitDirection
    ? 1
    : Math.min(1, Math.max(0, (Math.abs(dragOffset.x) - 25) / 80));

  const progressPercent =
    deck.length > 0 ? Math.round((Math.min(currentIndex, deck.length) / deck.length) * 100) : 0;

  return (
    <div className="min-h-[calc(100vh-5rem)] bg-artisan-tea-pattern py-8 sm:py-12 px-4 sm:px-6">
      <div className="max-w-xl mx-auto space-y-6">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-espresso hover:text-primary transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">arrow_back</span>
            <span>Quay lại Trang chủ</span>
          </button>

          {!loading && deck.length > 0 && !isCompleted && (
            <span className="font-mono-num text-xs font-bold text-espresso/80">
              {Math.min(currentIndex + 1, deck.length)} / {deck.length} món
            </span>
          )}
        </div>

        {/* Intro header */}
        {!isCompleted && (
          <div className="text-center space-y-2">
            <span className="font-editorial italic text-base sm:text-lg text-terracotta block">
              Khám phá khẩu vị cá nhân
            </span>
            <h1 className="font-display text-2xl sm:text-4xl font-bold text-espresso leading-tight">
              Vuốt để tìm món hợp gu bạn
            </h1>
            <p className="font-prose text-xs sm:text-sm text-on-surface-variant max-w-md mx-auto">
              Vuốt phải hoặc chạm ❤️ nếu bạn thích hương vị này — vuốt trái hoặc ❌ để bỏ qua.
            </p>
          </div>
        )}

        {/* Progress Bar */}
        {!loading && deck.length > 0 && !isCompleted && (
          <div className="w-full h-1.5 rounded-full bg-[#E3DACB] overflow-hidden">
            <div
              className="h-full bg-[#2C4C35] transition-all duration-300 ease-out"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        )}

        {/* Loading Skeleton */}
        {loading && (
          <div
            aria-busy="true"
            aria-label="Đang chuẩn bị bộ thẻ hương vị"
            className="rounded-[2rem] bg-surface-container-lowest border border-outline-variant/45 p-5 shadow-zen space-y-4 animate-pulse"
          >
            <div className="aspect-[4/3] w-full rounded-2xl bg-surface-container-low" />
            <div className="h-4 w-32 rounded bg-surface-container-low" />
            <div className="h-7 w-3/4 rounded bg-surface-container-low" />
            <div className="h-4 w-full rounded bg-surface-container-low" />
            <div className="grid grid-cols-2 gap-3 pt-2">
              <div className="h-10 rounded-xl bg-surface-container-low" />
              <div className="h-10 rounded-xl bg-surface-container-low" />
            </div>
          </div>
        )}

        {/* Error State */}
        {!loading && errorMsg && (
          <div className="rounded-[2rem] bg-surface-container-lowest border border-outline-variant/50 p-8 text-center space-y-4 shadow-zen">
            <span className="material-symbols-outlined text-[40px] text-terracotta">
              error_outline
            </span>
            <h2 className="font-display text-xl font-bold text-espresso">{errorMsg}</h2>
            <button
              type="button"
              onClick={() => void fetchDeck()}
              className="px-6 py-2.5 rounded-full bg-espresso text-[#faf4ea] text-sm font-semibold hover:bg-primary transition-colors cursor-pointer"
            >
              Thử lại
            </button>
          </div>
        )}

        {/* Empty Deck State */}
        {!loading && !errorMsg && deck.length === 0 && !isCompleted && (
          <div className="rounded-[2rem] bg-surface-container-lowest border border-outline-variant/50 p-8 text-center space-y-4 shadow-zen">
            <span className="material-symbols-outlined text-[42px] text-[#2C4C35]">
              verified
            </span>
            <h2 className="font-display text-2xl font-bold text-espresso">
              Bạn đã khám phá hết bộ thẻ hiện tại!
            </h2>
            <p className="text-sm text-on-surface-variant">
              Hệ thống đã có đủ dữ liệu gu thưởng thức của bạn để đề xuất những món hợp vị nhất.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="px-7 py-3 rounded-full bg-pastel-sage hover:bg-pastel-sage-hover text-[#132216] text-sm font-bold transition-colors cursor-pointer"
            >
              Xem gợi ý trên Trang chủ
            </button>
          </div>
        )}

        {/* Completion Screen */}
        {!loading && isCompleted && (
          <div className="rounded-[2rem] bg-surface-container-lowest border border-outline-variant/50 p-8 sm:p-10 text-center space-y-6 shadow-zen-lg">
            <div className="w-16 h-16 rounded-full bg-[#E6EFE4] text-[#2C4C35] mx-auto flex items-center justify-center">
              <span className="material-symbols-outlined text-[34px]">check_circle</span>
            </div>

            <div className="space-y-2">
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-espresso">
                Đã ghi nhận gu của bạn! Hãy xem gợi ý mới
              </h2>
              <p className="font-prose text-sm text-on-surface-variant">
                Bạn đã chọn thích <strong className="text-espresso">{likedProducts.length}</strong>{' '}
                hương vị. Đang chuyển về Trang chủ để cập nhật thực đơn dành riêng cho bạn...
              </p>
            </div>

            {displayTags.length > 0 && (
              <div className="flex flex-wrap items-center justify-center gap-2">
                {displayTags.map((tag) => (
                  <span
                    key={tag}
                    className="px-3.5 py-1.5 rounded-full bg-[#EFE7D8] text-espresso text-xs font-semibold capitalize"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}

            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => onNavigate('home')}
                className="w-full sm:w-auto px-7 py-3.5 rounded-full bg-pastel-sage hover:bg-pastel-sage-hover text-[#132216] text-sm font-bold transition-colors cursor-pointer"
              >
                Xem gợi ý mới ngay
              </button>
              <button
                type="button"
                onClick={() => void fetchDeck()}
                className="w-full sm:w-auto px-6 py-3.5 rounded-full border border-outline-variant text-espresso text-sm font-semibold hover:border-espresso transition-colors cursor-pointer"
              >
                Vuốt thêm bộ mới
              </button>
            </div>
          </div>
        )}

        {/* Stacked Swipe Deck */}
        {!loading && !errorMsg && !isCompleted && deck.length > 0 && currentIndex < deck.length && (
          <div className="space-y-7">
            <div className="relative h-[475px] sm:h-[510px] w-full select-none">
              {visibleCards
                .slice()
                .reverse()
                .map((card, reversedIdx) => {
                  const stackIndex = visibleCards.length - 1 - reversedIdx;
                  const isTop = stackIndex === 0;

                  const translateX = isTop
                    ? exitDirection === 'right'
                      ? 480
                      : exitDirection === 'left'
                      ? -480
                      : dragOffset.x
                    : 0;
                  const translateY = isTop
                    ? exitDirection
                      ? -24
                      : dragOffset.y
                    : stackIndex * 12;
                  const rotateDeg = isTop
                    ? exitDirection === 'right'
                      ? 18
                      : exitDirection === 'left'
                      ? -18
                      : dragOffset.x * 0.055
                    : 0;
                  const scale = isTop ? 1 : 1 - stackIndex * 0.04;
                  const opacity = isTop && exitDirection ? 0 : 1 - stackIndex * 0.14;

                  return (
                    <article
                      key={card.id}
                      onPointerDown={isTop ? handlePointerDown : undefined}
                      onPointerMove={isTop ? handlePointerMove : undefined}
                      onPointerUp={isTop ? handlePointerEnd : undefined}
                      onPointerCancel={isTop ? handlePointerEnd : undefined}
                      style={{
                        transform: `translate3d(${translateX}px, ${translateY}px, 0) rotate(${rotateDeg}deg) scale(${scale})`,
                        opacity,
                        zIndex: 30 - stackIndex,
                        touchAction: isTop ? 'none' : 'auto',
                        transition:
                          isTop && isDragging
                            ? 'none'
                            : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms ease',
                      }}
                      className={`absolute inset-0 rounded-[2rem] bg-surface-container-lowest border border-outline-variant/55 shadow-zen-lg overflow-hidden flex flex-col justify-between ${
                        isTop ? 'cursor-grab active:cursor-grabbing' : 'pointer-events-none'
                      }`}
                    >
                      {/* Photo & Live Swipe Stamp */}
                      {(() => {
                        const cardAttr = getProductAttributes(card);
                        const caffText = card.caffeineLevel
                          ? CAFFEINE_LABELS[card.caffeineLevel]
                          : cardAttr.hasCaffeine
                          ? 'Có caffeine'
                          : 'Không caffeine';
                        return (
                          <>
                            <div className="relative h-[56%] bg-surface-container-low overflow-hidden">
                              <SafeImage
                                src={card.image}
                                alt={card.name}
                                draggable={false}
                                className="w-full h-full object-cover pointer-events-none select-none"
                              />
                              <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent pointer-events-none" />

                              {isTop && swipeIntent === 'like' && (
                                <div
                                  style={{ opacity: intentOpacity }}
                                  className="absolute top-5 left-5 px-4 py-1.5 rounded-xl border-2 border-[#7ED88C] bg-[#132216]/80 text-[#9CF6A8] font-display text-lg font-bold tracking-wider -rotate-12 pointer-events-none"
                                >
                                  THÍCH ❤️
                                </div>
                              )}

                              {isTop && swipeIntent === 'dislike' && (
                                <div
                                  style={{ opacity: intentOpacity }}
                                  className="absolute top-5 right-5 px-4 py-1.5 rounded-xl border-2 border-[#FF8E82] bg-[#2D1411]/80 text-[#FFB4AB] font-display text-lg font-bold tracking-wider rotate-12 pointer-events-none"
                                >
                                  BỎ QUA ✕
                                </div>
                              )}

                              <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between text-xs text-white/95">
                                <span className="font-medium">
                                  {cardAttr.flavorProfile} · {caffText}
                                </span>
                                <span className="font-mono-num font-bold bg-black/50 px-2.5 py-1 rounded-full">
                                  {formatVnd(card.basePrice)}
                                </span>
                              </div>
                            </div>

                            {/* Card Details */}
                            <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between gap-3">
                              <div className="space-y-1.5">
                                <span className="text-[11px] uppercase tracking-[0.18em] text-terracotta font-semibold">
                                  {card.subCategory || card.categoryLabel}
                                </span>
                                <h2 className="font-display text-2xl font-bold text-espresso leading-snug line-clamp-1">
                                  {card.name}
                                </h2>
                                <p className="font-prose text-xs sm:text-sm text-on-surface-variant line-clamp-2 leading-relaxed">
                                  {card.shortDesc}
                                </p>
                              </div>

                              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-outline-variant/35 text-xs">
                                <div className="flex items-center justify-between bg-surface-container-low/70 rounded-xl px-3 py-2">
                                  <span className="text-on-surface-variant">Độ ngọt</span>
                                  <span className="font-mono-num font-bold text-espresso">
                                    {card.sweetnessLevel ?? cardAttr.sweetness}/5
                                  </span>
                                </div>
                                <div className="flex items-center justify-between bg-surface-container-low/70 rounded-xl px-3 py-2">
                                  <span className="text-on-surface-variant">Độ đậm</span>
                                  <span className="font-mono-num font-bold text-espresso">
                                    {card.caffeineScore ?? cardAttr.strength}/5
                                  </span>
                                </div>
                              </div>
                            </div>
                          </>
                        );
                      })()}
                    </article>
                  );
                })}
            </div>

            {/* Action Buttons */}
            <div className="flex items-center justify-center gap-6">
              <button
                type="button"
                onClick={() => void commitSwipe('left')}
                aria-label="Bỏ qua món này"
                className="w-16 h-16 rounded-full bg-surface-container-lowest border-2 border-[#D98276] text-[#B33A2B] hover:bg-[#FCECE9] shadow-zen flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[28px]">close</span>
              </button>

              <button
                type="button"
                onClick={() => void commitSwipe('right')}
                aria-label="Thích món này"
                className="w-16 h-16 rounded-full bg-[#2C4C35] hover:bg-[#1E3625] text-[#FAF4EA] shadow-zen-lg flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
              >
                <span className="material-symbols-outlined fill-icon text-[28px]">favorite</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
