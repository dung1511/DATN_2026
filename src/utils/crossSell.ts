import { CartItem, Product, ProductCategory } from '../types';
import { getCustomizationConfigForProduct } from '../data/customizationSuggestions';

export interface CrossSellSuggestion {
  product: Product;
  reason: string;
  score: number;
}

const CATEGORY_ORDER: Record<ProductCategory, number> = {
  drinks: 0,
  pastries: 1,
  'tea-gifts': 2,
  accessories: 3,
};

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
 * Tính điểm tương thích giữa món vừa thêm (`anchorProduct`) và toàn bộ menu
 * dựa trên:
 * 1. Mảng `pairings` được gán trực tiếp (VD: Trà đào cam sả -> Bánh quy bơ, Trà vải)
 * 2. Bổ trợ chéo danh mục (Đồ uống <-> Bánh ngọt, Trà khô <-> Ấm/Tách gốm)
 * 3. Chung nhóm món (`subCategory`/`subCategories`) & trùng từ khóa vị giác (`tags`)
 */
export function getCrossSellSuggestions(
  anchorProduct: Product,
  cart: CartItem[],
  allProducts: Product[],
  limit = 3
): CrossSellSuggestion[] {
  const inCartIds = new Set(cart.map((c) => c.productId));
  const anchorTags = new Set(anchorProduct.tags.map((t) => t.toLowerCase()));
  const anchorGroups = new Set([
    ...(anchorProduct.subCategories || []),
    ...(anchorProduct.subCategory ? [anchorProduct.subCategory] : []),
  ]);

  const anchorConfig = getCustomizationConfigForProduct(anchorProduct);

  const scored: CrossSellSuggestion[] = [];

  for (const candidate of allProducts) {
    if (candidate.id === anchorProduct.id) continue;

    let score = 0;
    let reason = '';

    // 1. Khớp trực tiếp theo file cấu hình trung tâm customizationSuggestions.ts hoặc pairings riêng của món
    const configPairingIdx = anchorConfig.pairedProductIds.indexOf(candidate.id);
    if (configPairingIdx !== -1) {
      score += 55 - configPairingIdx * 5;
      reason = `Gợi ý chuẩn gu nhóm ${anchorConfig.groupLabel}`;
    }

    const pairingIdx = anchorProduct.pairings?.indexOf(candidate.id) ?? -1;
    if (pairingIdx !== -1) {
      score += 65 - pairingIdx * 6;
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

    // 2. Ghép đôi bổ trợ chéo danh mục (Trà <-> Bánh, Trà khô <-> Phụ kiện)
    if (anchorProduct.category === 'drinks' && candidate.category === 'pastries') {
      score += 18;
      if (!reason) reason = 'Bánh thủ công dùng kèm trà';
    } else if (anchorProduct.category === 'pastries' && candidate.category === 'drinks') {
      score += 18;
      if (!reason) reason = 'Thức uống hợp vị bánh ngọt';
    } else if (anchorProduct.category === 'tea-gifts' && candidate.category === 'accessories') {
      score += 16;
      if (!reason) reason = 'Phụ kiện pha trà đồng bộ';
    } else if (anchorProduct.category === 'accessories' && candidate.category === 'tea-gifts') {
      score += 16;
      if (!reason) reason = 'Trà lá khô dùng cùng trà cụ';
    }

    // 3. Cùng nhóm món / tiểu mục (VD: cùng Trà trái cây, cùng Cacao & Matcha)
    const candidateGroups = [
      ...(candidate.subCategories || []),
      ...(candidate.subCategory ? [candidate.subCategory] : []),
    ];
    const sharedGroup = candidateGroups.find(
      (g) => g !== 'Best Seller' && anchorGroups.has(g)
    );
    if (sharedGroup) {
      score += 12;
      if (!reason) reason = `Cùng nhóm ${sharedGroup}`;
    }

    // 4. Trùng từ khóa gu thưởng thức (`tags`)
    const sharedTags = candidate.tags.filter(
      (t) => t !== 'Best Seller' && anchorTags.has(t.toLowerCase())
    );
    if (sharedTags.length > 0) {
      score += Math.min(18, sharedTags.length * 6);
      if (!reason) reason = `Cùng gu ${sharedTags[0]}`;
    }

    // 5. Ưu tiên nhẹ các món chưa có trong giỏ hàng & món Best-seller
    if (!inCartIds.has(candidate.id)) {
      score += 10;
    } else {
      score -= 12;
    }

    if (candidate.isBestSeller) score += 4;
    if (candidate.isNewArrival) score += 2;

    if (score > 0) {
      scored.push({
        product: candidate,
        reason: reason || 'Gợi ý phối vị từ DAU',
        score,
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit);
}
