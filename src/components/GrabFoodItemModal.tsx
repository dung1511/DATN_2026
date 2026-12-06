import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CrossSellRecommendationItem, Product } from '../types';
import { formatVnd, getProductIngredientsAndOrigin, PRODUCTS } from '../data/dauData';
import { getCustomizationConfigForProduct } from '../data/customizationSuggestions';
import { SafeImage } from './SafeImage';

export interface GrabFoodItemOptionsPayload {
  size?: string;
  ice?: string;
  sugar?: string;
  toppings: string[];
  addons: string[];
  note: string;
  unitPrice: number;
  quantity: number;
  pairedProducts?: Product[];
}

interface GrabFoodItemModalProps {
  product: Product | null;
  products?: Product[];
  cartProductIds?: string[];
  disableOrdering?: boolean;
  onClose: () => void;
  onAddToCart: (product: Product, options: GrabFoodItemOptionsPayload) => void;
  onShare: (product: Product) => void;
  onOpenDetailPage?: (productId: string) => void;
}

function buildLocalCrossSellFallback(
  target: Product,
  catalog: Product[],
  excludedSet: Set<string>,
  preferredIds: string[]
): CrossSellRecommendationItem[] {
  const allowedCategories =
    target.category === 'drinks'
      ? ['pastries', 'accessories']
      : target.category === 'pastries'
      ? ['drinks']
      : target.category === 'tea-gifts'
      ? ['accessories', 'pastries']
      : ['tea-gifts', 'pastries'];

  const eligible = catalog.filter(
    (p) =>
      !p.isOutOfStock &&
      p.id !== target.id &&
      !excludedSet.has(p.id) &&
      allowedCategories.includes(p.category)
  );

  const picked = new Set<string>();
  const results: CrossSellRecommendationItem[] = [];

  for (const id of preferredIds) {
    if (results.length >= 3) break;
    const match = eligible.find((p) => p.id === id);
    if (!match || picked.has(match.id)) continue;
    picked.add(match.id);
    results.push({
      product: match,
      pairCount: 0,
      isFallback: true,
      reasonType: 'flavor_match',
      reason: `Vị thanh dịu của món này kết hợp hoàn hảo với ${target.name}`,
    });
  }

  const remaining = eligible
    .filter((p) => !picked.has(p.id))
    .sort((a, b) => {
      if (target.category === 'drinks') {
        const catDiff = Number(b.category === 'pastries') - Number(a.category === 'pastries');
        if (catDiff !== 0) return catDiff;
      }
      return (
        Number(Boolean(b.isBestSeller)) - Number(Boolean(a.isBestSeller)) ||
        b.rating - a.rating
      );
    });

  for (const cand of remaining) {
    if (results.length >= 3) break;
    picked.add(cand.id);
    results.push({
      product: cand,
      pairCount: 0,
      isFallback: true,
      reasonType: 'bestseller',
      reason:
        cand.category === 'pastries'
          ? 'Món bánh bán chạy nhất tuần này'
          : cand.category === 'drinks'
          ? 'Thức uống bán chạy nhất tuần này'
          : 'Sản phẩm bán chạy nhất tuần này',
    });
  }

  // Fallback tuyệt đối nếu danh mục bổ trợ bị loại trừ hết
  if (results.length === 0) {
    const anyAvailable = catalog
      .filter((p) => !p.isOutOfStock && p.id !== target.id && !excludedSet.has(p.id))
      .sort(
        (a, b) =>
          Number(Boolean(b.isBestSeller)) - Number(Boolean(a.isBestSeller)) ||
          b.rating - a.rating
      )
      .slice(0, 3);
    for (const cand of anyAvailable) {
      results.push({
        product: cand,
        pairCount: 0,
        isFallback: true,
        reasonType: 'bestseller',
        reason:
          cand.category === 'pastries'
            ? 'Món bánh bán chạy nhất tuần này'
            : 'Sản phẩm bán chạy được yêu thích nhất tuần này',
      });
    }
  }

  return results;
}

export const GrabFoodItemModal: React.FC<GrabFoodItemModalProps> = ({
  product,
  products,
  cartProductIds = [],
  disableOrdering = false,
  onClose,
  onAddToCart,
  onShare,
  onOpenDetailPage,
}) => {
  const catalog = products && products.length > 0 ? products : PRODUCTS;
  const config = useMemo(
    () => (product ? getCustomizationConfigForProduct(product) : null),
    [product]
  );

  const [useMilkSwap, setUseMilkSwap] = useState(false);
  const [selectedSizeCode, setSelectedSizeCode] = useState<'M' | 'L' | 'Std'>('M');
  const [sweetness, setSweetness] = useState<string>('');
  const [temperatureOrIce, setTemperatureOrIce] = useState<string>('');
  const [freeCompanionChecked, setFreeCompanionChecked] = useState(false);
  const [selectedToppingIds, setSelectedToppingIds] = useState<string[]>([]);
  const [selectedAddonIds, setSelectedAddonIds] = useState<string[]>([]);
  const [selectedPairedIds, setSelectedPairedIds] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [apiCrossSellItems, setApiCrossSellItems] = useState<CrossSellRecommendationItem[] | null>(
    null
  );

  const excludedIdsKey = useMemo(
    () => Array.from(new Set(cartProductIds.filter(Boolean))).sort().join(','),
    [cartProductIds]
  );

  // Reset state mỗi khi mở một sản phẩm mới dựa trên cấu hình riêng của nhóm sản phẩm đó
  useEffect(() => {
    if (!product || !config) return;
    setUseMilkSwap(false);
    setSelectedSizeCode(config.sizeOptions[0]?.code ?? 'Std');
    setSweetness(config.sweetnessSection?.defaultLabel ?? '');

    const isHotProduct = product.name.toLowerCase().includes('nóng');
    const defaultTemp =
      isHotProduct && config.temperatureSection?.hotDefaultLabel
        ? config.temperatureSection.hotDefaultLabel
        : config.temperatureSection?.defaultLabel ?? '';
    setTemperatureOrIce(defaultTemp);

    setFreeCompanionChecked(false);
    setSelectedToppingIds([]);
    setSelectedAddonIds([]);
    setSelectedPairedIds([]);
    setNote('');
    setQuantity(1);
  }, [product?.id, config]);

  useEffect(() => {
    if (!product) {
      setApiCrossSellItems(null);
      return;
    }

    const controller = new AbortController();
    let mounted = true;
    const params = new URLSearchParams({ limit: '3' });
    if (excludedIdsKey) {
      params.set('excludeIds', excludedIdsKey);
    }

    fetch(
      `/api/recommend/cross-sell/${encodeURIComponent(product.id)}?${params.toString()}`,
      { signal: controller.signal }
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!mounted) return;
        const rawList = Array.isArray(data?.items)
          ? data.items
          : Array.isArray(data?.recommendations)
          ? data.recommendations
          : Array.isArray(data)
          ? data
          : [];
        const items = (rawList as CrossSellRecommendationItem[]).filter((item) =>
          Boolean(item?.product)
        );
        setApiCrossSellItems(items.length > 0 ? items : null);
      })
      .catch((err) => {
        if (!mounted || err?.name === 'AbortError') return;
        setApiCrossSellItems(null);
      });

    return () => {
      mounted = false;
      controller.abort();
    };
  }, [product?.id, excludedIdsKey]);

  useEffect(() => {
    if (!product) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [product, onClose]);

  const crossSellProducts = useMemo(() => {
    if (!config || !product) return [];
    const excludedSet = new Set(cartProductIds);
    excludedSet.add(product.id);

    if (apiCrossSellItems && apiCrossSellItems.length > 0) {
      const filtered = apiCrossSellItems
        .filter((entry) => !excludedSet.has(entry.product.id) && !entry.product.isOutOfStock)
        .slice(0, 3);
      if (filtered.length > 0) return filtered;
    }

    return buildLocalCrossSellFallback(product, catalog, excludedSet, config.pairedProductIds);
  }, [apiCrossSellItems, cartProductIds, catalog, config, product]);

  const pairedProducts = useMemo(
    () => crossSellProducts.map((entry) => entry.product),
    [crossSellProducts]
  );

  const priceBreakdown = useMemo(() => {
    if (!product || !config) {
      return { unitPrice: 0, pairedTotal: 0, grandTotal: 0 };
    }
    const base = product.basePrice;
    const sizeSurcharge =
      config.sizeOptions.find((s) => s.code === selectedSizeCode)?.surcharge ?? 0;
    const milkSurcharge =
      useMilkSwap && config.milkSwapOption ? config.milkSwapOption.price : 0;
    const toppingsCost = config.toppings
      .filter((t) => !t.unavailable && selectedToppingIds.includes(t.id))
      .reduce((sum, t) => sum + t.price, 0);
    const addonsCost = config.signatureAddons
      .filter((a) => selectedAddonIds.includes(a.id))
      .reduce((sum, a) => sum + a.price, 0);

    const unitPrice = base + sizeSurcharge + milkSurcharge + toppingsCost + addonsCost;
    const pairedTotal = pairedProducts
      .filter((p) => selectedPairedIds.includes(p.id))
      .reduce((sum, p) => sum + p.basePrice, 0);

    const grandTotal = unitPrice * quantity + pairedTotal;
    return { unitPrice, pairedTotal, grandTotal };
  }, [
    product,
    config,
    selectedSizeCode,
    useMilkSwap,
    selectedToppingIds,
    selectedAddonIds,
    pairedProducts,
    selectedPairedIds,
    quantity,
  ]);

  const toggleTopping = (id: string) => {
    setSelectedToppingIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleAddon = (id: string) => {
    setSelectedAddonIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const togglePairedProduct = (id: string) => {
    setSelectedPairedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleConfirm = () => {
    if (!product || !config) return;

    const chosenToppings = config.toppings
      .filter((t) => !t.unavailable && selectedToppingIds.includes(t.id))
      .map((t) => t.label);

    const chosenAddons: string[] = [];
    if (useMilkSwap && config.milkSwapOption) {
      chosenAddons.push(config.milkSwapOption.optionLabel);
    }
    if (freeCompanionChecked && config.freeCompanionCheckbox) {
      chosenAddons.push(`${config.freeCompanionCheckbox.label} (0đ)`);
    }
    for (const addon of config.signatureAddons) {
      if (selectedAddonIds.includes(addon.id)) {
        chosenAddons.push(addon.label);
      }
    }

    const chosenSizeOption = config.sizeOptions.find(
      (s) => s.code === selectedSizeCode
    );
    const chosenPaired = pairedProducts.filter((p) =>
      selectedPairedIds.includes(p.id)
    );

    onAddToCart(product, {
      size: chosenSizeOption
        ? `Size ${chosenSizeOption.code}`
        : config.groupKey === 'pastry'
        ? 'Phần tiêu chuẩn'
        : undefined,
      ice:
        config.temperatureSection && temperatureOrIce
          ? `${config.temperatureSection.title}: ${temperatureOrIce}`
          : undefined,
      sugar:
        config.sweetnessSection && sweetness
          ? `${config.sweetnessSection.title}: ${sweetness}`
          : undefined,
      toppings: chosenToppings,
      addons: chosenAddons,
      note: note.trim(),
      unitPrice: priceBreakdown.unitPrice,
      quantity,
      pairedProducts: chosenPaired,
    });
  };

  const meta = product ? getProductIngredientsAndOrigin(product) : null;

  return (
    <AnimatePresence>
      {product && config && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#140f0c]/55 backdrop-blur-[2px]"
            aria-hidden="true"
          />

          {/* Bottom Sheet Modal */}
          <motion.div
            initial={{ y: '100%', opacity: 0.9 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '100%', opacity: 0.9 }}
            transition={{ type: 'spring', stiffness: 360, damping: 36, mass: 0.9 }}
            role="dialog"
            aria-modal="true"
            aria-label={`Tùy chỉnh ${product.name}`}
            className="relative z-10 w-full sm:max-w-[540px] max-h-[92vh] sm:max-h-[88vh] bg-white text-on-surface rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto">
              {/* 1. Ảnh món to + Nút X đóng + Nút Share */}
              <div className="relative h-60 sm:h-72 w-full bg-surface-container-low">
                <SafeImage
                  src={product.image}
                  alt={product.name}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/45 to-transparent pointer-events-none" />

                <button
                  type="button"
                  onClick={onClose}
                  className="absolute top-4 left-4 w-10 h-10 rounded-full bg-white/95 hover:bg-white text-espresso shadow-md flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
                  aria-label="Đóng"
                >
                  <span className="material-symbols-outlined text-[22px]">close</span>
                </button>

                <button
                  type="button"
                  onClick={() => onShare(product)}
                  className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/95 hover:bg-white text-espresso shadow-md flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
                  aria-label="Chia sẻ món"
                  title="Chia sẻ món"
                >
                  <span className="material-symbols-outlined text-[20px]">share</span>
                </button>
              </div>

              {/* 2. Tên món & Giá gốc + Thành phần & Nguồn gốc */}
              <div className="px-5 pt-5 pb-4 border-b border-gray-100 space-y-3">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[#00b14f] bg-[#00b14f]/10 px-2.5 py-0.5 rounded-full">
                      Nhóm: {config.groupLabel}
                    </span>
                    <h2 className="font-display text-xl sm:text-2xl font-bold uppercase tracking-tight text-gray-900">
                      {product.name}
                    </h2>
                    <p className="text-xs text-gray-500 leading-relaxed">
                      {product.shortDesc}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-mono-num text-xl font-bold text-gray-900">
                      {formatVnd(product.basePrice)}
                    </span>
                    <span className="block text-[11px] text-gray-400">Giá gốc</span>
                  </div>
                </div>

                {/* PHẦN THÀNH PHẦN & NGUỒN GỐC */}
                {meta && (
                  <div className="rounded-2xl bg-[#FBF9F5] border border-[#7FA882]/35 px-4 py-3 text-xs space-y-1.5">
                    <p className="text-gray-700 leading-relaxed">
                      <strong className="text-[#2c4c35]">Thành phần:</strong> {meta.ingredients}
                    </p>
                    <p className="text-gray-700 leading-relaxed">
                      <strong className="text-[#2c4c35]">Nguồn gốc:</strong> {meta.origin}
                    </p>
                  </div>
                )}

                {onOpenDetailPage && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenDetailPage(product.id);
                    }}
                    className="text-xs font-semibold text-[#00b14f] hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>Xem đánh giá khách hàng ({product.reviewCount})</span>
                    <span className="material-symbols-outlined text-[14px]">arrow_forward</span>
                  </button>
                )}
              </div>

              {/* 3. Các nhóm tùy chọn ĐỘNG theo từng loại sản phẩm từ customizationSuggestions.ts */}
              <div className="divide-y divide-gray-100">
                {/* Sữa hạt (chỉ hiển thị cho Cà phê & Sữa hạt/Matcha-Cacao) */}
                {config.milkSwapOption && (
                  <section className="px-5 py-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-sm font-bold text-gray-900">
                        {config.milkSwapOption.sectionTitle}
                      </h3>
                      <span className="text-[11px] font-medium text-gray-500">
                        {config.milkSwapOption.sectionHint}
                      </span>
                    </div>
                    <label className="flex items-center justify-between py-2 cursor-pointer select-none">
                      <div className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          checked={useMilkSwap}
                          onChange={(e) => setUseMilkSwap(e.target.checked)}
                          className="w-5 h-5 rounded accent-[#00b14f] cursor-pointer"
                        />
                        <span className="text-sm text-gray-800">
                          {config.milkSwapOption.optionLabel}
                        </span>
                      </div>
                      <span className="font-mono-num text-sm font-semibold text-gray-700">
                        +{formatVnd(config.milkSwapOption.price)}
                      </span>
                    </label>
                  </section>
                )}

                {/* Size món (chỉ hiển thị cho Đồ uống) */}
                {config.sizeOptions.length > 0 && (
                  <section className="px-5 py-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-sm font-bold text-gray-900">
                        Size món
                      </h3>
                      <span className="text-[11px] font-bold text-[#00b14f] bg-[#00b14f]/10 px-2.5 py-0.5 rounded-full">
                        Bắt buộc
                      </span>
                    </div>
                    <div className="divide-y divide-gray-100">
                      {config.sizeOptions.map((sz) => (
                        <label
                          key={sz.code}
                          className="flex items-center justify-between py-2.5 cursor-pointer select-none"
                        >
                          <div className="flex items-center gap-3">
                            <input
                              type="radio"
                              name="grabfood-size"
                              checked={selectedSizeCode === sz.code}
                              onChange={() => setSelectedSizeCode(sz.code)}
                              className="w-5 h-5 accent-[#00b14f] cursor-pointer"
                            />
                            <span className="text-sm text-gray-800 font-medium">
                              {sz.label}
                            </span>
                          </div>
                          <span className="font-mono-num text-sm font-semibold text-gray-700">
                            {sz.surcharge > 0 ? `+${formatVnd(sz.surcharge)}` : '+0đ'}
                          </span>
                        </label>
                      ))}
                    </div>
                  </section>
                )}

                {/* Độ ngọt (tên & mức đường tự động theo loại trà/cà phê/sữa hạt) */}
                {config.sweetnessSection && (
                  <section className="px-5 py-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-sm font-bold text-gray-900">
                        {config.sweetnessSection.title}
                      </h3>
                      <span className="text-[11px] font-medium text-gray-500">
                        Chọn 1 mức
                      </span>
                    </div>
                    <div className="divide-y divide-gray-100">
                      {config.sweetnessSection.options.map((opt) => (
                        <label
                          key={opt.label}
                          className="flex items-center justify-between py-2.5 cursor-pointer select-none"
                        >
                          <div className="flex items-center gap-3">
                            <input
                              type="radio"
                              name="grabfood-sweetness"
                              checked={sweetness === opt.label}
                              onChange={() => setSweetness(opt.label)}
                              className="w-5 h-5 accent-[#00b14f] cursor-pointer"
                            />
                            <span className="text-sm text-gray-800">
                              {opt.label}
                              {opt.note ? (
                                <span className="text-gray-500 text-xs ml-1.5">
                                  ({opt.note})
                                </span>
                              ) : null}
                            </span>
                          </div>
                          <span className="font-mono-num text-xs text-gray-400">+0đ</span>
                        </label>
                      ))}
                    </div>
                  </section>
                )}

                {/* Độ đá / Nhiệt độ / Quy cách chuẩn bị */}
                {config.temperatureSection && (
                  <section className="px-5 py-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-sm font-bold text-gray-900">
                        {config.temperatureSection.title}
                      </h3>
                      <span className="text-[11px] font-medium text-gray-500">
                        Chọn 1 mức
                      </span>
                    </div>
                    <div className="divide-y divide-gray-100">
                      {config.temperatureSection.options.map((lvl) => (
                        <label
                          key={lvl}
                          className="flex items-center justify-between py-2.5 cursor-pointer select-none"
                        >
                          <div className="flex items-center gap-3">
                            <input
                              type="radio"
                              name="grabfood-temp"
                              checked={temperatureOrIce === lvl}
                              onChange={() => setTemperatureOrIce(lvl)}
                              className="w-5 h-5 accent-[#00b14f] cursor-pointer"
                            />
                            <span className="text-sm text-gray-800">{lvl}</span>
                          </div>
                          <span className="font-mono-num text-xs text-gray-400">+0đ</span>
                        </label>
                      ))}
                    </div>
                  </section>
                )}

                {/* Mục miễn phí đặc thù (VD: Trà đá cho Cà phê, Dao nĩa gỗ cho Bánh, Thiệp tay cho Quà tặng) */}
                {config.freeCompanionCheckbox && (
                  <section className="px-5 py-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-sm font-bold text-gray-900">
                        {config.freeCompanionCheckbox.title}
                      </h3>
                      <span className="text-[11px] font-medium text-gray-500">
                        {config.freeCompanionCheckbox.hint}
                      </span>
                    </div>
                    <label className="flex items-center justify-between py-2 cursor-pointer select-none">
                      <div className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          checked={freeCompanionChecked}
                          onChange={(e) => setFreeCompanionChecked(e.target.checked)}
                          className="w-5 h-5 rounded accent-[#00b14f] cursor-pointer"
                        />
                        <span className="text-sm text-gray-800">
                          {config.freeCompanionCheckbox.label}
                        </span>
                      </div>
                      <span className="font-mono-num text-sm font-semibold text-[#00b14f]">
                        {config.freeCompanionCheckbox.badgeText}
                      </span>
                    </label>
                  </section>
                )}

                {/* Topping / Phối hương / Đóng gói riêng theo từng nhóm */}
                {config.toppings.length > 0 && (
                  <section className="px-5 py-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-sm font-bold text-gray-900">
                        {config.toppingSectionTitle}
                      </h3>
                      <span className="text-[11px] font-medium text-gray-500">
                        {config.toppingSectionHint}
                      </span>
                    </div>
                    <div className="divide-y divide-gray-100">
                      {config.toppings.map((tp) => {
                        if (tp.unavailable) {
                          return (
                            <div
                              key={tp.id}
                              className="flex items-center justify-between py-2.5 opacity-45 cursor-not-allowed select-none"
                            >
                              <div className="flex items-center gap-3">
                                <input
                                  type="checkbox"
                                  disabled
                                  className="w-5 h-5 rounded cursor-not-allowed"
                                />
                                <div>
                                  <span className="text-sm text-gray-500 line-through">
                                    {tp.label}
                                  </span>
                                  <span className="ml-2 text-[11px] font-semibold text-red-600">
                                    Không khả dụng
                                  </span>
                                </div>
                              </div>
                              <span className="font-mono-num text-xs text-gray-400">
                                +{formatVnd(tp.price)}
                              </span>
                            </div>
                          );
                        }

                        const checked = selectedToppingIds.includes(tp.id);
                        return (
                          <label
                            key={tp.id}
                            className="flex items-center justify-between py-2.5 cursor-pointer select-none"
                          >
                            <div className="flex items-center gap-3">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleTopping(tp.id)}
                                className="w-5 h-5 rounded accent-[#00b14f] cursor-pointer"
                              />
                              <span className="text-sm text-gray-800">{tp.label}</span>
                            </div>
                            <span className="font-mono-num text-sm font-semibold text-gray-700">
                              +{formatVnd(tp.price)}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* Add-ons tăng vị đặc trưng riêng cho từng nhóm */}
                {config.signatureAddons.map((addon) => {
                  const checked = selectedAddonIds.includes(addon.id);
                  return (
                    <section key={addon.id} className="px-5 py-4 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-display text-sm font-bold text-gray-900">
                          {addon.sectionTitle}
                        </h3>
                        <span className="text-[11px] font-medium text-gray-500">
                          Tùy chọn tăng vị
                        </span>
                      </div>
                      <label className="flex items-center justify-between py-2 cursor-pointer select-none">
                        <div className="flex items-center gap-3">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleAddon(addon.id)}
                            className="w-5 h-5 rounded accent-[#00b14f] cursor-pointer"
                          />
                          <span className="text-sm text-gray-800">{addon.label}</span>
                        </div>
                        <span className="font-mono-num text-sm font-semibold text-gray-700">
                          +{formatVnd(addon.price)}
                        </span>
                      </label>
                    </section>
                  );
                })}

                {/* GỢI Ý MUA KÈM THÔNG MINH THEO MÓN & GIỎ HÀNG */}
                {crossSellProducts.length > 0 && (
                  <section className="px-5 py-4 space-y-3 bg-[#FBF9F5]/75">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="font-display text-sm font-bold text-gray-900 flex items-center gap-1.5">
                          <span className="material-symbols-outlined text-[18px] text-[#00b14f]">
                            auto_awesome
                          </span>
                          <span>
                            {crossSellProducts[0]?.product.name
                              ? `Mua thêm ${crossSellProducts[0].product.name} cho ${product.name}?`
                              : `Gợi ý mua kèm cho ${product.name}`}
                          </span>
                        </h3>
                        <p className="text-[11px] text-gray-500 mt-0.5">
                          Chọn để thêm nhanh vào cùng đơn hàng · Không trùng món đã có trong giỏ
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2">
                      {crossSellProducts.map(({ product: paired, reason }) => {
                        const isPicked = selectedPairedIds.includes(paired.id);
                        return (
                          <label
                            key={paired.id}
                            className={`flex items-center justify-between gap-3 p-2.5 rounded-2xl border transition-all cursor-pointer select-none ${
                              isPicked
                                ? 'bg-[#00b14f]/8 border-[#00b14f]/50'
                                : 'bg-white border-gray-200 hover:border-[#7FA882]'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <input
                                type="checkbox"
                                checked={isPicked}
                                onChange={() => togglePairedProduct(paired.id)}
                                className="w-5 h-5 rounded accent-[#00b14f] shrink-0 cursor-pointer"
                              />
                              <div className="w-11 h-11 rounded-xl overflow-hidden bg-surface-container shrink-0">
                                <SafeImage
                                  src={paired.image}
                                  alt={paired.name}
                                  className="w-full h-full object-cover"
                                />
                              </div>
                              <div className="min-w-0">
                                <p className="text-xs sm:text-sm font-bold text-gray-900 truncate">
                                  {paired.name}
                                </p>
                                <p className="text-[11px] text-[#2c4c35] font-medium leading-snug line-clamp-2 mt-0.5">
                                  {reason || paired.shortDesc}
                                </p>
                              </div>
                            </div>
                            <span className="font-mono-num text-xs sm:text-sm font-bold text-[#00b14f] shrink-0">
                              +{formatVnd(paired.basePrice)}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* Ô nhập "Thêm lưu ý cho quán" */}
                <section className="px-5 py-4 space-y-2 pb-6">
                  <label
                    htmlFor="grabfood-order-note"
                    className="font-display text-sm font-bold text-gray-900 block"
                  >
                    Thêm lưu ý cho quán
                  </label>
                  <textarea
                    id="grabfood-order-note"
                    rows={2}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder={config.notePlaceholder}
                    className="w-full px-3.5 py-2.5 rounded-2xl bg-[#FBF9F5] border border-gray-200 text-sm text-gray-800 placeholder:text-gray-400 focus:outline-none focus:border-[#00b14f] resize-none"
                  />
                </section>
              </div>
            </div>

            {/* BOTTOM BAR Cố định dưới cùng */}
            {disableOrdering ? (
              <div className="px-4 sm:px-5 py-3.5 border-t border-gray-200 bg-[#FDECEC] text-[#912018] text-xs font-semibold text-center shadow-[0_-6px_20px_rgba(0,0,0,0.06)]">
                Tài khoản của bạn đang bị khóa chức năng đặt hàng. Vui lòng liên hệ hotline 1900 6868.
              </div>
            ) : (
              <div className="px-4 sm:px-5 py-3.5 border-t border-gray-200 bg-white flex items-center gap-3 shadow-[0_-6px_20px_rgba(0,0,0,0.06)]">
                <div className="inline-flex items-center rounded-xl border border-gray-200 bg-[#FBF9F5] px-1 py-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    disabled={quantity <= 1}
                    className="w-9 h-9 rounded-lg flex items-center justify-center text-gray-700 hover:bg-white disabled:opacity-35 transition-colors cursor-pointer"
                    aria-label="Giảm số lượng"
                  >
                    <span className="material-symbols-outlined text-[18px]">remove</span>
                  </button>
                  <span className="font-mono-num w-8 text-center text-sm font-bold text-gray-900">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => q + 1)}
                    className="w-9 h-9 rounded-lg flex items-center justify-center text-[#00b14f] hover:bg-white transition-colors cursor-pointer"
                    aria-label="Tăng số lượng"
                  >
                    <span className="material-symbols-outlined text-[18px]">add</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleConfirm}
                  className="flex-1 py-3.5 px-4 rounded-xl bg-[#00b14f] hover:bg-[#009944] active:scale-[0.99] text-white font-bold text-sm sm:text-base transition-all shadow-sm cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <span className="font-mono-num">
                    Thêm vào giỏ hàng - {formatVnd(priceBreakdown.grandTotal)}
                  </span>
                </button>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
