import React, { useMemo, useState } from 'react';
import { motion, useMotionValue, useTransform, PanInfo } from 'motion/react';
import { MilkPreference, Product, TastePreferences } from '../types';
import { PRODUCTS } from '../data/dauData';
import { getProductAttributes } from '../utils/recommendationEngine';
import { SafeImage } from './SafeImage';

export interface SwipeBatchItem {
  productId: string;
  direction: 'left' | 'right';
  timestamp: string;
}

interface OnboardingQuizModalProps {
  open: boolean;
  userName: string;
  initialPreferences?: TastePreferences;
  initialTags?: string[];
  onSavePreferences: (prefs: TastePreferences, tags: string[]) => void;
  onFlushSwipeBatch?: (items: SwipeBatchItem[]) => void;
  onSkip: () => void;
}

interface SwipeDeckCard {
  product: Product;
  vibeTitle: string;
  tasteNote: string;
  suggestedTag: string;
}

const DECK_SPEC: { id: string; vibeTitle: string; tasteNote: string; suggestedTag: string }[] = [
  {
    id: 'tra-dao-cam-sa',
    vibeTitle: 'Thanh mát & Sảng khoái',
    tasteNote: 'Trà đào cam sả ủ lạnh · Chua ngọt cân bằng, ít đường',
    suggestedTag: '#TràTráiCây',
  },
  {
    id: 'ca-phe-kem-muoi-himalaya',
    vibeTitle: 'Đậm đà & Tỉnh táo',
    tasteNote: 'Cà phê Cầu Đất rang vừa · Lớp kem muối béo mịn',
    suggestedTag: '#CàPhê',
  },
  {
    id: 'matcha-latte-yen-mach',
    vibeTitle: 'Béo nhẹ & Thuần chay',
    tasteNote: 'Matcha Uji phối sữa yến mạch Oatside · Không sữa bò',
    suggestedTag: '#MatchaUji',
  },
  {
    id: 'tra-gao-lut-cuc-mat-ong',
    vibeTitle: 'Thảo mộc 0% Caffeine',
    tasteNote: 'Gạo lứt rang & hoa cúc dịu êm · Uống thoải mái buổi tối',
    suggestedTag: '#KhôngCaffeine',
  },
  {
    id: 'o-long-tram-huong',
    vibeTitle: 'Trà nguyên bản hậu ngọt',
    tasteNote: 'Ô Long núi cao ủ lạnh 16h · Thanh khiết không sữa',
    suggestedTag: '#ÍtĐường',
  },
  {
    id: 'banh-quy-bo-vani',
    vibeTitle: 'Bánh mộc dùng kèm trà',
    tasteNote: 'Bánh quy bơ Pháp giòn nhẹ ít ngọt · Cân bằng vị chát trà',
    suggestedTag: '#ThíchBánhNgọtThủCông',
  },
];

function computePreferencesFromLikes(
  likedCards: SwipeDeckCard[],
  fallbackPrefs?: TastePreferences,
  fallbackTags: string[] = []
): { prefs: TastePreferences; tags: string[] } {
  if (likedCards.length === 0) {
    return {
      prefs: fallbackPrefs || {
        caffeineStrength: 2,
        sweetness: 2,
        sourness: 3,
        milkType: 'none',
      },
      tags: fallbackTags.length > 0 ? fallbackTags : ['#TràTráiCây', '#ÍtĐường'],
    };
  }

  let sumStrength = 0;
  let sumSweet = 0;
  let sumSour = 0;
  const milkCounts: Record<MilkPreference, number> = { none: 0, dairy: 0, plant: 0 };
  const tags = new Set<string>();

  for (const card of likedCards) {
    const attr = getProductAttributes(card.product);
    sumStrength += attr.strength;
    sumSweet += attr.sweetness;
    sumSour += card.product.sournessLevel ?? (attr.flavorProfile === 'Trái cây' ? 4 : 2);
    const milk = card.product.milkType ?? (attr.flavorProfile === 'Sữa hạt' ? 'plant' : 'none');
    milkCounts[milk] += 1;
    tags.add(card.suggestedTag);
    if (!attr.hasCaffeine) tags.add('#KhôngCaffeine');
    if (attr.sweetness <= 2) tags.add('#ÍtĐường');
    if (milk === 'plant') tags.add('#KhôngSữaBò');
  }

  const n = likedCards.length;
  const clamp5 = (val: number) => Math.min(5, Math.max(1, Math.round(val))) as 1 | 2 | 3 | 4 | 5;
  const bestMilk: MilkPreference =
    milkCounts.plant >= milkCounts.dairy && milkCounts.plant >= milkCounts.none
      ? 'plant'
      : milkCounts.dairy > milkCounts.none
      ? 'dairy'
      : 'none';

  return {
    prefs: {
      caffeineStrength: clamp5(sumStrength / n),
      sweetness: clamp5(sumSweet / n),
      sourness: clamp5(sumSour / n),
      milkType: bestMilk,
    },
    tags: Array.from(tags).slice(0, 5),
  };
}

interface DraggableSwipeCardProps {
  card: SwipeDeckCard;
  isTop: boolean;
  stackIndex: number;
  onSwipe: (direction: 'left' | 'right') => void;
}

const DraggableSwipeCard: React.FC<DraggableSwipeCardProps> = ({
  card,
  isTop,
  stackIndex,
  onSwipe,
}) => {
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-180, 0, 180], [-12, 0, 12]);
  const likeOpacity = useTransform(x, [30, 110], [0, 1]);
  const nopeOpacity = useTransform(x, [-110, -30], [1, 0]);
  const attr = getProductAttributes(card.product);

  const handleDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.x > 95 || info.velocity.x > 450) {
      onSwipe('right');
    } else if (info.offset.x < -95 || info.velocity.x < -450) {
      onSwipe('left');
    }
  };

  return (
    <motion.div
      style={{
        x: isTop ? x : 0,
        rotate: isTop ? rotate : 0,
        zIndex: 20 - stackIndex,
        scale: 1 - stackIndex * 0.04,
        y: stackIndex * 10,
      }}
      drag={isTop ? 'x' : false}
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.85}
      onDragEnd={isTop ? handleDragEnd : undefined}
      initial={{ scale: 0.94, opacity: 0 }}
      animate={{ scale: 1 - stackIndex * 0.04, opacity: 1 }}
      exit={{ opacity: 0, scale: 0.9 }}
      transition={{ type: 'spring', stiffness: 280, damping: 24 }}
      className={`absolute inset-0 rounded-3xl bg-white border border-outline-variant/60 shadow-zen overflow-hidden flex flex-col select-none ${
        isTop ? 'cursor-grab active:cursor-grabbing' : 'pointer-events-none'
      }`}
    >
      <div className="relative flex-1 min-h-[210px] bg-surface-container-low overflow-hidden">
        <SafeImage
          src={card.product.image}
          alt={card.product.name}
          className="w-full h-full object-cover pointer-events-none"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#191310]/85 via-transparent to-black/15" />

        {isTop && (
          <>
            <motion.div
              style={{ opacity: likeOpacity }}
              className="absolute top-4 left-4 px-3.5 py-1.5 rounded-xl border-2 border-[#7FA882] bg-[#132216]/85 text-[#9ee0a3] font-display font-bold text-sm -rotate-12"
            >
              THÍCH GU NÀY
            </motion.div>
            <motion.div
              style={{ opacity: nopeOpacity }}
              className="absolute top-4 right-4 px-3.5 py-1.5 rounded-xl border-2 border-[#d97757] bg-[#2a1510]/85 text-[#ffb49d] font-display font-bold text-sm rotate-12"
            >
              KHÔNG HỢP GU
            </motion.div>
          </>
        )}

        <div className="absolute bottom-3.5 left-4 right-4 text-[#faf5ea]">
          <span className="text-[11px] uppercase tracking-wider font-semibold text-[#e6c69f] block">
            {card.vibeTitle} · {attr.flavorProfile}
          </span>
          <h3 className="font-display text-xl font-bold leading-snug mt-0.5">
            {card.product.name}
          </h3>
        </div>
      </div>

      <div className="p-4 bg-white space-y-2">
        <p className="text-xs text-on-surface-variant leading-relaxed">{card.tasteNote}</p>
        <div className="flex items-center justify-between text-[11px] font-mono-num text-secondary pt-1 border-t border-outline-variant/30">
          <span>Độ đậm: {attr.strength}/5</span>
          <span>Độ ngọt: {attr.sweetness}/5</span>
          <span>{attr.hasCaffeine ? 'Có Caffeine' : '0% Caffeine'}</span>
        </div>
      </div>
    </motion.div>
  );
};

export const OnboardingQuizModal: React.FC<OnboardingQuizModalProps> = ({
  open,
  userName,
  initialPreferences,
  initialTags = [],
  onSavePreferences,
  onFlushSwipeBatch,
  onSkip,
}) => {
  const deck = useMemo<SwipeDeckCard[]>(() => {
    return DECK_SPEC.reduce<SwipeDeckCard[]>((acc, spec) => {
      const prod = PRODUCTS.find((p) => p.id === spec.id);
      if (prod) {
        acc.push({
          product: prod,
          vibeTitle: spec.vibeTitle,
          tasteNote: spec.tasteNote,
          suggestedTag: spec.suggestedTag,
        });
      }
      return acc;
    }, []);
  }, []);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [likedCards, setLikedCards] = useState<SwipeDeckCard[]>([]);
  const [swipeQueue, setSwipeQueue] = useState<SwipeBatchItem[]>([]);
  const [adjustingMode, setAdjustingMode] = useState(false);

  const computed = useMemo(
    () => computePreferencesFromLikes(likedCards, initialPreferences, initialTags),
    [likedCards, initialPreferences, initialTags]
  );

  const [manualPrefs, setManualPrefs] = useState<TastePreferences | null>(null);
  const activePrefs = manualPrefs || computed.prefs;

  if (!open) return null;

  const shortName = userName.trim().split(' ').slice(-2).join(' ') || 'bạn';
  const isDeckFinished = currentIndex >= deck.length || adjustingMode;
  const remainingCards = deck.slice(currentIndex, currentIndex + 3);

  const handleSwipe = (direction: 'left' | 'right') => {
    const currentCard = deck[currentIndex];
    if (!currentCard) return;
    // Gom hàng loạt thao tác vuốt nhanh vào queue để gửi 1 batch request duy nhất, tránh rớt sự kiện
    setSwipeQueue((prev) => [
      ...prev,
      {
        productId: currentCard.product.id,
        direction,
        timestamp: new Date().toISOString(),
      },
    ]);
    if (direction === 'right') {
      setLikedCards((prev) => [...prev, currentCard]);
    }
    setCurrentIndex((idx) => idx + 1);
  };

  const handleResetDeck = () => {
    setCurrentIndex(0);
    setLikedCards([]);
    setSwipeQueue([]);
    setManualPrefs(null);
    setAdjustingMode(false);
  };

  const flushBatchIfAny = () => {
    if (swipeQueue.length > 0) {
      onFlushSwipeBatch?.(swipeQueue);
      setSwipeQueue([]);
    }
  };

  const handleConfirm = () => {
    flushBatchIfAny();
    onSavePreferences(activePrefs, computed.tags);
  };

  const handleSkipWithFlush = () => {
    flushBatchIfAny();
    onSkip();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#140f0c]/65 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Khảo sát khẩu vị bằng thẻ vuốt DAU"
    >
      <div className="w-full max-w-lg bg-zen-beige text-espresso rounded-3xl border border-outline-variant/60 shadow-zen-lg overflow-hidden max-h-[94vh] flex flex-col">
        {/* Header */}
        <div className="px-6 pt-5 pb-4 bg-white border-b border-outline-variant/40 flex items-start justify-between gap-4">
          <div className="space-y-1">
            <span className="font-editorial italic text-base text-primary block">
              Khám phá Gu qua Swipe Cards · Cold Start
            </span>
            <h2 className="font-display text-xl font-bold text-espresso leading-snug">
              Chào {shortName}! Kéo chọn nhanh khẩu vị yêu thích
            </h2>
            <p className="text-xs text-on-surface-variant">
              Vuốt phải (Thích) hoặc vuốt trái (Bỏ qua) để DAU thiết lập vector vị giác chuẩn ngay từ đơn đầu.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSkipWithFlush}
            className="text-xs font-semibold text-on-surface-variant hover:text-espresso shrink-0 py-1 px-2 cursor-pointer"
          >
            Bỏ qua
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 overflow-y-auto flex-1">
          {!isDeckFinished ? (
            <>
              {/* Progress Bar */}
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-espresso">
                  Thẻ {Math.min(currentIndex + 1, deck.length)} / {deck.length}
                </span>
                <span className="font-mono-num text-primary font-semibold">
                  Đã chọn {likedCards.length} gu hợp ý
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-outline-variant/40 overflow-hidden -mt-3">
                <div
                  className="h-full bg-pastel-sage transition-all duration-300"
                  style={{ width: `${(currentIndex / deck.length) * 100}%` }}
                />
              </div>

              {/* Card Stack */}
              <div className="relative h-[340px] w-full max-w-[340px] mx-auto my-2">
                {remainingCards.map((card, idx) => (
                  <DraggableSwipeCard
                    key={card.product.id}
                    card={card}
                    isTop={idx === 0}
                    stackIndex={idx}
                    onSwipe={handleSwipe}
                  />
                ))}
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={() => handleSwipe('left')}
                  className="flex-1 max-w-[160px] py-3 px-4 rounded-2xl border border-outline-variant/60 bg-white hover:bg-[#fdf2ef] hover:border-[#d97757] text-espresso text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px] text-[#b44c33]">close</span>
                  <span>Không hợp gu</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSwipe('right')}
                  className="flex-1 max-w-[160px] py-3 px-4 rounded-2xl bg-pastel-sage hover:bg-pastel-sage-hover text-[#132216] text-xs font-bold transition-colors shadow-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px]">favorite</span>
                  <span>Thích gu này</span>
                </button>
              </div>

              {currentIndex >= 3 && (
                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => setAdjustingMode(true)}
                    className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                  >
                    Hoàn tất sớm &amp; xem kết quả ngay →
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-4">
              <div className="bg-white rounded-2xl p-5 border border-outline-variant/50 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-primary">
                      Hồ sơ vị giác vừa tổng hợp
                    </p>
                    <p className="text-xs text-on-surface-variant mt-0.5">
                      Dựa trên {likedCards.length} món bạn vừa chọn ({computed.tags.join(' · ')})
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleResetDeck}
                    className="text-xs font-semibold text-primary hover:underline cursor-pointer shrink-0"
                  >
                    Vuốt lại
                  </button>
                </div>

                {/* Fine-tune 3 sliders + milk */}
                <div className="space-y-3 pt-2 border-t border-outline-variant/30">
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-espresso">Độ đậm / Caffeine</span>
                      <span className="font-mono-num font-bold text-primary">
                        {activePrefs.caffeineStrength}/5
                      </span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={5}
                      step={1}
                      value={activePrefs.caffeineStrength}
                      onChange={(e) =>
                        setManualPrefs({
                          ...activePrefs,
                          caffeineStrength: Number(e.target.value) as 1 | 2 | 3 | 4 | 5,
                        })
                      }
                      className="w-full accent-[#7FA882] cursor-pointer"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-espresso">Độ ngọt mong muốn</span>
                      <span className="font-mono-num font-bold text-primary">
                        {activePrefs.sweetness}/5
                      </span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={5}
                      step={1}
                      value={activePrefs.sweetness}
                      onChange={(e) =>
                        setManualPrefs({
                          ...activePrefs,
                          sweetness: Number(e.target.value) as 1 | 2 | 3 | 4 | 5,
                        })
                      }
                      className="w-full accent-[#7FA882] cursor-pointer"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-espresso">Độ chua thanh trái cây</span>
                      <span className="font-mono-num font-bold text-primary">
                        {activePrefs.sourness}/5
                      </span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={5}
                      step={1}
                      value={activePrefs.sourness}
                      onChange={(e) =>
                        setManualPrefs({
                          ...activePrefs,
                          sourness: Number(e.target.value) as 1 | 2 | 3 | 4 | 5,
                        })
                      }
                      className="w-full accent-[#7FA882] cursor-pointer"
                    />
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-xs font-semibold text-espresso">Loại sữa:</span>
                    <div className="flex gap-1.5">
                      {(
                        [
                          { id: 'none', label: 'Không sữa' },
                          { id: 'dairy', label: 'Sữa tươi' },
                          { id: 'plant', label: 'Sữa hạt' },
                        ] as { id: MilkPreference; label: string }[]
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setManualPrefs({ ...activePrefs, milkType: m.id })}
                          className={`px-3 py-1 rounded-xl text-xs font-semibold border cursor-pointer ${
                            activePrefs.milkType === m.id
                              ? 'bg-espresso text-[#faf4ea] border-espresso'
                              : 'bg-zen-beige text-on-surface-variant border-outline-variant/50'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Footer Buttons */}
          <div className="pt-1 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <button
              type="button"
              onClick={handleSkipWithFlush}
              className="px-4 py-3 rounded-2xl border border-outline-variant/60 bg-white text-on-surface-variant hover:text-espresso text-xs font-semibold transition-colors cursor-pointer"
            >
              Bỏ qua (Best-seller &amp; Theo giờ)
            </button>
            {isDeckFinished && (
              <button
                type="button"
                onClick={handleConfirm}
                className="flex-1 px-6 py-3 rounded-2xl bg-pastel-sage hover:bg-pastel-sage-hover text-[#132216] font-bold text-sm transition-colors shadow-sm cursor-pointer flex items-center justify-center gap-2"
              >
                <span>Lưu Gu &amp; Xem gợi ý</span>
                <span className="material-symbols-outlined text-[18px]">auto_awesome</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
