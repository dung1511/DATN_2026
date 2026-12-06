import {
  AlgorithmSettings,
  CustomerSegmentType,
  FlavorProfile,
  InteractionAction,
  InteractionEvent,
  InteractionSource,
  ManagedCustomerRecord,
  MilkPreference,
  ModuleRecommendationStat,
  Order,
  Product,
  ProductAttributes,
  TastePreferences,
  TimeContextPeriod,
  UserProfile,
  XaiReason,
} from '../types';

export type TastePriorityDimension = 'caffeineStrength' | 'sweetness' | 'sourness' | 'milkType';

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

const MILK_INDEX: Record<MilkPreference, number> = {
  none: 0,
  dairy: 1,
  plant: 2,
};

const VECTOR_LEN = 16;

/**
 * Chuẩn hóa & trích xuất thuộc tính sản phẩm (Product Attributes):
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
    ...(product.flavorTags || []),
  ]
    .join(' ')
    .toLowerCase();
  const nameLower = product.name.toLowerCase();

  let flavorProfile: FlavorProfile = 'Trà nguyên bản';
  if (product.category === 'pastries') flavorProfile = 'Bánh ngọt';
  else if (product.category === 'accessories') flavorProfile = 'Trà cụ';
  else if (groups.includes('cà phê') || nameLower.includes('cà phê')) flavorProfile = 'Cà phê';
  else if (
    groups.includes('trà trái cây') ||
    nameLower.includes('đào') ||
    nameLower.includes('vải') ||
    nameLower.includes('mận') ||
    nameLower.includes('ổi') ||
    nameLower.includes('dâu') ||
    nameLower.includes('bưởi') ||
    nameLower.includes('dưa')
  )
    flavorProfile = 'Trái cây';
  else if (
    groups.includes('cacao & matcha') ||
    nameLower.includes('matcha') ||
    nameLower.includes('cacao')
  )
    flavorProfile = 'Cacao & Matcha';
  else if (groups.includes('sữa hạt') || nameLower.includes('sữa')) flavorProfile = 'Sữa hạt';
  else if (groups.includes('thảo mộc') || nameLower.includes('cúc') || nameLower.includes('gạo lứt'))
    flavorProfile = 'Thảo mộc';

  let strength: 1 | 2 | 3 | 4 | 5 = product.caffeineScore ?? 3;
  if (!product.caffeineScore) {
    const strengthSensory = product.sensoryNotes?.find(
      (s) => s.label.toLowerCase().includes('đậm') || s.label.toLowerCase().includes('chát')
    );
    if (strengthSensory) {
      strength = Math.min(5, Math.max(1, strengthSensory.level)) as 1 | 2 | 3 | 4 | 5;
    } else if (flavorProfile === 'Cà phê') {
      strength = 4;
    } else if (flavorProfile === 'Thảo mộc' || flavorProfile === 'Sữa hạt') {
      strength = 2;
    }
  }

  let sweetness: 1 | 2 | 3 | 4 | 5 = product.sweetnessLevel ?? 2;
  if (!product.sweetnessLevel) {
    const sweetSensory = product.sensoryNotes?.find(
      (s) => s.label.toLowerCase().includes('ngọt') || s.label.toLowerCase().includes('béo')
    );
    if (sweetSensory) {
      sweetness = Math.min(5, Math.max(1, sweetSensory.level)) as 1 | 2 | 3 | 4 | 5;
    } else if (groups.includes('ít ngọt') || groups.includes('ít đường')) {
      sweetness = 2;
    } else if (flavorProfile === 'Bánh ngọt') {
      sweetness = 3;
    }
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

function getProductSourness(product: Product, attr: ProductAttributes): number {
  if (product.sournessLevel) return product.sournessLevel;
  if (attr.flavorProfile === 'Trái cây') return 4;
  if (attr.flavorProfile === 'Cà phê') return 2;
  return 1;
}

function getProductMilkType(product: Product, attr: ProductAttributes): MilkPreference {
  if (product.milkType) return product.milkType;
  const hay = `${product.name} ${product.tags.join(' ')} ${product.ingredients || ''}`.toLowerCase();
  if (hay.includes('yến mạch') || hay.includes('sữa hạt') || hay.includes('cốt dừa') || hay.includes('thuần chay')) {
    return 'plant';
  }
  if (hay.includes('phô mai') || hay.includes('kem') || hay.includes('bơ') || hay.includes('sữa')) {
    return 'dairy';
  }
  if (attr.flavorProfile === 'Sữa hạt') return 'plant';
  return 'none';
}

/**
 * Vector hóa 1 sản phẩm thành mảng số 16 chiều:
 * [0: strengthNorm, 1: sweetnessNorm, 2: sournessNorm, 3: caffeineFlag,
 *  4..6: milkType one-hot (none|dairy|plant), 7..14: 8 flavor profiles, 15: creaminessNorm]
 */
export function productToVector(product: Product): number[] {
  const attr = getProductAttributes(product);
  const sourness = getProductSourness(product, attr);
  const milk = getProductMilkType(product, attr);
  const creaminess = product.creaminessLevel ?? (milk === 'none' ? 1 : 4);

  const vec = new Array<number>(VECTOR_LEN).fill(0);
  vec[0] = (product.caffeineScore ?? attr.strength) / 5;
  vec[1] = (product.sweetnessLevel ?? attr.sweetness) / 5;
  vec[2] = sourness / 5;
  vec[3] = attr.hasCaffeine ? 0.95 : 0.1;
  vec[4 + MILK_INDEX[milk]] = 0.75;
  vec[7 + ALL_FLAVOR_INDEX[attr.flavorProfile]] = 1.2;
  vec[15] = creaminess / 5;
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

const ACTION_WEIGHTS: Record<InteractionAction, number> = {
  view: 0.45,
  click: 1.0,
  add_to_cart: 1.8,
  purchase: 2.5,
  like: 2.0,
  dislike: -1.5,
};

export function matchesTimeContextProduct(
  product: Product,
  period: TimeContextPeriod
): boolean {
  const attr = getProductAttributes(product);
  const caffeineScore = product.caffeineScore ?? attr.strength;
  const sweetnessLevel = product.sweetnessLevel ?? attr.sweetness;
  const sournessLevel = getProductSourness(product, attr);
  const tagsLower = product.tags.map((t) => t.toLowerCase());

  if (period === 'morning') {
    return (
      caffeineScore >= 4 ||
      product.caffeineLevel === 'high' ||
      attr.flavorProfile === 'Cà phê'
    );
  }
  if (period === 'afternoon') {
    return (
      sournessLevel >= 3 ||
      attr.flavorProfile === 'Trái cây' ||
      tagsLower.some((t) => t.includes('trà trái cây') || t.includes('thanh mát') || t.includes('giải nhiệt'))
    );
  }
  if (period === 'evening') {
    return (
      sweetnessLevel <= 3 ||
      tagsLower.some((t) => t.includes('ít ngọt') || t.includes('ít đường'))
    );
  }
  // night (19h-23h & đêm)
  return (
    caffeineScore <= 2 ||
    !attr.hasCaffeine ||
    product.caffeineLevel === 'none' ||
    product.caffeineLevel === 'low'
  );
}

export function inferTasteProfileFromLikes(likedProducts: Product[]): {
  tasteTags: string[];
  tastePreferences: TastePreferences;
} {
  if (likedProducts.length === 0) {
    return {
      tasteTags: [],
      tastePreferences: {
        caffeineStrength: 3,
        sweetness: 2,
        sourness: 3,
        milkType: 'none',
      },
    };
  }

  let sumStrength = 0;
  let sumSweet = 0;
  let sumSour = 0;
  let sweetHighCount = 0;
  let sweetLowCount = 0;
  let noCaffeineCount = 0;
  let highStrengthCount = 0;
  let fruitCount = 0;
  let coffeeCount = 0;
  let matchaCount = 0;
  let herbCount = 0;
  const milkCounts: Record<MilkPreference, number> = { none: 0, dairy: 0, plant: 0 };

  for (const p of likedProducts) {
    const attr = getProductAttributes(p);
    const strength = p.caffeineScore ?? attr.strength;
    const sweet = p.sweetnessLevel ?? attr.sweetness;
    const sour = getProductSourness(p, attr);
    const milk = getProductMilkType(p, attr);

    sumStrength += strength;
    sumSweet += sweet;
    sumSour += sour;
    milkCounts[milk] += 1;

    if (sweet >= 4) sweetHighCount += 1;
    if (sweet <= 2) sweetLowCount += 1;
    if (!attr.hasCaffeine || strength <= 1) noCaffeineCount += 1;
    if (strength >= 4) highStrengthCount += 1;
    if (attr.flavorProfile === 'Trái cây') fruitCount += 1;
    if (attr.flavorProfile === 'Cà phê') coffeeCount += 1;
    if (attr.flavorProfile === 'Cacao & Matcha') matchaCount += 1;
    if (attr.flavorProfile === 'Thảo mộc') herbCount += 1;
  }

  const tags = new Set<string>();
  if (sweetLowCount >= 3 || (sweetLowCount >= 2 && sweetLowCount > sweetHighCount)) {
    tags.add('#ÍtĐường');
  } else if (sweetHighCount >= 3) {
    tags.add('#NgọtDịu');
  }
  if (fruitCount >= 2) tags.add('#TràTráiCây');
  if (coffeeCount >= 2) tags.add('#CàPhê');
  if (matchaCount >= 2) tags.add('#MatchaUji');
  if (herbCount >= 2) tags.add('#ThảoMộc');
  if (noCaffeineCount >= 2) tags.add('#KhôngCaffeine');
  if (highStrengthCount >= 2) tags.add('#ĐậmVị');
  if (milkCounts.plant >= 2) tags.add('#KhôngSữaBò');

  if (tags.size === 0) {
    const topFlavor = getProductAttributes(likedProducts[0]).flavorProfile;
    if (topFlavor === 'Trái cây') tags.add('#TràTráiCây');
    else if (topFlavor === 'Cà phê') tags.add('#CàPhê');
    else tags.add('#ÍtĐường');
  }

  const n = likedProducts.length;
  const clamp5 = (v: number) => Math.min(5, Math.max(1, Math.round(v))) as 1 | 2 | 3 | 4 | 5;
  const bestMilk: MilkPreference =
    milkCounts.plant >= milkCounts.dairy && milkCounts.plant >= milkCounts.none
      ? 'plant'
      : milkCounts.dairy > milkCounts.none
      ? 'dairy'
      : 'none';

  return {
    tasteTags: Array.from(tags),
    tastePreferences: {
      caffeineStrength: clamp5(sumStrength / n),
      sweetness: clamp5(sumSweet / n),
      sourness: clamp5(sumSour / n),
      milkType: bestMilk,
    },
  };
}

/**
 * Xây dựng Vector Gu của User từ:
 * 1) `tastePreferences` (thanh trượt 1-5: Độ đậm, Độ ngọt, Độ chua, Loại sữa)
 * 2) `tasteTags` (#TràTráiCây, #ÍtĐường, #KhôngCaffeine...)
 * 3) Lịch sử đơn hàng (`userOrders`) & hành vi tương tác (`userInteractions`)
 */
export function buildUserTasteVector(
  user: UserProfile,
  userOrders: Order[],
  allProducts: Product[],
  userInteractions: InteractionEvent[] = [],
  priorityDimension?: TastePriorityDimension
): number[] {
  const vec = new Array<number>(VECTOR_LEN).fill(0);
  const prefs = user.tastePreferences;

  const strengthBias = priorityDimension === 'caffeineStrength' ? 1.65 : 1.0;
  const sweetBias = priorityDimension === 'sweetness' ? 1.65 : 1.0;
  const sourBias = priorityDimension === 'sourness' ? 1.65 : 1.0;
  const milkBias = priorityDimension === 'milkType' ? 1.65 : 1.0;

  if (prefs) {
    vec[0] = (prefs.caffeineStrength / 5) * strengthBias;
    vec[1] = (prefs.sweetness / 5) * sweetBias;
    vec[2] = (prefs.sourness / 5) * sourBias;
    vec[3] =
      (prefs.caffeineStrength <= 1 ? 0.12 : Math.min(1, prefs.caffeineStrength / 4.5)) *
      strengthBias;
    vec[4 + MILK_INDEX[prefs.milkType]] += 0.9 * milkBias;
    vec[15] = (prefs.milkType === 'none' ? 0.2 : 0.78) * milkBias;

    // Gợi ý hương vị tự nhiên từ thanh trượt vị giác
    if (prefs.sourness >= 3) {
      vec[7 + ALL_FLAVOR_INDEX['Trái cây']] += 0.9 * sourBias;
    }
    if (prefs.caffeineStrength >= 4) {
      vec[7 + ALL_FLAVOR_INDEX['Cà phê']] += 0.65 * strengthBias;
      vec[7 + ALL_FLAVOR_INDEX['Trà nguyên bản']] += 0.55 * strengthBias;
    }
    if (prefs.caffeineStrength <= 2 && prefs.milkType === 'none') {
      vec[7 + ALL_FLAVOR_INDEX['Thảo mộc']] += 0.75;
    }
    if (prefs.milkType === 'plant') {
      vec[7 + ALL_FLAVOR_INDEX['Sữa hạt']] += 0.7 * milkBias;
      vec[7 + ALL_FLAVOR_INDEX['Cacao & Matcha']] += 0.5;
    } else if (prefs.milkType === 'dairy') {
      vec[7 + ALL_FLAVOR_INDEX['Sữa hạt']] += 0.45 * milkBias;
      vec[7 + ALL_FLAVOR_INDEX['Cà phê']] += 0.35;
    }
  } else {
    vec[0] = 0.55;
    vec[1] = 0.42;
    vec[2] = 0.45;
    vec[3] = 0.55;
    vec[4] = 0.4;
    vec[15] = 0.4;
  }

  const tagsJoined = (user.tasteTags || []).join(' ').toLowerCase();

  if (!prefs) {
    if (tagsJoined.includes('ítđường') || tagsJoined.includes('ítngọt')) {
      vec[1] = Math.min(vec[1], 0.32);
    }
    if (tagsJoined.includes('đậmvị')) {
      vec[0] = Math.max(vec[0], 0.85);
    }
  }
  if (tagsJoined.includes('khôngcaffeine') && (!prefs || prefs.caffeineStrength <= 2)) {
    vec[3] = 0.08;
    vec[7 + ALL_FLAVOR_INDEX['Thảo mộc']] += 0.75;
    vec[7 + ALL_FLAVOR_INDEX['Sữa hạt']] += 0.5;
  }
  if (tagsJoined.includes('tràtráicây')) {
    vec[7 + ALL_FLAVOR_INDEX['Trái cây']] += 1.05;
  }
  if (tagsJoined.includes('thảomộc')) {
    vec[7 + ALL_FLAVOR_INDEX['Thảo mộc']] += 0.95;
  }
  if (tagsJoined.includes('khôngsữabò') || tagsJoined.includes('thuầnchay')) {
    vec[6] += 0.75; // plant milk
    vec[7 + ALL_FLAVOR_INDEX['Sữa hạt']] += 0.75;
    vec[7 + ALL_FLAVOR_INDEX['Trái cây']] += 0.3;
  }
  if (tagsJoined.includes('càphê')) {
    vec[7 + ALL_FLAVOR_INDEX['Cà phê']] += 1.05;
    if (!prefs) vec[3] = 0.95;
  }
  if (tagsJoined.includes('matcha') || tagsJoined.includes('cacao')) {
    vec[7 + ALL_FLAVOR_INDEX['Cacao & Matcha']] += 1.05;
  }
  if (tagsJoined.includes('oolong')) {
    vec[7 + ALL_FLAVOR_INDEX['Trà nguyên bản']] += 0.85;
  }
  if (tagsJoined.includes('bánhngọt')) {
    vec[7 + ALL_FLAVOR_INDEX['Bánh ngọt']] += 0.7;
  }

  // Implicit Feedback từ cả Đơn hàng + Nhật ký tương tác (view, click, add_to_cart, purchase)
  const validOrders = userOrders.filter((o) => o.status !== 'cancelled');
  let totalImplicitWeight = 0;
  const historyVec = new Array<number>(VECTOR_LEN).fill(0);

  for (const ord of validOrders) {
    for (const item of ord.items) {
      const prod = allProducts.find((p) => p.id === item.productId);
      if (!prod) continue;
      const pVec = productToVector(prod);
      const w = item.quantity * 2.5;
      for (let i = 0; i < VECTOR_LEN; i++) {
        historyVec[i] += pVec[i] * w;
      }
      totalImplicitWeight += w;
    }
  }

  for (const ev of userInteractions) {
    if (ev.action === 'dislike') continue;
    const prod = allProducts.find((p) => p.id === ev.product_id);
    if (!prod) continue;
    const pVec = productToVector(prod);
    const w = Math.max(0.2, ACTION_WEIGHTS[ev.action] ?? 0.5);
    for (let i = 0; i < VECTOR_LEN; i++) {
      historyVec[i] += pVec[i] * w;
    }
    totalImplicitWeight += w;
  }

  if (totalImplicitWeight > 0) {
    for (let i = 0; i < VECTOR_LEN; i++) {
      // Giữ thanh trượt vị giác chủ động chiếm ưu thế rõ rệt (85/15 trên các trục thanh trượt khi user kéo)
      const isSliderAxis = i === 0 || i === 1 || i === 2 || i === 3 || (i >= 4 && i <= 6);
      const profileWeight = prefs && isSliderAxis ? 0.85 : 0.6;
      vec[i] = vec[i] * profileWeight + (historyVec[i] / totalImplicitWeight) * (1 - profileWeight);
    }
  } else if (
    !prefs &&
    !tagsJoined.includes('tràtráicây') &&
    !tagsJoined.includes('càphê') &&
    !tagsJoined.includes('thảomộc')
  ) {
    // Khách mới chưa có dữ liệu -> cân bằng đa dạng nhóm vị giác
    vec[7 + ALL_FLAVOR_INDEX['Trái cây']] += 0.8;
    vec[7 + ALL_FLAVOR_INDEX['Trà nguyên bản']] += 0.7;
    vec[7 + ALL_FLAVOR_INDEX['Bánh ngọt']] += 0.5;
  }

  return vec;
}

/**
 * Hybrid Collaborative Filtering trên cả Đơn hàng + Bảng `interactions`:
 * 1) Item-Item Co-occurrence từ các đơn hàng có chứa món hạt giống
 * 2) User-User Behavioral Similarity: tìm các user khác có cùng hành vi mua/click/thêm giỏ
 *    để đề xuất những món họ đã mua hoặc tương tác cao.
 */
export function computeCollaborativeScoreMap(
  seedProductIds: string[],
  allOrders: Order[],
  interactions: InteractionEvent[] = [],
  activeUserId?: string
): Map<string, number> {
  const scores = new Map<string, number>();
  const validOrders = allOrders.filter((o) => o.status !== 'cancelled');
  const seedSet = new Set(seedProductIds);

  if (seedSet.size === 0) {
    return scores;
  }

  // 1. Item-Item Co-occurrence từ lịch sử đơn hàng
  for (const order of validOrders) {
    const orderProductIds = Array.from(new Set(order.items.map((it) => it.productId)));
    const overlapCount = orderProductIds.filter((id) => seedSet.has(id)).length;
    if (overlapCount === 0) continue;

    for (const pid of orderProductIds) {
      scores.set(pid, (scores.get(pid) || 0) + overlapCount * 1.4);
    }
  }

  // 2. User-User Similarity từ cả Orders + Interactions (giới hạn cửa sổ 7 ngày gần nhất hoặc tối đa 1000 events)
  const sevenDaysAgoMs = Date.now() - 7 * 24 * 3600 * 1000;
  const boundedInteractions = interactions
    .filter((ev) => {
      const ts = Date.parse(ev.timestamp);
      return Number.isNaN(ts) || ts >= sevenDaysAgoMs;
    })
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .slice(0, 1000);

  const userVectorMap = new Map<string, Map<string, number>>();
  const addUserSignal = (uid: string, pid: string, w: number) => {
    if (!uid || uid === activeUserId) return;
    let map = userVectorMap.get(uid);
    if (!map) {
      map = new Map<string, number>();
      userVectorMap.set(uid, map);
    }
    map.set(pid, (map.get(pid) || 0) + w);
  };

  for (const ord of validOrders) {
    const uid = ord.userId || ord.recipientPhone;
    for (const it of ord.items) {
      addUserSignal(uid, it.productId, 2.5 * it.quantity);
    }
  }

  for (const ev of boundedInteractions) {
    if (ev.action === 'dislike') continue;
    addUserSignal(ev.user_id, ev.product_id, Math.max(0.2, ACTION_WEIGHTS[ev.action] ?? 0.5));
  }

  userVectorMap.forEach((otherSignals) => {
    let overlapScore = 0;
    otherSignals.forEach((weight, pid) => {
      if (seedSet.has(pid)) {
        overlapScore += weight;
      }
    });
    if (overlapScore <= 0) return;

    // Chuẩn hóa mức tương đồng giữa user hiện tại và user đồng gu
    const similarityFactor = Math.min(2.5, overlapScore / Math.max(2, seedSet.size));
    otherSignals.forEach((weight, pid) => {
      scores.set(pid, (scores.get(pid) || 0) + weight * similarityFactor * 0.45);
    });
  });

  let maxScore = 0;
  scores.forEach((v) => {
    if (v > maxScore) maxScore = v;
  });

  if (maxScore > 0) {
    scores.forEach((v, k) => {
      scores.set(k, v / maxScore);
    });
  }

  return scores;
}

function parseOrderDateQuick(dateStr: string): Date | null {
  const m = dateStr.match(/(\d{1,2}):(\d{2})\s*-\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) {
    return new Date(Number(m[5]), Number(m[4]) - 1, Number(m[3]), Number(m[1]), Number(m[2]));
  }
  return null;
}

/**
 * Tính điểm phổ biến Bestseller ưu tiên lượt `purchase` & đơn hàng trong 7 ngày gần nhất
 */
export function computeBestsellerScoreMap(
  products: Product[],
  allOrders: Order[],
  interactions: InteractionEvent[] = [],
  referenceDate = new Date()
): Map<string, number> {
  const sevenDaysAgoMs = referenceDate.getTime() - 7 * 24 * 3600 * 1000;
  const counts = new Map<string, number>();

  for (const p of products) {
    counts.set(p.id, (p.isBestSeller ? 3.5 : 0) + Math.min(4, p.reviewCount / 45));
  }

  for (const ord of allOrders) {
    if (ord.status === 'cancelled') continue;
    const dt = parseOrderDateQuick(ord.date);
    const isLast7Days = dt ? dt.getTime() >= sevenDaysAgoMs : false;
    const recencyWeight = isLast7Days ? 2.4 : 1.0;

    for (const it of ord.items) {
      counts.set(it.productId, (counts.get(it.productId) || 0) + it.quantity * recencyWeight);
    }
  }

  for (const ev of interactions) {
    if (ev.action !== 'purchase') continue;
    const ts = Date.parse(ev.timestamp);
    if (!Number.isNaN(ts) && ts >= sevenDaysAgoMs) {
      counts.set(ev.product_id, (counts.get(ev.product_id) || 0) + 2.0);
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
  timeContextMatch?: boolean;
  inferredTasteTags?: string[];
}

/**
 * Xếp hạng sản phẩm theo công thức lai ghép do Admin cấu hình + Diversity Penalty + Swipe Like/Dislike + Time Context:
 * Score = wContent * CosineSimilarity + wCollab * Collaborative + wBest * Bestseller + TimeBoost - DiversityPenalty
 */
export function rankProductsForUser(
  products: Product[],
  user: UserProfile,
  userOrders: Order[],
  allOrders: Order[],
  settings: AlgorithmSettings = DEFAULT_ALGORITHM_SETTINGS,
  allInteractions: InteractionEvent[] = [],
  options?: {
    excludeProductIdsForDiversity?: Set<string>;
    timePeriod?: TimeContextPeriod;
    includeDisliked?: boolean;
    priorityDimension?: TastePriorityDimension;
    randomizeTies?: boolean;
  }
): RankedProductResult[] {
  const actorId = user.id;
  const excludeDiversity = options?.excludeProductIdsForDiversity;
  const timePeriod = options?.timePeriod;
  const includeDisliked = Boolean(options?.includeDisliked);
  const priorityDimension = options?.priorityDimension;
  const randomizeTies = Boolean(options?.randomizeTies);

  const userInteractions = actorId
    ? allInteractions.filter((ev) => ev.user_id === actorId)
    : [];

  // Giải quyết trạng thái Like / Dislike mới nhất theo từng món
  const swipeDecisionMap = new Map<string, 'like' | 'dislike'>();
  const chronologicalUserInts = [...userInteractions].sort((a, b) =>
    a.timestamp.localeCompare(b.timestamp)
  );
  for (const ev of chronologicalUserInts) {
    if (ev.action === 'like' || ev.action === 'dislike') {
      swipeDecisionMap.set(ev.product_id, ev.action);
    } else if (ev.action === 'purchase' || ev.action === 'add_to_cart') {
      if (swipeDecisionMap.get(ev.product_id) === 'dislike') {
        swipeDecisionMap.delete(ev.product_id);
      }
    }
  }

  const likedProducts: Product[] = [];
  const dislikedIds = new Set<string>();
  const dislikedVectors: number[][] = [];

  swipeDecisionMap.forEach((decision, pid) => {
    const prod = products.find((p) => p.id === pid);
    if (!prod) return;
    if (decision === 'like') {
      likedProducts.push(prod);
    } else {
      dislikedIds.add(pid);
      dislikedVectors.push(productToVector(prod));
    }
  });

  // Nếu user có >= 5 lượt 'like', tự động suy ra tasteTags & bổ sung vào hồ sơ tính toán
  let effectiveUser = user;
  let inferredTasteTags: string[] = [];
  if (likedProducts.length >= 5) {
    const inferred = inferTasteProfileFromLikes(likedProducts);
    inferredTasteTags = inferred.tasteTags;
    const mergedTags = Array.from(new Set([...(user.tasteTags || []), ...inferred.tasteTags]));
    effectiveUser = {
      ...user,
      tasteTags: mergedTags,
      tastePreferences: user.tastePreferences || inferred.tastePreferences,
    };
  }

  const userVec = buildUserTasteVector(
    effectiveUser,
    userOrders,
    products,
    userInteractions,
    priorityDimension
  );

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

  // Hạt giống cho Collaborative Filtering gồm món đã mua + món đã like/click/thêm giỏ
  const interactionSeedIds = userInteractions
    .filter(
      (ev) =>
        ev.action === 'purchase' ||
        ev.action === 'add_to_cart' ||
        ev.action === 'click' ||
        ev.action === 'like'
    )
    .map((ev) => ev.product_id);

  const seedIds = Array.from(
    new Set([...Array.from(userPurchaseCountMap.keys()), ...interactionSeedIds])
  );

  const collabMap = computeCollaborativeScoreMap(
    seedIds.length > 0 ? seedIds : ['tra-dao-cam-sa', 'matcha-latte-yen-mach'],
    allOrders,
    allInteractions,
    actorId
  );
  const bestsellerMap = computeBestsellerScoreMap(products, allOrders, allInteractions);

  const totalWeight = Math.max(
    1,
    settings.contentWeight + settings.collabWeight + settings.bestsellerWeight
  );
  const wContent = settings.contentWeight / totalWeight;
  const wCollab = settings.collabWeight / totalWeight;
  const wBest = settings.bestsellerWeight / totalWeight;

  const wantsCaffeineFree =
    (effectiveUser.tastePreferences && effectiveUser.tastePreferences.caffeineStrength <= 1) ||
    effectiveUser.tasteTags.some((t) => t.toLowerCase().includes('khôngcaffeine'));

  const preferredMilk = effectiveUser.tastePreferences?.milkType;

  const activePrefs = effectiveUser.tastePreferences;

  // Hard Filtering các món lệch quá xa khẩu vị người dùng (chỉ loại hẳn khi vẫn còn >= 16 món đa dạng)
  const isHardMismatchProduct = (product: Product): boolean => {
    if (!activePrefs) return false;
    const attr = getProductAttributes(product);
    const prodSweet = product.sweetnessLevel ?? attr.sweetness;
    const prodSour = getProductSourness(product, attr);
    const prodStrength = product.caffeineScore ?? attr.strength;

    if (activePrefs.sweetness <= 1 && prodSweet >= 4) return true;
    if (activePrefs.sweetness >= 5 && prodSweet <= 1) return true;
    if (activePrefs.caffeineStrength <= 1 && prodStrength >= 4 && product.category === 'drinks') {
      return true;
    }
    if (activePrefs.sourness <= 1 && prodSour >= 4) return true;
    if (activePrefs.sourness >= 5 && prodSour <= 1) return true;
    return false;
  };

  // Lọc bỏ các món đã dislike hoặc quá tương đồng với món bị dislike (cosine >= 0.9)
  const baseCandidates = includeDisliked
    ? products
    : products.filter((product) => {
        if (dislikedIds.has(product.id)) return false;
        if (userPurchaseCountMap.has(product.id) || swipeDecisionMap.get(product.id) === 'like') {
          return true;
        }
        if (dislikedVectors.length > 0) {
          const pVec = productToVector(product);
          const maxDislikeSim = Math.max(
            ...dislikedVectors.map((dv) => computeCosineSimilarity(pVec, dv))
          );
          if (maxDislikeSim >= 0.9) return false;
        }
        return true;
      });

  const preferenceCandidates =
    activePrefs?.milkType === 'none'
      ? baseCandidates.filter(
          (product) => getProductMilkType(product, getProductAttributes(product)) === 'none'
        )
      : baseCandidates;
  const nonMismatchCandidates = preferenceCandidates.filter(
    (product) => !isHardMismatchProduct(product)
  );
  const applyHardExclusion = Boolean(activePrefs && nonMismatchCandidates.length >= 16);
  const candidateProducts = applyHardExclusion ? nonMismatchCandidates : preferenceCandidates;

  const sweetPriorityMult = priorityDimension === 'sweetness' ? 2.0 : 1.0;
  const sourPriorityMult = priorityDimension === 'sourness' ? 2.0 : 1.0;
  const strengthPriorityMult = priorityDimension === 'caffeineStrength' ? 2.0 : 1.0;
  const milkPriorityMult = priorityDimension === 'milkType' ? 2.0 : 1.0;

  const rawResults: RankedProductResult[] = candidateProducts.map((product) => {
    const attr = getProductAttributes(product);
    const pVec = productToVector(product);
    let cosineScore = computeCosineSimilarity(userVec, pVec);

    const prodSweet = product.sweetnessLevel ?? attr.sweetness;
    const prodSour = getProductSourness(product, attr);
    const prodStrength = product.caffeineScore ?? attr.strength;
    const prodMilk = getProductMilkType(product, attr);

    if (wantsCaffeineFree && attr.hasCaffeine && product.category === 'drinks') {
      cosineScore = Math.max(0.16, cosineScore * 0.42);
    }

    // Phạt nhẹ nếu người dùng chọn Không sữa / Sữa hạt nhưng món chứa sữa bò
    if (preferredMilk === 'none' && prodMilk === 'dairy') {
      cosineScore = Math.max(0.22, cosineScore * 0.68);
    } else if (preferredMilk === 'plant' && prodMilk === 'dairy') {
      cosineScore = Math.max(0.28, cosineScore * 0.78);
    }

    // Giảm điểm các món hơi giống nhóm sản phẩm user đã dislike (0.76 - 0.89)
    if (dislikedVectors.length > 0 && swipeDecisionMap.get(product.id) !== 'like') {
      const maxDislikeSim = Math.max(
        ...dislikedVectors.map((dv) => computeCosineSimilarity(pVec, dv))
      );
      if (maxDislikeSim >= 0.76) {
        cosineScore *= 0.62;
      }
    }

    let collabScore = collabMap.get(product.id) || 0;
    const bestsellerScore = bestsellerMap.get(product.id) || 0;

    if (wantsCaffeineFree && attr.hasCaffeine && product.category === 'drinks') {
      collabScore *= 0.3;
    }

    const timeContextMatch = timePeriod ? matchesTimeContextProduct(product, timePeriod) : false;

    const baseHybrid =
      wContent * cosineScore + wCollab * collabScore + wBest * bestsellerScore;
    let hybridScore = baseHybrid;

    if (activePrefs) {
      const sweetDiff = Math.abs(activePrefs.sweetness - prodSweet);
      const sourDiff = Math.abs(activePrefs.sourness - prodSour);
      const strengthDiff = Math.abs(activePrefs.caffeineStrength - prodStrength);
      const milkPenaltyPoints =
        activePrefs.milkType === prodMilk
          ? 0
          : activePrefs.milkType === 'none' && prodMilk === 'dairy'
          ? 24
          : 12;

      // HardPenalty = |user - prod| * 30 trên thang 100 điểm, nhân 2x nếu đang kéo đúng thanh trượt đó
      const hardPenalty100 =
        sweetDiff * 30 * sweetPriorityMult +
        sourDiff * 24 * sourPriorityMult +
        strengthDiff * 18 * strengthPriorityMult +
        milkPenaltyPoints * milkPriorityMult;

      const exactBonus100 =
        (sweetDiff <= 1 ? (sweetDiff === 0 ? 18 : 8) * sweetPriorityMult : 0) +
        (sourDiff <= 1 ? (sourDiff === 0 ? 16 : 7) * sourPriorityMult : 0) +
        (strengthDiff <= 1 ? (strengthDiff === 0 ? 14 : 6) * strengthPriorityMult : 0) +
        (activePrefs.milkType === prodMilk ? 14 * milkPriorityMult : 0);

      const mismatchPenalty100 = isHardMismatchProduct(product) ? 75 : 0;
      const timeBonus100 = timeContextMatch ? 10 : 0;
      const composite100 = baseHybrid * 75 + exactBonus100 + timeBonus100 - hardPenalty100 - mismatchPenalty100;

      // Chuyển đổi đơn điệu về khoảng dương (strictly > 0) để giữ thứ hạng chính xác và nhân Diversity an toàn
      hybridScore = Math.exp(composite100 / 48);

      // Cập nhật cosineScore / matchPercent phản ánh trực tiếp độ hợp gu theo thanh trượt
      const weightedMaxDiff =
        4 * sweetPriorityMult + 4 * sourPriorityMult + 4 * strengthPriorityMult + 2 * milkPriorityMult;
      const weightedActualDiff =
        sweetDiff * sweetPriorityMult +
        sourDiff * sourPriorityMult +
        strengthDiff * strengthPriorityMult +
        (activePrefs.milkType === prodMilk ? 0 : activePrefs.milkType === 'none' && prodMilk === 'dairy' ? 2 : 1) *
          milkPriorityMult;
      const sliderFit = Math.max(0, 1 - weightedActualDiff / Math.max(1, weightedMaxDiff));
      cosineScore = Math.min(0.99, Math.max(0.24, sliderFit * 0.72 + cosineScore * 0.34));
    } else if (timeContextMatch) {
      hybridScore += 0.12;
      cosineScore = Math.min(0.99, cosineScore + 0.05);
    }

    if (wantsCaffeineFree && attr.hasCaffeine && product.category === 'drinks') {
      hybridScore *= 0.18;
    }

    const matchPercent = Math.min(99, Math.max(38, Math.round(cosineScore * 100)));
    const purchaseCountByUser = userPurchaseCountMap.get(product.id) || 0;

    let dynamicTag: DynamicCardTag = null;
    if (effectiveUser.isSignedIn && purchaseCountByUser > 0) {
      dynamicTag = 'Món quen';
    } else if (matchPercent >= 74) {
      dynamicTag = 'Hợp gu bạn';
    } else if (product.isNewArrival) {
      dynamicTag = 'Món mới nên thử';
    }

    let reasonLine = `Hương ${attr.flavorProfile} thanh dịu · Độ đậm ${attr.strength}/5`;
    if (dynamicTag === 'Món quen') {
      reasonLine = `Bạn đã đặt ${purchaseCountByUser} phần · Độ hợp ${matchPercent}%`;
    } else if (dynamicTag === 'Hợp gu bạn') {
      reasonLine = `Hợp gu ${attr.flavorProfile} của bạn (${matchPercent}%)${
        !attr.hasCaffeine ? ' · Dịu nhẹ không caffeine' : ''
      }`;
    } else if (dynamicTag === 'Món mới nên thử') {
      reasonLine = `Món mới lên kệ · Gợi ý hương vị ${attr.flavorProfile}`;
    }

    if (timeContextMatch) {
      reasonLine = `${reasonLine} · Phù hợp khung giờ này`;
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
      timeContextMatch,
      inferredTasteTags: inferredTasteTags.length > 0 ? inferredTasteTags : undefined,
    };
  });

  // Shuffle adjacent near-tie groups after a deterministic sort; random comparators
  // can violate Array.sort's ordering contract and produce unstable rankings.
  rawResults.sort(
    (a, b) =>
      b.hybridScore - a.hybridScore ||
      b.cosineScore - a.cosineScore ||
      a.product.id.localeCompare(b.product.id)
  );
  if (randomizeTies) {
    for (let start = 0; start < rawResults.length; ) {
      let end = start + 1;
      while (
        end < rawResults.length &&
        (rawResults[start].hybridScore - rawResults[end].hybridScore) /
          Math.max(1e-6, rawResults[start].hybridScore) <=
          0.025
      ) {
        end += 1;
      }
      for (let i = end - 1; i > start; i -= 1) {
        const swapIndex = start + Math.floor(Math.random() * (i - start + 1));
        [rawResults[i], rawResults[swapIndex]] = [rawResults[swapIndex], rawResults[i]];
      }
      start = end;
    }
  }

  const selected: RankedProductResult[] = [];
  const remaining = [...rawResults];
  const categoryCount = new Map<string, number>();
  const flavorCount = new Map<string, number>();
  const subGroupCount = new Map<string, number>();
  let prevSubGroup = '';
  let prevStreak = 0;

  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestAdjusted = -Infinity;

    for (let i = 0; i < remaining.length; i++) {
      const cand = remaining[i];
      const isPurchasedFamiliar = Boolean(excludeDiversity?.has(cand.product.id));
      let adjusted = cand.hybridScore;

      if (!isPurchasedFamiliar) {
        const attr = getProductAttributes(cand.product);
        const subGroup = cand.product.subCategory || attr.flavorProfile;
        const catCnt = categoryCount.get(cand.product.category) || 0;
        const flavCnt = flavorCount.get(attr.flavorProfile) || 0;
        const subCnt = subGroupCount.get(subGroup) || 0;

        // Exponential Diversity Penalty + Interleaving chống lặp liên tiếp quá nhiều món cùng nhóm
        const catMultiplier =
          catCnt === 0 ? 1.0 : catCnt === 1 ? 0.92 : 0.78 * Math.pow(0.86, catCnt - 2);
        const flavMultiplier =
          flavCnt === 0 ? 1.0 : flavCnt === 1 ? 0.85 : 0.6 * Math.pow(0.74, flavCnt - 2);
        const subMultiplier =
          subCnt === 0 ? 1.0 : subCnt === 1 ? 0.84 : 0.56 * Math.pow(0.7, subCnt - 2);
        const consecutivePenalty =
          subGroup === prevSubGroup ? (prevStreak >= 2 ? 0.14 : 0.42) : 1.0;

        adjusted =
          cand.hybridScore * catMultiplier * flavMultiplier * subMultiplier * consecutivePenalty;
      }

      if (randomizeTies) {
        adjusted *= 1 + (Math.random() - 0.5) * 0.03;
      }

      if (
        adjusted > bestAdjusted ||
        (!randomizeTies &&
          adjusted === bestAdjusted &&
          cand.product.id.localeCompare(remaining[bestIdx].product.id) < 0)
      ) {
        bestAdjusted = adjusted;
        bestIdx = i;
      }
    }

    const [chosen] = remaining.splice(bestIdx, 1);
    const chosenAttr = getProductAttributes(chosen.product);
    const chosenSubGroup = chosen.product.subCategory || chosenAttr.flavorProfile;
    if (chosenSubGroup === prevSubGroup) {
      prevStreak += 1;
    } else {
      prevSubGroup = chosenSubGroup;
      prevStreak = 1;
    }

    if (!excludeDiversity?.has(chosen.product.id)) {
      categoryCount.set(chosen.product.category, (categoryCount.get(chosen.product.category) || 0) + 1);
      flavorCount.set(chosenAttr.flavorProfile, (flavorCount.get(chosenAttr.flavorProfile) || 0) + 1);
      subGroupCount.set(chosenSubGroup, (subGroupCount.get(chosenSubGroup) || 0) + 1);
    }
    selected.push(chosen);
  }

  return selected;
}

export type ColdStartTimeSlot = 'morning' | 'noon' | 'afternoon' | 'evening';

export function detectColdStartTimeSlot(referenceDate = new Date()): ColdStartTimeSlot {
  const h = referenceDate.getHours();
  if (h >= 6 && h < 11) return 'morning';
  if (h >= 11 && h < 14) return 'noon';
  if (h >= 14 && h < 18) return 'afternoon';
  return 'evening';
}

const TIME_SLOT_VI_LABEL: Record<ColdStartTimeSlot, string> = {
  morning: 'Buổi sáng tỉnh táo',
  noon: 'Buổi trưa thanh nhiệt',
  afternoon: 'Buổi chiều thư giãn',
  evening: 'Buổi tối dịu nhẹ',
};

/**
 * Cold Start Fallback khi thành viên mới bấm "Bỏ qua":
 * Kết hợp Best-seller + Món mới lên kệ + Món phổ biến theo Khung giờ trong ngày
 */
export function getColdStartFallbackRecommendations(
  products: Product[],
  allOrders: Order[],
  interactions: InteractionEvent[] = [],
  referenceDate = new Date(),
  limit = 8
): RankedProductResult[] {
  const active = products.filter(
    (p) => !p.isOutOfStock && (p.category === 'drinks' || p.category === 'pastries')
  );
  const slot = detectColdStartTimeSlot(referenceDate);
  const bestsellerMap = computeBestsellerScoreMap(active, allOrders, interactions, referenceDate);

  const scored = active.map((product) => {
    const attr = getProductAttributes(product);
    const bestScore = bestsellerMap.get(product.id) || 0;
    const isTimeMatch = Boolean(product.contextProfiles?.times.includes(slot));

    let timeBoost = isTimeMatch ? 0.28 : 0;
    if (slot === 'morning' && (attr.flavorProfile === 'Cà phê' || attr.flavorProfile === 'Trà nguyên bản')) {
      timeBoost += 0.16;
    } else if ((slot === 'noon' || slot === 'afternoon') && attr.flavorProfile === 'Trái cây') {
      timeBoost += 0.16;
    } else if (slot === 'evening') {
      if (!attr.hasCaffeine || product.category === 'pastries') {
        timeBoost += 0.22;
      } else if (product.caffeineLevel === 'high') {
        timeBoost -= 0.25;
      }
    }

    const newBonus = product.isNewArrival ? 0.22 : 0;
    const bestBonus = product.isBestSeller ? 0.24 : 0;
    const hybridScore = Math.max(0.2, bestScore * 0.5 + timeBoost + newBonus + bestBonus);
    const matchPercent = Math.min(96, Math.max(68, Math.round(hybridScore * 88)));

    let dynamicTag: DynamicCardTag = null;
    if (product.isNewArrival) dynamicTag = 'Món mới nên thử';
    else if (product.isBestSeller || isTimeMatch) dynamicTag = 'Hợp gu bạn';

    const reasonParts: string[] = [];
    if (isTimeMatch) reasonParts.push(`Phù hợp ${TIME_SLOT_VI_LABEL[slot].toLowerCase()}`);
    if (product.isBestSeller) reasonParts.push('Best-seller DAU');
    if (product.isNewArrival) reasonParts.push('Món mới lên kệ');
    if (reasonParts.length === 0) reasonParts.push(`Hương vị ${attr.flavorProfile} được yêu thích`);
    if (!attr.hasCaffeine) reasonParts.push('Êm nhẹ không caffeine');

    return {
      product,
      cosineScore: Math.min(0.95, 0.65 + timeBoost),
      collabScore: bestScore,
      bestsellerScore: bestScore,
      hybridScore,
      matchPercent,
      purchaseCountByUser: 0,
      dynamicTag,
      reasonLine: reasonParts.slice(0, 2).join(' · '),
    };
  });

  scored.sort(
    (a, b) =>
      b.hybridScore - a.hybridScore || a.product.id.localeCompare(b.product.id)
  );

  // Áp dụng Exponential Diversity Penalty để không trùng lặp 1 dòng vị giác
  const picked: RankedProductResult[] = [];
  const pool = [...scored];
  const flavCounts = new Map<string, number>();

  while (pool.length > 0 && picked.length < limit) {
    let bestIdx = 0;
    let bestVal = -Infinity;
    for (let i = 0; i < pool.length; i++) {
      const f = getProductAttributes(pool[i].product).flavorProfile;
      const cnt = flavCounts.get(f) || 0;
      const mult = cnt === 0 ? 1 : cnt === 1 ? 0.9 : 0.7 * Math.pow(0.85, cnt - 2);
      const val = pool[i].hybridScore * mult;
      if (
        val > bestVal ||
        (val === bestVal && pool[i].product.id.localeCompare(pool[bestIdx].product.id) < 0)
      ) {
        bestVal = val;
        bestIdx = i;
      }
    }
    const [chosen] = pool.splice(bestIdx, 1);
    const cf = getProductAttributes(chosen.product).flavorProfile;
    flavCounts.set(cf, (flavCounts.get(cf) || 0) + 1);
    picked.push(chosen);
  }

  return picked;
}

/**
 * Gộp hành vi phiên Guest sang User thực & khử trùng lặp (Deduplication)
 * trong cửa sổ 1 phút (<= 60.000ms) cho cùng (user_id, product_id, action), giữ lại timestamp mới nhất.
 */
export function mergeAndDeduplicateInteractions(
  events: InteractionEvent[],
  sessionId: string,
  userId: string,
  windowMs = 60_000
): { merged: InteractionEvent[]; mergedCount: number; deduplicatedCount: number } {
  let mergedCount = 0;
  const remapped = events.map((ev) => {
    if (ev.user_id === sessionId) {
      mergedCount += 1;
      return { ...ev, user_id: userId };
    }
    return ev;
  });

  // Sắp xếp mới nhất trước để luôn giữ lại bản ghi có timestamp muộn hơn
  const sorted = [...remapped].sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  const kept: InteractionEvent[] = [];
  const lastSeenByKey = new Map<string, number>();
  let deduplicatedCount = 0;

  for (const ev of sorted) {
    const key = `${ev.user_id}::${ev.product_id}::${ev.action}`;
    const ts = Date.parse(ev.timestamp);
    const prevTs = lastSeenByKey.get(key);

    if (!Number.isNaN(ts) && prevTs !== undefined && Math.abs(prevTs - ts) <= windowMs) {
      deduplicatedCount += 1;
      continue;
    }

    if (!Number.isNaN(ts)) {
      lastSeenByKey.set(key, ts);
    }
    kept.push(ev);
  }

  return { merged: kept, mergedCount, deduplicatedCount };
}

export interface GuestDiverseItem {
  product: Product;
  groupTag: string;
  tagline: string;
  reasonLine: string;
}

/**
 * Tạo danh sách "Khám phá đa dạng hương vị" động cho Khách vãng lai trên Backend:
 * Kết hợp dữ liệu phiên ẩn danh (`guestSessionId`) nếu có + đa dạng hóa theo 4 nhóm hương vị riêng biệt.
 */
export function getGuestHomeRecommendations(
  products: Product[],
  sessionInteractions: InteractionEvent[],
  allOrders: Order[],
  settings: AlgorithmSettings = DEFAULT_ALGORITHM_SETTINGS
): GuestDiverseItem[] {
  const active = products.filter((p) => !p.isOutOfStock);
  const bestsellerMap = computeBestsellerScoreMap(active, allOrders, sessionInteractions);

  // Tính nhóm hương vị khách mới tương tác trong phiên (nếu có)
  const sessionFlavorBoost = new Map<FlavorProfile, number>();
  const clickedIds = new Set<string>();
  for (const ev of sessionInteractions) {
    const p = active.find((item) => item.id === ev.product_id);
    if (!p) continue;
    clickedIds.add(p.id);
    const attr = getProductAttributes(p);
    sessionFlavorBoost.set(
      attr.flavorProfile,
      (sessionFlavorBoost.get(attr.flavorProfile) || 0) + (ACTION_WEIGHTS[ev.action] || 0.5)
    );
  }

  const targetGroups: { flavor: FlavorProfile; groupTag: string }[] = [
    { flavor: 'Trái cây', groupTag: 'Trà trái cây' },
    { flavor: 'Trà nguyên bản', groupTag: 'Trà nguyên bản' },
    { flavor: 'Cà phê', groupTag: 'Cà phê' },
    { flavor: 'Cacao & Matcha', groupTag: 'Cacao · Matcha' },
    { flavor: 'Sữa hạt', groupTag: 'Trà sữa · Sữa hạt' },
    { flavor: 'Thảo mộc', groupTag: 'Trà thảo mộc' },
    { flavor: 'Bánh ngọt', groupTag: 'Bánh ngọt' },
    { flavor: 'Trà cụ', groupTag: 'Trà cụ & quà tặng' },
  ];

  const pickedIds = new Set<string>();
  const diverse: GuestDiverseItem[] = [];

  for (const grp of targetGroups) {
    const getCandidateBoost = (product: Product): number => {
      const attr = getProductAttributes(product);
      return (
        (sessionFlavorBoost.get(attr.flavorProfile) || 0) * 0.2 +
        (bestsellerMap.get(product.id) || 0) * (settings.bestsellerWeight / 100 + 0.3) +
        (product.isNewArrival ? 0.12 : 0) -
        (clickedIds.has(product.id) ? 0.08 : 0)
      );
    };
    const candidates = active
      .filter((p) => {
        if (pickedIds.has(p.id)) return false;
        const attr = getProductAttributes(p);
        if (grp.flavor === 'Sữa hạt') {
          return attr.flavorProfile === 'Sữa hạt' || attr.flavorProfile === 'Cacao & Matcha';
        }
        return attr.flavorProfile === grp.flavor;
      })
      .sort((a, b) => getCandidateBoost(b) - getCandidateBoost(a));

    for (let start = 0; start < candidates.length; ) {
      let end = start + 1;
      while (
        end < candidates.length &&
        getCandidateBoost(candidates[start]) - getCandidateBoost(candidates[end]) <=
          Math.max(0.005, Math.abs(getCandidateBoost(candidates[start])) * 0.025)
      ) {
        end += 1;
      }
      for (let i = end - 1; i > start; i -= 1) {
        const swapIndex = start + Math.floor(Math.random() * (i - start + 1));
        [candidates[i], candidates[swapIndex]] = [candidates[swapIndex], candidates[i]];
      }
      start = end;
    }

    const chosen = candidates[0];
    if (chosen) {
      pickedIds.add(chosen.id);
      const attr = getProductAttributes(chosen);
      const hasSessionInterest = (sessionFlavorBoost.get(attr.flavorProfile) || 0) > 0;
      const reasonLine = hasSessionInterest
        ? `Gợi ý theo phiên khám phá · ${grp.groupTag} · Vị đậm ${attr.strength}/5`
        : `${chosen.isBestSeller ? 'Best-seller' : 'Đặc trưng'} ${grp.groupTag}${
            !attr.hasCaffeine ? ' · Không caffeine' : ''
          }`;
      diverse.push({
        product: chosen,
        groupTag: grp.groupTag,
        tagline: chosen.shortDesc,
        reasonLine,
      });
    }
  }

  return diverse;
}

/**
 * Tìm các món tương tự cho GET /api/recommend/similar/:productId
 * - Trà trái cây -> ưu tiên gợi ý Trà trái cây cùng gu (Content-based)
 * - Bánh ngọt -> gợi ý kết hợp Đồ uống hợp vị (Cross-sell Pairing + Collaborative)
 */
export function getSimilarProductsByAlgorithm(
  targetProduct: Product,
  allProducts: Product[],
  allOrders: Order[],
  settings: AlgorithmSettings = DEFAULT_ALGORITHM_SETTINGS,
  limit = 4,
  interactions: InteractionEvent[] = []
): RankedProductResult[] {
  const targetAttr = getProductAttributes(targetProduct);
  const targetVec = productToVector(targetProduct);
  const collabMap = computeCollaborativeScoreMap(
    [targetProduct.id],
    allOrders,
    interactions
  );
  const bestsellerMap = computeBestsellerScoreMap(allProducts, allOrders, interactions);

  const totalWeight = Math.max(
    1,
    settings.contentWeight + settings.collabWeight + settings.bestsellerWeight
  );
  const wContent = settings.contentWeight / totalWeight;
  const wCollab = settings.collabWeight / totalWeight;
  const wBest = settings.bestsellerWeight / totalWeight;

  const isTargetFruitTea =
    targetAttr.flavorProfile === 'Trái cây' && targetProduct.category === 'drinks';
  const isTargetPastry = targetProduct.category === 'pastries';

  const list: RankedProductResult[] = [];
  for (const candidate of allProducts) {
    if (candidate.id === targetProduct.id || candidate.isOutOfStock) continue;
    const attr = getProductAttributes(candidate);
    let cosineScore = computeCosineSimilarity(targetVec, productToVector(candidate));
    let collabScore = collabMap.get(candidate.id) || 0;
    const bestsellerScore = bestsellerMap.get(candidate.id) || 0;

    // Quy tắc theo nhóm hương vị & Pairing:
    // 1) Trà trái cây ưu tiên gợi ý các dòng Trà trái cây khác
    const isFruitTeaMatch =
      isTargetFruitTea && attr.flavorProfile === 'Trái cây' && candidate.category === 'drinks';
    if (isFruitTeaMatch) {
      cosineScore = Math.min(0.99, cosineScore * 1.15 + 0.08);
    }

    // 2) Bánh ngọt cross-sell thông minh với Đồ uống phù hợp (trà thanh / cà phê)
    let isPastryDrinkPair = false;
    let isDirectPair = false;
    if (isTargetPastry && candidate.category === 'drinks') {
      isDirectPair = Boolean(
        targetProduct.pairings?.includes(candidate.id) ||
          candidate.pairings?.includes(targetProduct.id)
      );
      collabScore = Math.min(1, collabScore + (isDirectPair ? 0.55 : 0.35));
      isPastryDrinkPair = true;
    }

    let hybridScore =
      wContent * cosineScore + wCollab * collabScore + wBest * bestsellerScore;
    if (isFruitTeaMatch) {
      hybridScore += 0.35;
    } else if (isPastryDrinkPair) {
      hybridScore += isDirectPair ? 0.35 : 0.2;
    }
    const matchPercent = Math.min(99, Math.max(48, Math.round(cosineScore * 100)));

    let reasonLine = `Hương vị ${attr.flavorProfile} tương đồng (${matchPercent}%)`;
    if (isPastryDrinkPair) {
      reasonLine = `Dùng kèm hợp vị với ${targetProduct.name} · ${attr.flavorProfile}`;
    } else if (isTargetFruitTea && attr.flavorProfile === 'Trái cây') {
      reasonLine = `Cùng dòng Trà trái cây thanh mát · Độ hợp ${matchPercent}%`;
    } else if (collabScore > 0.35) {
      reasonLine = `Khách chọn ${targetProduct.name} thường gọi kèm · ${attr.flavorProfile}`;
    }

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
        : matchPercent >= 74 || isPastryDrinkPair
        ? 'Hợp gu bạn'
        : null,
      reasonLine,
    });
  }

  list.sort(
    (a, b) =>
      b.hybridScore - a.hybridScore || a.product.id.localeCompare(b.product.id)
  );
  return list.slice(0, limit);
}

const SOURCE_LABELS: Record<InteractionSource, string> = {
  home_recommend: 'Trang chủ (Gợi ý theo Gu)',
  menu: 'Thực đơn (Xếp hạng thông minh)',
  side_cart: 'Side-cart (Cross-sell)',
  detail: 'Trang chi tiết (Món tương tự)',
  for_you: 'Dành riêng cho bạn',
  search: 'Tìm kiếm',
  swipe: 'Vuốt thẻ khám phá gu',
};

/**
 * Khởi tạo dữ liệu nhật ký hành vi (interactions table) chuẩn DB:
 * Sử dụng user_id thực (`cus-01`, `cus-02`, ...), KHÔNG dùng số điện thoại!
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

  const highPerformers = [
    { pid: 'tra-dao-cam-sa', views: 26, clicks: 17, adds: 12, buys: 9, viewSrc: 'home_recommend' as const, clickSrc: 'home_recommend' as const },
    { pid: 'matcha-latte-yen-mach', views: 22, clicks: 14, adds: 10, buys: 7, viewSrc: 'for_you' as const, clickSrc: 'for_you' as const },
    { pid: 'ca-phe-pho-mai', views: 20, clicks: 12, adds: 9, buys: 6, viewSrc: 'menu' as const, clickSrc: 'menu' as const },
    { pid: 'banh-quy-bo-vani', views: 24, clicks: 15, adds: 11, buys: 8, viewSrc: 'side_cart' as const, clickSrc: 'side_cart' as const },
    { pid: 'tra-vai-hoa-hong', views: 18, clicks: 10, adds: 7, buys: 5, viewSrc: 'detail' as const, clickSrc: 'detail' as const },
  ];

  const lowConversionSuggested = [
    { pid: 'o-long-tram-huong', views: 19, clicks: 4, adds: 1, buys: 0, src: 'home_recommend' as const },
    { pid: 'voucher-e-gift-200k', views: 16, clicks: 3, adds: 1, buys: 0, src: 'side_cart' as const },
    { pid: 'choi-danh-matcha-chasen', views: 14, clicks: 3, adds: 0, buys: 0, src: 'detail' as const },
    { pid: 'hop-bach-tra-mau-don', views: 13, clicks: 2, adds: 1, buys: 0, src: 'menu' as const },
    { pid: 'ong-hut-inox-eco', views: 12, clicks: 2, adds: 0, buys: 0, src: 'for_you' as const },
  ];

  const userIds = ['cus-01', 'cus-02', 'cus-03', 'cus-04', 'cus-05', 'cus-06', 'cus-07'];

  for (const row of highPerformers) {
    if (!products.some((p) => p.id === row.pid)) continue;
    for (let i = 0; i < row.views; i++) {
      // Trải đều cả 7 ngày gần nhất lẫn 10-22 ngày trước để bộ lọc 7d/30d phản ánh khác biệt thực tế
      const hoursAgo = i < Math.ceil(row.views * 0.72) ? 2 + i * 5 : 220 + (i % 6) * 48;
      pushEvent(userIds[i % userIds.length], row.pid, 'view', row.viewSrc, true, hoursAgo);
    }
    for (let i = 0; i < row.clicks; i++) {
      const hoursAgo = i < Math.ceil(row.clicks * 0.72) ? 1.5 + i * 5 : 218 + (i % 6) * 48;
      pushEvent(userIds[i % userIds.length], row.pid, 'click', row.clickSrc, true, hoursAgo);
    }
    for (let i = 0; i < row.adds; i++) {
      const hoursAgo = i < Math.ceil(row.adds * 0.75) ? 1 + i * 5 : 216 + (i % 6) * 48;
      pushEvent(userIds[i % userIds.length], row.pid, 'add_to_cart', 'side_cart', true, hoursAgo);
    }
    for (let i = 0; i < row.buys; i++) {
      const hoursAgo = i < Math.ceil(row.buys * 0.75) ? 0.5 + i * 5 : 214 + (i % 6) * 48;
      pushEvent(userIds[i % userIds.length], row.pid, 'purchase', row.clickSrc, true, hoursAgo);
    }
  }

  for (const row of lowConversionSuggested) {
    if (!products.some((p) => p.id === row.pid)) continue;
    for (let i = 0; i < row.views; i++) {
      const hoursAgo = i < Math.ceil(row.views * 0.65) ? 4 + i * 6 : 240 + (i % 5) * 48;
      pushEvent(userIds[i % userIds.length], row.pid, 'view', row.src, true, hoursAgo);
    }
    for (let i = 0; i < row.clicks; i++) {
      const hoursAgo = i < Math.ceil(row.clicks * 0.65) ? 3 + i * 6 : 238 + (i % 5) * 48;
      pushEvent(userIds[i % userIds.length], row.pid, 'click', row.src, true, hoursAgo);
    }
    for (let i = 0; i < row.adds; i++) {
      pushEvent(userIds[i % userIds.length], row.pid, 'add_to_cart', row.src, true, 2 + i * 6);
    }
  }

  orders.slice(0, 8).forEach((ord, idx) => {
    ord.items.forEach((it) => {
      pushEvent(
        ord.userId || `cus-0${(idx % 7) + 1}`,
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
  top5HighestConversion: ProductRecommendationStat[];
  top5RecommendedLowPurchase: ProductRecommendationStat[];
  moduleStats: ModuleRecommendationStat[];
}

export type AnalyticsWindowPeriod = '7d' | '30d' | 'all';
export type UserSegmentAnalyticsFilter = 'all' | 'guest' | 'new_user' | 'returning_user';

export function classifyActorAnalyticsBucket(
  actorId: string,
  validOrdersByUser: Map<string, number>
): Exclude<UserSegmentAnalyticsFilter, 'all'> {
  if (!actorId || actorId.startsWith('dau_sess_') || actorId === 'guest') {
    return 'guest';
  }
  const orderCount = validOrdersByUser.get(actorId) || 0;
  return orderCount >= 2 ? 'returning_user' : 'new_user';
}

export function computeRecommendationAnalytics(
  interactions: InteractionEvent[],
  products: Product[],
  options?: {
    period?: AnalyticsWindowPeriod;
    module?: InteractionSource | 'all';
    segment?: UserSegmentAnalyticsFilter;
    orders?: Order[];
    customers?: ManagedCustomerRecord[];
  }
): RecommendationAnalyticsSummary {
  const period = options?.period ?? 'all';
  const moduleFilter = options?.module ?? 'all';
  const segmentFilter = options?.segment ?? 'all';
  const orders = options?.orders ?? [];
  const customers = options?.customers ?? [];

  const phoneToUserId = new Map<string, string>();
  for (const c of customers) {
    const norm = c.phone.replace(/\D/g, '');
    if (norm) phoneToUserId.set(norm, c.id);
  }

  const validOrdersByUser = new Map<string, number>();
  for (const ord of orders) {
    if (ord.status === 'cancelled') continue;
    const uid =
      ord.userId ||
      (ord.recipientPhone ? phoneToUserId.get(ord.recipientPhone.replace(/\D/g, '')) : undefined);
    if (!uid) continue;
    validOrdersByUser.set(uid, (validOrdersByUser.get(uid) || 0) + 1);
  }

  const nowMs = Date.now();
  const cutoffMs =
    period === '7d'
      ? nowMs - 7 * 24 * 3600 * 1000
      : period === '30d'
      ? nowMs - 30 * 24 * 3600 * 1000
      : 0;

  const periodInteractionsRaw = cutoffMs
    ? interactions.filter((ev) => {
        const ts = Date.parse(ev.timestamp);
        return Number.isNaN(ts) || ts >= cutoffMs;
      })
    : interactions;

  const periodInteractions =
    segmentFilter === 'all'
      ? periodInteractionsRaw
      : periodInteractionsRaw.filter(
          (ev) => classifyActorAnalyticsBucket(ev.user_id, validOrdersByUser) === segmentFilter
        );

  const scopedInteractions =
    moduleFilter === 'all'
      ? periodInteractions
      : periodInteractions.filter((ev) => ev.source === moduleFilter);

  const prodMap = new Map<string, Product>();
  for (const p of products) prodMap.set(p.id, p);

  const byProduct = new Map<
    string,
    { views: number; clicks: number; adds: number; purchases: number }
  >();

  const trackedModules: InteractionSource[] = [
    'home_recommend',
    'menu',
    'side_cart',
    'detail',
    'for_you',
  ];
  const byModule = new Map<
    InteractionSource,
    { views: number; clicks: number; adds: number; purchases: number }
  >();
  trackedModules.forEach((m) => byModule.set(m, { views: 0, clicks: 0, adds: 0, purchases: 0 }));

  // Tính moduleStats trên toàn period để Admin so sánh các module
  for (const ev of periodInteractions) {
    if (!ev.is_recommended) continue;
    const modEntry = byModule.get(ev.source);
    if (!modEntry) continue;
    if (ev.action === 'view') modEntry.views += 1;
    else if (ev.action === 'click') modEntry.clicks += 1;
    else if (ev.action === 'add_to_cart') modEntry.adds += 1;
    else if (ev.action === 'purchase') modEntry.purchases += 1;
  }

  let recViews = 0;
  let recClicks = 0;
  let recAdds = 0;
  let recPurchases = 0;
  let recommendedRevenue = 0;

  for (const ev of scopedInteractions) {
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

  const moduleStats: ModuleRecommendationStat[] = trackedModules.map((source) => {
    const c = byModule.get(source)!;
    const ctrPct =
      c.views > 0 ? Math.min(100, Math.round((c.clicks / c.views) * 1000) / 10) : 0;
    const conversionPct =
      c.clicks > 0 ? Math.min(100, Math.round((c.purchases / c.clicks) * 1000) / 10) : 0;
    return {
      source,
      label: SOURCE_LABELS[source],
      views: c.views,
      clicks: c.clicks,
      adds: c.adds,
      purchases: c.purchases,
      ctrPct,
      conversionPct,
    };
  });

  const top5MostRecommended = [...stats]
    .sort((a, b) => b.recommendedViews - a.recommendedViews || b.recommendedClicks - a.recommendedClicks)
    .slice(0, 5);

  const highConvPool = stats.filter((s) => s.recommendedClicks >= 2);
  const top5HighestConversion = [...(highConvPool.length > 0 ? highConvPool : stats)]
    .sort(
      (a, b) =>
        b.conversionPct - a.conversionPct ||
        b.recommendedPurchases - a.recommendedPurchases ||
        b.recommendedClicks - a.recommendedClicks
    )
    .slice(0, 5);

  const top5RecommendedLowPurchase = [...stats]
    .filter((s) => s.recommendedViews >= 4)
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
    totalInteractions: scopedInteractions.length,
    recommendedViews: recViews,
    recommendedClicks: recClicks,
    recommendedAdds: recAdds,
    recommendedPurchases: recPurchases,
    ctrPct,
    conversionPct,
    recommendedRevenue,
    top5MostRecommended,
    top5HighestConversion,
    top5RecommendedLowPurchase,
    moduleStats,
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

/**
 * Tạo danh sách lý do Explainable AI (XAI) minh bạch hóa thuật toán cho trang "Dành riêng cho bạn".
 * Tính theo trọng số đóng góp thực tế của Content-based, Collaborative, Bestseller và lịch sử mua hàng.
 */
export function buildXaiReasonsForResult(
  result: RankedProductResult,
  user: UserProfile,
  settings: AlgorithmSettings = DEFAULT_ALGORITHM_SETTINGS
): XaiReason[] {
  const { product, cosineScore, collabScore, bestsellerScore, purchaseCountByUser } = result;
  const attr = getProductAttributes(product);
  const prodStrength = product.caffeineScore ?? attr.strength;
  const prodSweet = product.sweetnessLevel ?? attr.sweetness;
  const prodSour = getProductSourness(product, attr);
  const prodMilk = getProductMilkType(product, attr);
  const prefs = user.tastePreferences;

  const totalW = Math.max(
    1,
    settings.contentWeight + settings.collabWeight + settings.bestsellerWeight
  );
  const contentContrib = (settings.contentWeight / totalW) * cosineScore;
  const collabContrib = (settings.collabWeight / totalW) * collabScore;
  const bestContrib = (settings.bestsellerWeight / totalW) * bestsellerScore;

  const candidates: Array<XaiReason & { weight: number }> = [];

  // 1. History reason (nếu khách đã từng đặt món này)
  if (user.isSignedIn && purchaseCountByUser > 0) {
    candidates.push({
      type: 'history',
      text: `Bạn đã đặt món này ${purchaseCountByUser} lần`,
      weight: 1.25 + Math.min(0.4, purchaseCountByUser * 0.08),
    });
  }

  // 2. Content-based reason (so khớp thanh trượt khẩu vị hoặc hồ sơ hương vị)
  let contentText = `Hương ${attr.flavorProfile} hợp gu của bạn (${result.matchPercent}%)`;
  if (prefs) {
    const sweetDiff = Math.abs(prodSweet - prefs.sweetness);
    const strengthDiff = Math.abs(prodStrength - prefs.caffeineStrength);
    const sourDiff = Math.abs(prodSour - prefs.sourness);

    if (sweetDiff <= 1 && prefs.sweetness <= 2) {
      contentText = `Vị ngọt thanh tương đương gu của bạn (${prodSweet}/5)`;
    } else if (sweetDiff <= 1) {
      contentText = `Vị ngọt tương đương gu của bạn (${prodSweet}/5)`;
    } else if (prefs.milkType === 'none' && prodMilk === 'none') {
      contentText = 'Không chứa sữa bò, khớp lựa chọn không sữa của bạn';
    } else if (prefs.milkType === 'plant' && prodMilk === 'plant') {
      contentText = 'Dùng sữa hạt dịu nhẹ đúng khẩu vị bạn đã chọn';
    } else if (strengthDiff <= 1 && prefs.caffeineStrength >= 4) {
      contentText = `Độ đậm trà/caffeine (${prodStrength}/5) khớp gu tỉnh táo của bạn`;
    } else if (strengthDiff <= 1 && prefs.caffeineStrength <= 2) {
      contentText = `Vị êm dịu ít caffeine (${prodStrength}/5) hợp gu thư giãn của bạn`;
    } else if (sourDiff <= 1 && prefs.sourness >= 3) {
      contentText = `Độ chua thanh tự nhiên (${prodSour}/5) đúng gu giải nhiệt của bạn`;
    }
  }
  candidates.push({
    type: 'content',
    text: contentText,
    weight: contentContrib + (cosineScore >= 0.72 ? 0.15 : 0),
  });

  // 3. Collaborative Filtering reason
  if (collabScore >= 0.14) {
    candidates.push({
      type: 'collab',
      text: 'Người có gu giống bạn cũng thích món này',
      weight: collabContrib + 0.12,
    });
  }

  // 4. Bestseller / Trending reason
  if (product.isBestSeller || bestsellerScore >= 0.48) {
    candidates.push({
      type: 'bestseller',
      text: product.isBestSeller
        ? 'Đang là best-seller tuần này'
        : 'Đang được nhiều khách hàng đặt lại tuần này',
      weight: bestContrib + (product.isBestSeller ? 0.14 : 0.04),
    });
  }

  candidates.sort((a, b) => b.weight - a.weight);

  // Luôn trả tối thiểu 2 lý do rõ ràng và không trùng type
  const seenTypes = new Set<string>();
  const picked: XaiReason[] = [];
  for (const item of candidates) {
    if (seenTypes.has(item.type)) continue;
    seenTypes.add(item.type);
    picked.push({ type: item.type, text: item.text });
    if (picked.length >= 3) break;
  }

  if (picked.length < 2 && !seenTypes.has('collab')) {
    picked.push({
      type: 'collab',
      text: 'Thường xuất hiện cùng nhóm khách hàng yêu thích vị trà thủ công',
    });
  }

  return picked;
}

