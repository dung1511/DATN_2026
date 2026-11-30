import {
  AlgorithmSettings,
  CustomerSegmentType,
  FlavorProfile,
  InteractionAction,
  InteractionEvent,
  ManagedCustomerRecord,
  Order,
  Product,
  ProductAttributes,
  UserProfile,
} from '../types';

export const FLAVOR_PROFILES: FlavorProfile[] = [
  'Trái cây',
  'Trà nguyên bản',
  'Cà phê',
  'Cacao & Matcha',
  'Sữa hạt',
  'Thảo mộc',
  'Bánh ngọt',
  'Trà cụ',
];

export const DEFAULT_ALGORITHM_SETTINGS: AlgorithmSettings = {
  contentWeight: 40,
  collabWeight: 40,
  bestsellerWeight: 20,
  homeModules: {
    bestSeller: true,
    newArrivals: true,
    tasteMatch: true,
    memberFavorites: true,
    perfectCombo: true,
  },
};

const ALL_FLAVOR_INDEX: Record<FlavorProfile, number> = {
  'Trái cây': 0,
  'Trà nguyên bản': 1,
  'Cà phê': 2,
  'Cacao & Matcha': 3,
  'Sữa hạt': 4,
  'Thảo mộc': 5,
  'Bánh ngọt': 6,
  'Trà cụ': 7,
};

/**
 * Chuẩn hóa & trích xuất vector thuộc tính sản phẩm (Product Attributes):
 * [Độ đậm (1-5), Độ ngọt (1-5), Hương vị chính, Caffeine (Có/Không)]
 */
export function getProductAttributes(product: Product): ProductAttributes {
  if (product.attributes) {
    return product.attributes;
  }

  const groups = [
    product.subCategory || '',
    ...(product.subCategories || []),
    ...(product.tags || []),
  ]
    .join(' ')
    .toLowerCase();
  const nameLower = product.name.toLowerCase();

  let flavorProfile: FlavorProfile = 'Trà nguyên bản';
  if (product.category === 'pastries') flavorProfile = 'Bánh ngọt';
  else if (product.category === 'accessories') flavorProfile = 'Trà cụ';
  else if (groups.includes('cà phê') || nameLower.includes('cà phê')) flavorProfile = 'Cà phê';
  else if (groups.includes('trà trái cây') || nameLower.includes('đào') || nameLower.includes('vải') || nameLower.includes('mận') || nameLower.includes('ổi') || nameLower.includes('dâu') || nameLower.includes('bưởi') || nameLower.includes('dưa')) flavorProfile = 'Trái cây';
  else if (groups.includes('cacao & matcha') || nameLower.includes('matcha') || nameLower.includes('cacao')) flavorProfile = 'Cacao & Matcha';
  else if (groups.includes('sữa hạt') || nameLower.includes('sữa')) flavorProfile = 'Sữa hạt';
  else if (groups.includes('thảo mộc') || nameLower.includes('cúc') || nameLower.includes('gạo lứt')) flavorProfile = 'Thảo mộc';

  let strength: 1 | 2 | 3 | 4 | 5 = 3;
  const strengthSensory = product.sensoryNotes?.find((s) =>
    s.label.toLowerCase().includes('đậm') || s.label.toLowerCase().includes('chát')
  );
  if (strengthSensory) {
    strength = Math.min(5, Math.max(1, strengthSensory.level)) as 1 | 2 | 3 | 4 | 5;
  } else if (flavorProfile === 'Cà phê') {
    strength = 4;
  } else if (flavorProfile === 'Thảo mộc' || flavorProfile === 'Sữa hạt') {
    strength = 2;
  }

  let sweetness: 1 | 2 | 3 | 4 | 5 = 2;
  const sweetSensory = product.sensoryNotes?.find((s) =>
    s.label.toLowerCase().includes('ngọt') || s.label.toLowerCase().includes('béo')
  );
  if (sweetSensory) {
    sweetness = Math.min(5, Math.max(1, sweetSensory.level)) as 1 | 2 | 3 | 4 | 5;
  } else if (groups.includes('ít ngọt') || groups.includes('ít đường')) {
    sweetness = 2;
  } else if (flavorProfile === 'Bánh ngọt') {
    sweetness = 3;
  }

  const hasCaffeine =
    product.caffeineLevel !== undefined
      ? product.caffeineLevel !== 'none'
      : flavorProfile === 'Cà phê' ||
        flavorProfile === 'Trà nguyên bản' ||
        flavorProfile === 'Cacao & Matcha' ||
        flavorProfile === 'Trái cây';

  return {
    strength,
    sweetness,
    flavorProfile,
    hasCaffeine,
  };
}

/**
 * Vector hóa 1 sản phẩm thành mảng số 11 chiều:
 * [strengthNorm, sweetnessNorm, caffeineFlag, ...8 flavor one-hot]
 */
export function productToVector(product: Product): number[] {
  const attr = getProductAttributes(product);
  const vec = new Array<number>(11).fill(0);
  vec[0] = attr.strength / 5;
  vec[1] = attr.sweetness / 5;
  vec[2] = attr.hasCaffeine ? 1 : 0.15;
  const fIdx = ALL_FLAVOR_INDEX[attr.flavorProfile];
  vec[3 + fIdx] = 1.25;
  return vec;
}

/**
 * Tính Cosine Similarity giữa 2 vector số học A và B:
 * cos(θ) = (A · B) / (||A|| * ||B||) ∈ [0, 1]
 */
export function computeCosineSimilarity(vecA: number[], vecB: number[]): number {
  let dot = 0;
  let magA = 0;
  let magB = 0;
  const len = Math.min(vecA.length, vecB.length);
  for (let i = 0; i < len; i++) {
    dot += vecA[i] * vecB[i];
    magA += vecA[i] * vecA[i];
    magB += vecB[i] * vecB[i];
  }
  if (magA === 0 || magB === 0) return 0;
  return Math.max(0, Math.min(1, dot / (Math.sqrt(magA) * Math.sqrt(magB))));
}

/**
 * Xây dựng Vector Gu của User từ `tasteTags` và lịch sử đơn hàng đã mua
 */
export function buildUserTasteVector(
  user: UserProfile,
  userOrders: Order[],
  allProducts: Product[]
): number[] {
  const vec = new Array<number>(11).fill(0);
  // Base baseline: Độ đậm vừa (3/5), độ ngọt nhẹ (2/5), caffeine trung bình (0.5)
  vec[0] = 0.6;
  vec[1] = 0.4;
  vec[2] = 0.55;

  const tagsJoined = user.tasteTags.join(' ').toLowerCase();

  if (tagsJoined.includes('ítđường') || tagsJoined.includes('ítngọt')) {
    vec[1] = 0.28; // thích ít ngọt (độ ngọt 1-2)
  }
  if (tagsJoined.includes('đậmvị')) {
    vec[0] = 0.85;
  }
  if (tagsJoined.includes('khôngcaffeine')) {
    vec[2] = 0.08;
    vec[3 + ALL_FLAVOR_INDEX['Thảo mộc']] += 0.7;
    vec[3 + ALL_FLAVOR_INDEX['Sữa hạt']] += 0.5;
  }
  if (tagsJoined.includes('tràtráicây')) {
    vec[3 + ALL_FLAVOR_INDEX['Trái cây']] += 1.2;
  }
  if (tagsJoined.includes('thảomộc')) {
    vec[3 + ALL_FLAVOR_INDEX['Thảo mộc']] += 1.05;
  }
  if (tagsJoined.includes('khôngsữabò') || tagsJoined.includes('thuầnchay')) {
    vec[3 + ALL_FLAVOR_INDEX['Sữa hạt']] += 1.0;
    vec[3 + ALL_FLAVOR_INDEX['Trái cây']] += 0.4;
  }
  if (tagsJoined.includes('càphê')) {
    vec[3 + ALL_FLAVOR_INDEX['Cà phê']] += 1.2;
    vec[2] = 0.95;
  }
  if (tagsJoined.includes('matcha') || tagsJoined.includes('cacao')) {
    vec[3 + ALL_FLAVOR_INDEX['Cacao & Matcha']] += 1.15;
  }

  // Cộng hưởng từ lịch sử món user đã từng đặt (Implicit Feedback)
  const validOrders = userOrders.filter((o) => o.status !== 'cancelled');
  if (validOrders.length > 0) {
    let totalItems = 0;
    const historyVec = new Array<number>(11).fill(0);
    for (const ord of validOrders) {
      for (const item of ord.items) {
        const prod = allProducts.find((p) => p.id === item.productId);
        if (!prod) continue;
        const pVec = productToVector(prod);
        for (let i = 0; i < 11; i++) {
          historyVec[i] += pVec[i] * item.quantity;
        }
        totalItems += item.quantity;
      }
    }
    if (totalItems > 0) {
      for (let i = 0; i < 11; i++) {
        // Trộn 60% profile chủ động + 40% lịch sử đơn hàng
        vec[i] = vec[i] * 0.6 + (historyVec[i] / totalItems) * 0.4;
      }
    }
  } else if (
    !tagsJoined.includes('tràtráicây') &&
    !tagsJoined.includes('càphê') &&
    !tagsJoined.includes('thảomộc')
  ) {
    // Khách mới chưa có lịch sử -> cân bằng trà trái cây & trà nguyên bản
    vec[3 + ALL_FLAVOR_INDEX['Trái cây']] += 0.8;
    vec[3 + ALL_FLAVOR_INDEX['Trà nguyên bản']] += 0.7;
    vec[3 + ALL_FLAVOR_INDEX['Bánh ngọt']] += 0.5;
  }

  return vec;
}

/**
 * Item-based Collaborative Filtering:
 * Tính ma trận đồng xuất hiện từ lịch sử tất cả đơn hàng ("Những người mua X cũng mua Y")
 */
export function computeCollaborativeScoreMap(
  seedProductIds: string[],
  allOrders: Order[]
): Map<string, number> {
  const coOccurrence = new Map<string, number>();
  const validOrders = allOrders.filter((o) => o.status !== 'cancelled');
  const seedSet = new Set(seedProductIds);

  if (seedSet.size === 0 || validOrders.length === 0) {
    return coOccurrence;
  }

  for (const order of validOrders) {
    const orderProductIds = Array.from(new Set(order.items.map((it) => it.productId)));
    const overlapCount = orderProductIds.filter((id) => seedSet.has(id)).length;
    if (overlapCount === 0) continue;

    for (const pid of orderProductIds) {
      coOccurrence.set(pid, (coOccurrence.get(pid) || 0) + overlapCount);
    }
  }

  let maxScore = 0;
  coOccurrence.forEach((v) => {
    if (v > maxScore) maxScore = v;
  });

  if (maxScore > 0) {
    coOccurrence.forEach((v, k) => {
      coOccurrence.set(k, v / maxScore);
    });
  }

  return coOccurrence;
}

/**
 * Tính điểm phổ biến Bestseller từ dữ liệu đơn hàng + đánh giá
 */
export function computeBestsellerScoreMap(
  products: Product[],
  allOrders: Order[]
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const p of products) {
    counts.set(p.id, (p.isBestSeller ? 4 : 0) + Math.min(5, p.reviewCount / 40));
  }
  for (const ord of allOrders) {
    if (ord.status === 'cancelled') continue;
    for (const it of ord.items) {
      counts.set(it.productId, (counts.get(it.productId) || 0) + it.quantity * 1.5);
    }
  }
  let maxVal = 1;
  counts.forEach((v) => {
    if (v > maxVal) maxVal = v;
  });
  const normalized = new Map<string, number>();
  counts.forEach((v, k) => normalized.set(k, v / maxVal));
  return normalized;
}

export type DynamicCardTag = 'Hợp gu bạn' | 'Món quen' | 'Món mới nên thử' | null;

export interface RankedProductResult {
  product: Product;
  cosineScore: number;
  collabScore: number;
  bestsellerScore: number;
  hybridScore: number;
  matchPercent: number;
  purchaseCountByUser: number;
  dynamicTag: DynamicCardTag;
  reasonLine: string;
}

/**
 * Xếp hạng toàn bộ sản phẩm theo công thức lai ghép do Admin cấu hình:
 * Score = wContent * CosineSimilarity + wCollab * Collaborative + wBest * Bestseller
 */
export function rankProductsForUser(
  products: Product[],
  user: UserProfile,
  userOrders: Order[],
  allOrders: Order[],
  settings: AlgorithmSettings = DEFAULT_ALGORITHM_SETTINGS
): RankedProductResult[] {
  const userVec = buildUserTasteVector(user, userOrders, products);

  const userPurchaseCountMap = new Map<string, number>();
  for (const ord of userOrders) {
    if (ord.status === 'cancelled') continue;
    for (const it of ord.items) {
      userPurchaseCountMap.set(
        it.productId,
        (userPurchaseCountMap.get(it.productId) || 0) + it.quantity
      );
    }
  }

  const seedIds = Array.from(userPurchaseCountMap.keys());
  const collabMap = computeCollaborativeScoreMap(
    seedIds.length > 0 ? seedIds : ['tra-dao-cam-sa', 'matcha-latte-yen-mach'],
    allOrders
  );
  const bestsellerMap = computeBestsellerScoreMap(products, allOrders);

  const totalWeight = Math.max(
    1,
    settings.contentWeight + settings.collabWeight + settings.bestsellerWeight
  );
  const wContent = settings.contentWeight / totalWeight;
  const wCollab = settings.collabWeight / totalWeight;
  const wBest = settings.bestsellerWeight / totalWeight;

  const wantsCaffeineFree = user.tasteTags.some((t) =>
    t.toLowerCase().includes('khôngcaffeine')
  );

  const results: RankedProductResult[] = products.map((product) => {
    const attr = getProductAttributes(product);
    const pVec = productToVector(product);
    let cosineScore = computeCosineSimilarity(userVec, pVec);

    // Nếu user có gu Không Caffeine mà sản phẩm có caffeine -> giảm độ tương đồng Content-based rõ rệt
    if (wantsCaffeineFree && attr.hasCaffeine && product.category === 'drinks') {
      cosineScore = Math.max(0.18, cosineScore * 0.45);
    }

    const collabScore = collabMap.get(product.id) || 0;
    const bestsellerScore = bestsellerMap.get(product.id) || 0;

    const hybridScore =
      wContent * cosineScore + wCollab * collabScore + wBest * bestsellerScore;

    const matchPercent = Math.min(99, Math.max(42, Math.round(cosineScore * 100)));
    const purchaseCountByUser = userPurchaseCountMap.get(product.id) || 0;

    let dynamicTag: DynamicCardTag = null;
    if (user.isSignedIn && purchaseCountByUser > 0) {
      dynamicTag = 'Món quen';
    } else if (matchPercent >= 74) {
      dynamicTag = 'Hợp gu bạn';
    } else if (product.isNewArrival) {
      dynamicTag = 'Món mới nên thử';
    }

    let reasonLine = `${attr.flavorProfile} · Độ đậm ${attr.strength}/5 · Ngọt ${attr.sweetness}/5`;
    if (dynamicTag === 'Món quen') {
      reasonLine = `Bạn đã đặt ${purchaseCountByUser} phần · Độ tương đồng ${matchPercent}%`;
    } else if (dynamicTag === 'Hợp gu bạn') {
      reasonLine = `Hợp gu ${matchPercent}% · ${attr.flavorProfile} (${
        attr.hasCaffeine ? 'Có Caffeine' : '0% Caffeine'
      })`;
    } else if (dynamicTag === 'Món mới nên thử') {
      reasonLine = `Món mới · Gợi ý mở rộng vị giác (${attr.flavorProfile})`;
    }

    return {
      product,
      cosineScore,
      collabScore,
      bestsellerScore,
      hybridScore,
      matchPercent,
      purchaseCountByUser,
      dynamicTag,
      reasonLine,
    };
  });

  results.sort((a, b) => b.hybridScore - a.hybridScore || b.cosineScore - a.cosineScore);
  return results;
}

/**
 * Tìm các món tương tự cho GET /api/recommend/similar/:productId
 * Kết hợp Cosine Similarity giữa 2 sản phẩm + Item-based Collaborative Filtering
 */
export function getSimilarProductsByAlgorithm(
  targetProduct: Product,
  allProducts: Product[],
  allOrders: Order[],
  settings: AlgorithmSettings = DEFAULT_ALGORITHM_SETTINGS,
  limit = 4
): RankedProductResult[] {
  const targetVec = productToVector(targetProduct);
  const collabMap = computeCollaborativeScoreMap([targetProduct.id], allOrders);
  const bestsellerMap = computeBestsellerScoreMap(allProducts, allOrders);

  const totalWeight = Math.max(
    1,
    settings.contentWeight + settings.collabWeight + settings.bestsellerWeight
  );
  const wContent = settings.contentWeight / totalWeight;
  const wCollab = settings.collabWeight / totalWeight;
  const wBest = settings.bestsellerWeight / totalWeight;

  const list: RankedProductResult[] = [];
  for (const candidate of allProducts) {
    if (candidate.id === targetProduct.id || candidate.isOutOfStock) continue;
    const attr = getProductAttributes(candidate);
    const cosineScore = computeCosineSimilarity(targetVec, productToVector(candidate));
    const collabScore = collabMap.get(candidate.id) || 0;
    const bestsellerScore = bestsellerMap.get(candidate.id) || 0;
    const hybridScore =
      wContent * cosineScore + wCollab * collabScore + wBest * bestsellerScore;
    const matchPercent = Math.min(99, Math.max(45, Math.round(cosineScore * 100)));

    list.push({
      product: candidate,
      cosineScore,
      collabScore,
      bestsellerScore,
      hybridScore,
      matchPercent,
      purchaseCountByUser: 0,
      dynamicTag: candidate.isNewArrival
        ? 'Món mới nên thử'
        : matchPercent >= 74
        ? 'Hợp gu bạn'
        : null,
      reasonLine:
        collabScore > 0.35
          ? `Khách mua ${targetProduct.name} thường chọn kèm · ${attr.flavorProfile}`
          : `Tương đồng ${matchPercent}% về hương vị ${attr.flavorProfile}`,
    });
  }

  list.sort((a, b) => b.hybridScore - a.hybridScore);
  return list.slice(0, limit);
}

/**
 * Khởi tạo dữ liệu nhật ký hành vi (interactions table) chuẩn DB:
 * { id, user_id, product_id, action, source, is_recommended, timestamp }
 */
export function buildInitialInteractions(
  products: Product[],
  orders: Order[],
  referenceDate = new Date()
): InteractionEvent[] {
  const events: InteractionEvent[] = [];
  let seq = 1;

  const isoAtOffset = (hoursAgo: number) =>
    new Date(referenceDate.getTime() - hoursAgo * 3600 * 1000).toISOString();

  const pushEvent = (
    user_id: string,
    product_id: string,
    action: InteractionAction,
    source: InteractionEvent['source'],
    is_recommended: boolean,
    hoursAgo: number
  ) => {
    events.push({
      id: `int-${seq++}`,
      user_id,
      product_id,
      action,
      source,
      is_recommended,
      timestamp: isoAtOffset(hoursAgo),
    });
  };

  // Seed các lượt gợi ý hiệu quả (CTR & Conversion cao)
  const highPerformers = [
    { pid: 'tra-dao-cam-sa', views: 28, clicks: 19, adds: 14, buys: 11 },
    { pid: 'matcha-latte-yen-mach', views: 24, clicks: 15, adds: 11, buys: 8 },
    { pid: 'ca-phe-pho-mai', views: 22, clicks: 14, adds: 10, buys: 7 },
    { pid: 'banh-quy-bo-vani', views: 19, clicks: 11, adds: 8, buys: 6 },
    { pid: 'tra-vai-hoa-hong', views: 18, clicks: 10, adds: 7, buys: 5 },
  ];

  // Seed các món được gợi ý nhiều nhưng ít người mua (để Admin chẩn đoán thuật toán)
  const lowConversionSuggested = [
    { pid: 'o-long-tram-huong', views: 21, clicks: 4, adds: 1, buys: 0 },
    { pid: 'voucher-e-gift-200k', views: 18, clicks: 3, adds: 1, buys: 0 },
    { pid: 'choi-danh-matcha-chasen', views: 16, clicks: 3, adds: 0, buys: 0 },
    { pid: 'hop-bach-tra-mau-don', views: 15, clicks: 2, adds: 1, buys: 0 },
    { pid: 'ong-hut-inox-eco', views: 14, clicks: 2, adds: 0, buys: 0 },
  ];

  const users = ['0908123456', '0912345678', '0987654321', '0933445566', '0977889900'];

  for (const row of [...highPerformers, ...lowConversionSuggested]) {
    if (!products.some((p) => p.id === row.pid)) continue;
    for (let i = 0; i < row.views; i++) {
      pushEvent(users[i % users.length], row.pid, 'view', 'home_recommend', true, 2 + i * 2);
    }
    for (let i = 0; i < row.clicks; i++) {
      pushEvent(users[i % users.length], row.pid, 'click', 'home_recommend', true, 1.5 + i * 2);
    }
    for (let i = 0; i < row.adds; i++) {
      pushEvent(users[i % users.length], row.pid, 'add_to_cart', 'side_cart', true, 1 + i * 2);
    }
    for (let i = 0; i < row.buys; i++) {
      pushEvent(users[i % users.length], row.pid, 'purchase', 'home_recommend', true, 0.5 + i * 2);
    }
  }

  // Ghi nhận thêm từ các đơn hàng thực tế
  orders.slice(0, 8).forEach((ord, idx) => {
    ord.items.forEach((it) => {
      pushEvent(
        ord.recipientPhone || 'guest',
        it.productId,
        'purchase',
        'menu',
        idx % 2 === 0,
        idx + 1
      );
    });
  });

  return events.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export interface ProductRecommendationStat {
  productId: string;
  name: string;
  image: string;
  flavorProfile: FlavorProfile;
  recommendedViews: number;
  recommendedClicks: number;
  recommendedAdds: number;
  recommendedPurchases: number;
  ctrPct: number;
  conversionPct: number;
}

export interface RecommendationAnalyticsSummary {
  totalInteractions: number;
  recommendedViews: number;
  recommendedClicks: number;
  recommendedAdds: number;
  recommendedPurchases: number;
  ctrPct: number;
  conversionPct: number;
  recommendedRevenue: number;
  top5MostRecommended: ProductRecommendationStat[];
  top5RecommendedLowPurchase: ProductRecommendationStat[];
}

export function computeRecommendationAnalytics(
  interactions: InteractionEvent[],
  products: Product[]
): RecommendationAnalyticsSummary {
  const prodMap = new Map<string, Product>();
  for (const p of products) prodMap.set(p.id, p);

  const byProduct = new Map<
    string,
    {
      views: number;
      clicks: number;
      adds: number;
      purchases: number;
    }
  >();

  let recViews = 0;
  let recClicks = 0;
  let recAdds = 0;
  let recPurchases = 0;
  let recommendedRevenue = 0;

  for (const ev of interactions) {
    if (!ev.is_recommended) continue;
    const entry = byProduct.get(ev.product_id) || {
      views: 0,
      clicks: 0,
      adds: 0,
      purchases: 0,
    };
    if (ev.action === 'view') {
      entry.views += 1;
      recViews += 1;
    } else if (ev.action === 'click') {
      entry.clicks += 1;
      recClicks += 1;
    } else if (ev.action === 'add_to_cart') {
      entry.adds += 1;
      recAdds += 1;
    } else if (ev.action === 'purchase') {
      entry.purchases += 1;
      recPurchases += 1;
      const p = prodMap.get(ev.product_id);
      if (p) recommendedRevenue += p.basePrice;
    }
    byProduct.set(ev.product_id, entry);
  }

  const stats: ProductRecommendationStat[] = [];
  byProduct.forEach((counts, productId) => {
    const p = prodMap.get(productId);
    if (!p) return;
    const attr = getProductAttributes(p);
    const ctrPct =
      counts.views > 0 ? Math.min(100, Math.round((counts.clicks / counts.views) * 1000) / 10) : 0;
    const conversionPct =
      counts.clicks > 0
        ? Math.min(100, Math.round((counts.purchases / counts.clicks) * 1000) / 10)
        : 0;
    stats.push({
      productId: p.id,
      name: p.name,
      image: p.image,
      flavorProfile: attr.flavorProfile,
      recommendedViews: counts.views,
      recommendedClicks: counts.clicks,
      recommendedAdds: counts.adds,
      recommendedPurchases: counts.purchases,
      ctrPct,
      conversionPct,
    });
  });

  const top5MostRecommended = [...stats]
    .sort((a, b) => b.recommendedViews - a.recommendedViews || b.recommendedClicks - a.recommendedClicks)
    .slice(0, 5);

  const top5RecommendedLowPurchase = [...stats]
    .filter((s) => s.recommendedViews >= 5)
    .sort(
      (a, b) =>
        a.recommendedPurchases - b.recommendedPurchases ||
        a.conversionPct - b.conversionPct ||
        b.recommendedViews - a.recommendedViews
    )
    .slice(0, 5);

  const ctrPct =
    recViews > 0 ? Math.min(100, Math.round((recClicks / recViews) * 1000) / 10) : 0;
  const conversionPct =
    recClicks > 0 ? Math.min(100, Math.round((recPurchases / recClicks) * 1000) / 10) : 0;

  return {
    totalInteractions: interactions.length,
    recommendedViews: recViews,
    recommendedClicks: recClicks,
    recommendedAdds: recAdds,
    recommendedPurchases: recPurchases,
    ctrPct,
    conversionPct,
    recommendedRevenue,
    top5MostRecommended,
    top5RecommendedLowPurchase,
  };
}

/**
 * Phân khúc người dùng (Segmentation): User mới | User trung thành | User ít hoạt động
 */
export function classifyCustomerSegment(
  record: ManagedCustomerRecord,
  validOrdersCount: number,
  lastOrderDateStr?: string
): { segment: CustomerSegmentType; label: string } {
  if (record.segmentOverride) {
    const map: Record<CustomerSegmentType, string> = {
      new_user: 'User mới',
      loyal_user: 'User trung thành',
      inactive_user: 'User ít hoạt động',
    };
    return { segment: record.segmentOverride, label: map[record.segmentOverride] };
  }

  if (validOrdersCount >= 2) {
    return { segment: 'loyal_user', label: 'User trung thành' };
  }

  // Nếu có ngày đơn gần nhất cũ hơn 20 ngày hoặc chưa phát sinh đơn & điểm thấp -> Ít hoạt động
  if (validOrdersCount === 0 && record.points < 100) {
    return { segment: 'inactive_user', label: 'User ít hoạt động' };
  }

  if (lastOrderDateStr) {
    const match = lastOrderDateStr.match(/(\d{2})\/(\d{2})\/(\d{4})/);
    if (match) {
      const dt = new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1]));
      const diffDays = (Date.now() - dt.getTime()) / (1000 * 3600 * 24);
      if (diffDays > 25 && validOrdersCount <= 1) {
        return { segment: 'inactive_user', label: 'User ít hoạt động' };
      }
    }
  }

  return { segment: 'new_user', label: 'User mới' };
}
