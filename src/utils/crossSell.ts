import { CartItem, Product, ProductCategory } from '../types';
import { getCustomizationConfigForProduct } from '../data/customizationSuggestions';

export type TimeSlotKey = 'morning' | 'noon' | 'afternoon' | 'evening';

export interface TimeOfDayContext {
  slot: TimeSlotKey;
  label: string;
  timeRangeLabel: string;
  icon: string;
  headline: string;
  subtitle: string;
  boostedProductIds: string[];
  preferredSubCategories: string[];
  preferLowCaffeine: boolean;
}

export interface CrossSellSuggestion {
  product: Product;
  reason: string;
  timeBadge?: string;
  score: number;
}

const CATEGORY_ORDER: Record<ProductCategory, number> = {
  drinks: 0,
  pastries: 1,
  'tea-gifts': 2,
  accessories: 3,
};

export const TIME_SLOT_CONFIGS: Record<TimeSlotKey, TimeOfDayContext> = {
  morning: {
    slot: 'morning',
    label: 'Buổi sáng',
    timeRangeLabel: '05:00 – 10:59',
    icon: 'wb_twilight',
    headline: 'Gợi ý buổi sáng tỉnh táo',
    subtitle: 'Cà phê đậm đà & bánh sáng nhẹ bụng khởi đầu ngày mới',
    boostedProductIds: [
      'ca-phe-sua-yen-mach-nong',
      'ca-phe-kem-muoi-himalaya',
      'ca-phe-pho-mai',
      'ca-phe-cold-brew-cam-thao',
      'banh-mi-hoa-cuc-tra-xanh',
      'banh-bong-lan-tra-xanh',
      'matcha-latte-yen-mach',
    ],
    preferredSubCategories: ['Cà phê', 'Bánh ngọt'],
    preferLowCaffeine: false,
  },
  noon: {
    slot: 'noon',
    label: 'Buổi trưa',
    timeRangeLabel: '11:00 – 13:59',
    icon: 'light_mode',
    headline: 'Gợi ý buổi trưa thanh mát',
    subtitle: 'Trà trái cây ủ lạnh giải nhiệt & tráng miệng nhẹ nhàng',
    boostedProductIds: [
      'tra-dao-cam-sa',
      'tra-vai-hoa-hong',
      'tra-oi-hong-muoi-hong',
      'cold-brew-dua-luoi',
      'hong-tra-buoi-hong',
      'banh-flan-cot-dua',
      'banh-mochi-matcha',
    ],
    preferredSubCategories: ['Trà trái cây', 'Bánh ngọt'],
    preferLowCaffeine: false,
  },
  afternoon: {
    slot: 'afternoon',
    label: 'Buổi chiều',
    timeRangeLabel: '14:00 – 17:59',
    icon: 'local_cafe',
    headline: 'Gợi ý trà chiều thư giãn',
    subtitle: 'Trà sen, Matcha dịu vị & bánh ngọt cho giờ xế chiều',
    boostedProductIds: [
      'tra-sen-bach-diep',
      'matcha-latte-yen-mach',
      'tra-sua-oolong-tran-chau',
      'tra-dao-cam-sa',
      'banh-quy-bo-vani',
      'macaron-tra-moc',
      'banh-tiramisu-matcha',
    ],
    preferredSubCategories: ['Trà nguyên bản', 'Cacao & Matcha', 'Bánh ngọt'],
    preferLowCaffeine: false,
  },
  evening: {
    slot: 'evening',
    label: 'Buổi tối',
    timeRangeLabel: '18:00 – 04:59',
    icon: 'bedtime',
    headline: 'Gợi ý buổi tối êm dịu',
    subtitle: 'Thảo mộc 0% Caffeine, thức uống ấm & bánh mộc ít đường',
    boostedProductIds: [
      'tra-gao-lut-cuc-mat-ong',
      'sua-gao-lut-hat-sen',
      'cacao-nong-moc',
      'bach-tra-cam-que',
      'banh-chuoi-nuong-cot-dua',
      'hat-dieu-rang-cui-que',
      'banh-bo-thot-not',
    ],
    preferredSubCategories: ['Sữa hạt', 'Trà nguyên bản', 'Bánh ngọt'],
    preferLowCaffeine: true,
  },
};

export function resolveTimeSlotFromDate(date: Date = new Date()): TimeSlotKey {
  const hour = date.getHours();
  if (hour >= 5 && hour < 11) return 'morning';
  if (hour >= 11 && hour < 14) return 'noon';
  if (hour >= 14 && hour < 18) return 'afternoon';
  return 'evening';
}

export function getTimeOfDayContext(
  slotOverride?: TimeSlotKey,
  date: Date = new Date()
): TimeOfDayContext {
  const slot = slotOverride || resolveTimeSlotFromDate(date);
  return TIME_SLOT_CONFIGS[slot];
}

function getTimeBasedReason(
  candidate: Product,
  ctx: TimeOfDayContext,
  hasAnchor: boolean
): { reason: string; timeBadge: string } {
  const groups = new Set([
    ...(candidate.subCategories || []),
    ...(candidate.subCategory ? [candidate.subCategory] : []),
  ]);
  const isCoffee = groups.has('Cà phê');
  const isFruitTea = groups.has('Trà trái cây');
  const isPastry = candidate.category === 'pastries';

  switch (ctx.slot) {
    case 'morning':
      if (isCoffee) {
        return {
          timeBadge: 'Cafe sáng',
          reason: hasAnchor
            ? 'Cà phê sáng tỉnh táo kết hợp chuẩn vị'
            : 'Thức uống buổi sáng giúp khởi đầu tỉnh táo',
        };
      }
      if (isPastry) {
        return {
          timeBadge: 'Bánh sáng',
          reason: 'Bánh mộc nhẹ bụng, hợp vị cà phê & trà sáng',
        };
      }
      return {
        timeBadge: 'Buổi sáng',
        reason: 'Thanh nhẹ, giàu năng lượng cho buổi sáng',
      };

    case 'noon':
      if (isFruitTea || candidate.tags.some((t) => t.toLowerCase().includes('lạnh'))) {
        return {
          timeBadge: 'Giải nhiệt trưa',
          reason: 'Trà ủ lạnh thanh mát giải nhiệt giờ trưa',
        };
      }
      if (isPastry) {
        return {
          timeBadge: 'Tráng miệng trưa',
          reason: 'Tráng miệng dịu ngọt cân bằng sau bữa trưa',
        };
      }
      return {
        timeBadge: 'Buổi trưa',
        reason: 'Hương vị tươi mới cho buổi trưa năng động',
      };

    case 'afternoon':
      if (isPastry) {
        return {
          timeBadge: 'Tiệc trà chiều',
          reason: 'Bánh ngọt thủ công chuẩn vị tiệc trà chiều',
        };
      }
      return {
        timeBadge: 'Trà chiều',
        reason: 'Trà chiều thư giãn nạp lại cảm hứng làm việc',
      };

    case 'evening':
      if (candidate.caffeineLevel === 'none') {
        return {
          timeBadge: '0% Caffeine',
          reason: candidate.tags.some((t) => t.toLowerCase().includes('món nóng'))
            ? 'Ấm dịu, không caffeine giúp thư giãn buổi tối'
            : 'Không caffeine, êm nhẹ cho buổi tối an yên',
        };
      }
      if (isPastry) {
        return {
          timeBadge: 'Ít ngọt buổi tối',
          reason: 'Bánh mộc ít đường nhẹ nhàng cho buổi tối',
        };
      }
      return {
        timeBadge: 'Buổi tối',
        reason: 'Hương vị dịu nhẹ thưởng thức buổi tối',
      };
  }
}

/**
 * Sắp xếp thông minh cho Trang Thực đơn:
 * - Ưu tiên 1: Các món Best-seller (lượt mua cao nhất) lên đầu
 * - Ưu tiên 2: Các món Mới lên kệ (New Arrival) ngay sau Best-seller
 * - Ưu tiên 3: Các món còn lại theo Danh mục & Bảng chữ cái Tiếng Việt
 */
export function sortMenuProducts(
  products: Product[],
  sortBy: 'featured' | 'price-asc' | 'price-desc' | 'rating'
): Product[] {
  const copy = [...products];

  if (sortBy === 'price-asc') {
    return copy.sort((a, b) => a.basePrice - b.basePrice);
  }
  if (sortBy === 'price-desc') {
    return copy.sort((a, b) => b.basePrice - a.basePrice);
  }
  if (sortBy === 'rating') {
    return copy.sort((a, b) => b.rating - a.rating || b.reviewCount - a.reviewCount);
  }

  // Mặc định ('featured'): Sắp xếp thông minh 3 tầng
  const getTier = (p: Product): number => {
    if (p.isBestSeller) return 0; // Ưu tiên 1: Best-seller
    if (p.isNewArrival) return 1; // Ưu tiên 2: Món mới lên kệ
    return 2; // Ưu tiên 3: Còn lại
  };

  return copy.sort((a, b) => {
    const tierDiff = getTier(a) - getTier(b);
    if (tierDiff !== 0) return tierDiff;

    // Trong cùng tầng Best-seller / Món mới: ưu tiên đánh giá & lượt mua cao hơn
    if (getTier(a) < 2) {
      const catDiff = CATEGORY_ORDER[a.category] - CATEGORY_ORDER[b.category];
      if (catDiff !== 0) return catDiff;
      const reviewDiff = b.reviewCount - a.reviewCount;
      if (reviewDiff !== 0) return reviewDiff;
    }

    // Tầng 3 (hoặc đồng hạng): theo danh mục rồi theo bảng chữ cái Tiếng Việt
    const catDiff = CATEGORY_ORDER[a.category] - CATEGORY_ORDER[b.category];
    if (catDiff !== 0) return catDiff;
    return a.name.localeCompare(b.name, 'vi');
  });
}

/**
 * Thuật toán gợi ý món liên quan (Cross-sell Engine) cho Side-cart:
 * Kết hợp tương thích món vừa thêm (`anchorProduct`) VÀ ngữ cảnh thời gian trong ngày
 * (Sáng ưu tiên Cà phê & Bánh sáng, Trưa ưu tiên Trà trái cây giải nhiệt,
 *  Chiều ưu tiên Trà chiều & Bánh ngọt, Tối ưu tiên Thảo mộc 0% Caffeine & món ấm).
 */
export function getCrossSellSuggestions(
  anchorProduct: Product | null,
  cart: CartItem[],
  allProducts: Product[],
  limit = 3,
  options?: { timeSlot?: TimeSlotKey; now?: Date }
): CrossSellSuggestion[] {
  const timeCtx = getTimeOfDayContext(options?.timeSlot, options?.now);
  const inCartIds = new Set(cart.map((c) => c.productId));
  const anchorTags = anchorProduct
    ? new Set(anchorProduct.tags.map((t) => t.toLowerCase()))
    : new Set<string>();
  const anchorGroups = anchorProduct
    ? new Set([
        ...(anchorProduct.subCategories || []),
        ...(anchorProduct.subCategory ? [anchorProduct.subCategory] : []),
      ])
    : new Set<string>();

  const anchorConfig = anchorProduct
    ? getCustomizationConfigForProduct(anchorProduct)
    : null;

  const scored: CrossSellSuggestion[] = [];

  for (const candidate of allProducts) {
    if (candidate.isOutOfStock) continue;
    if (anchorProduct && candidate.id === anchorProduct.id) continue;
    if (inCartIds.has(candidate.id)) continue;

    // Ràng buộc danh mục: Đồ uống -> chỉ gợi ý Bánh ngọt / Phụ kiện; Bánh ngọt -> ưu tiên Đồ uống
    if (anchorProduct) {
      if (
        anchorProduct.category === 'drinks' &&
        candidate.category !== 'pastries' &&
        candidate.category !== 'accessories'
      ) {
        continue;
      }
      if (anchorProduct.category === 'pastries' && candidate.category !== 'drinks') {
        continue;
      }
    }

    let score = 0;
    let reason = '';
    let timeBadge: string | undefined;

    const candidateGroups = [
      ...(candidate.subCategories || []),
      ...(candidate.subCategory ? [candidate.subCategory] : []),
    ];

    // 1. Trọng số theo khung giờ trong ngày (Time-of-day personalization)
    const timeBoostIdx = timeCtx.boostedProductIds.indexOf(candidate.id);
    if (timeBoostIdx !== -1) {
      score += 48 - timeBoostIdx * 4;
      const timed = getTimeBasedReason(candidate, timeCtx, Boolean(anchorProduct));
      reason = timed.reason;
      timeBadge = timed.timeBadge;
    }

    const matchesTimeSubCategory = candidateGroups.some((g) =>
      timeCtx.preferredSubCategories.includes(g)
    );
    if (matchesTimeSubCategory) {
      score += 18;
      if (!timeBadge) {
        const timed = getTimeBasedReason(candidate, timeCtx, Boolean(anchorProduct));
        timeBadge = timed.timeBadge;
      }
    }

    // Buổi tối: ưu tiên đồ uống 0% caffeine / ít ngọt và giảm điểm cà phê mạnh
    if (timeCtx.preferLowCaffeine) {
      if (candidate.caffeineLevel === 'none') {
        score += 18;
        if (!timeBadge) timeBadge = '0% Caffeine';
      } else if (candidate.caffeineLevel === 'high') {
        score -= 42;
      }
      if (candidate.tags.some((t) => t.toLowerCase().includes('món nóng'))) {
        score += 10;
      }
    } else if (timeCtx.slot === 'morning' && candidateGroups.includes('Cà phê')) {
      score += 14;
      if (!timeBadge) timeBadge = 'Cafe sáng';
    }

    // 2. Khớp theo món neo (`anchorProduct`) nếu có trong giỏ hàng
    if (anchorProduct && anchorConfig) {
      const configPairingIdx = anchorConfig.pairedProductIds.indexOf(candidate.id);
      if (configPairingIdx !== -1) {
        score += 36 - configPairingIdx * 4;
        if (!reason) reason = `Gợi ý chuẩn gu nhóm ${anchorConfig.groupLabel}`;
      }

      const pairingIdx = anchorProduct.pairings?.indexOf(candidate.id) ?? -1;
      if (pairingIdx !== -1) {
        score += 40 - pairingIdx * 5;
        if (!reason) {
          if (candidate.category === 'pastries') {
            reason = 'Thường mua kèm cân bằng vị trà';
          } else if (candidate.category === 'drinks') {
            reason = 'Cùng gu hương vị được yêu thích';
          } else if (candidate.category === 'accessories') {
            reason = 'Dụng cụ pha thưởng trà chuẩn vị';
          } else {
            reason = 'Thường được đặt chung đơn';
          }
        }
      }

      // Bổ trợ chéo danh mục (Trà <-> Bánh, Trà khô <-> Phụ kiện)
      if (anchorProduct.category === 'drinks' && candidate.category === 'pastries') {
        score += 24;
        if (!reason) reason = 'Bánh thủ công dùng kèm thức uống';
      } else if (anchorProduct.category === 'drinks' && candidate.category === 'accessories') {
        score += 8;
        if (!reason) reason = 'Phụ kiện thưởng trà tiện lợi';
      } else if (anchorProduct.category === 'pastries' && candidate.category === 'drinks') {
        score += 24;
        if (!reason) reason = getTimeBasedReason(candidate, timeCtx, true).reason;
      } else if (anchorProduct.category === 'tea-gifts' && candidate.category === 'accessories') {
        score += 14;
        if (!reason) reason = 'Phụ kiện pha trà đồng bộ';
      } else if (anchorProduct.category === 'accessories' && candidate.category === 'tea-gifts') {
        score += 14;
        if (!reason) reason = 'Trà lá khô dùng cùng trà cụ';
      }

      const sharedGroup = candidateGroups.find(
        (g) => g !== 'Best Seller' && anchorGroups.has(g)
      );
      if (sharedGroup) {
        score += 10;
        if (!reason) reason = `Cùng nhóm ${sharedGroup}`;
      }

      const sharedTags = candidate.tags.filter(
        (t) => t !== 'Best Seller' && anchorTags.has(t.toLowerCase())
      );
      if (sharedTags.length > 0) {
        score += Math.min(14, sharedTags.length * 5);
        if (!reason) reason = `Cùng gu ${sharedTags[0]}`;
      }
    }

    // 3. Ưu tiên món Best-seller & mới lên kệ (chỉ tính các món chưa có trong giỏ)
    score += 14;

    if (candidate.isBestSeller) score += 4;
    if (candidate.isNewArrival) score += 2;

    if (score > 0) {
      const fallbackTimed = getTimeBasedReason(candidate, timeCtx, Boolean(anchorProduct));
      scored.push({
        product: candidate,
        reason: reason || fallbackTimed.reason,
        timeBadge: timeBadge || fallbackTimed.timeBadge,
        score,
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit);
}

