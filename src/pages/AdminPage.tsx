import React, { useMemo, useState } from 'react';
import {
  ManagedCustomerRecord,
  Order,
  OrderStatus,
  Product,
  ProductCategory,
  ScreenRoute,
  UserProfile,
} from '../types';
import {
  AnalyticsPeriodFilter,
  computeAdminAnalytics,
  filterOrdersByPeriod,
  normalizePhoneDigits,
} from '../data/adminConfig';
import { formatVnd, PRODUCTS as DEFAULT_PRODUCTS } from '../data/dauData';
import { SafeImage } from '../components/SafeImage';

type AdminTab = 'overview' | 'products' | 'customers' | 'orders';
type ProductRankBy = 'revenue' | 'quantity' | 'reorder';

interface AdminPageProps {
  user: UserProfile;
  products: Product[];
  allOrders: Order[];
  customers: ManagedCustomerRecord[];
  onAddProduct: (product: Product) => void;
  onUpdateProduct: (product: Product) => void;
  onDeleteProduct: (productId: string) => void;
  onUpdateOrderStatus: (orderId: string, status: OrderStatus) => void;
  onUpdateCustomer: (customer: ManagedCustomerRecord) => void;
  onNavigate: (route: ScreenRoute) => void;
  onSignOut: () => void;
  onNotify: (msg: string) => void;
}

const PERIOD_LABELS: Record<AnalyticsPeriodFilter, string> = {
  today: 'Hôm nay',
  yesterday: 'Hôm qua',
  this_month: 'Tháng này',
  last_month: 'Tháng trước',
  custom: 'Tùy chọn',
  all: 'Toàn bộ',
};

const SUBCATEGORY_BY_CATEGORY: Record<ProductCategory, string[]> = {
  drinks: ['Cà phê', 'Trà trái cây', 'Trà nguyên bản', 'Sữa hạt', 'Cacao & Matcha'],
  pastries: ['Bánh ngọt'],
  'tea-gifts': ['Quà biếu', 'Trà nguyên bản'],
  accessories: ['Quà biếu', 'Cacao & Matcha'],
};

const CATEGORY_LABELS: Record<ProductCategory, string> = {
  drinks: 'Trà & Đồ uống',
  pastries: 'Bánh ngọt',
  'tea-gifts': 'Trà khô & Quà tặng',
  accessories: 'Phụ kiện',
};

function getTodayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const AdminPage: React.FC<AdminPageProps> = ({
  user,
  products,
  allOrders,
  customers,
  onAddProduct,
  onUpdateProduct,
  onDeleteProduct,
  onUpdateOrderStatus,
  onUpdateCustomer,
  onNavigate,
  onSignOut,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [period, setPeriod] = useState<AnalyticsPeriodFilter>('this_month');
  const [customStart, setCustomStart] = useState<string>(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
  });
  const [customEnd, setCustomEnd] = useState<string>(() => getTodayIso());
  const [categoryFilter, setCategoryFilter] = useState<'all' | ProductCategory>('all');
  const [productRankBy, setProductRankBy] = useState<ProductRankBy>('revenue');

  // Product Management State
  const [productSearch, setProductSearch] = useState('');
  const [productCatTab, setProductCatTab] = useState<'all' | ProductCategory>('all');
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [prodForm, setProdForm] = useState<{
    name: string;
    basePrice: string;
    category: ProductCategory;
    subCategory: string;
    shortDesc: string;
    ingredients: string;
    origin: string;
    image: string;
    isBestSeller: boolean;
    isNewArrival: boolean;
  }>({
    name: '',
    basePrice: '55000',
    category: 'drinks',
    subCategory: 'Trà trái cây',
    shortDesc: '',
    ingredients: '',
    origin: '',
    image: DEFAULT_PRODUCTS[0].image,
    isBestSeller: false,
    isNewArrival: true,
  });

  // Customer Management State
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerSegment, setCustomerSegment] = useState<
    'all' | 'returning' | 'one_time' | 'locked'
  >('all');
  const [inspectingCustomerPhone, setInspectingCustomerPhone] = useState<string | null>(
    null
  );

  // Order Management State
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | OrderStatus>('all');
  const [orderSearch, setOrderSearch] = useState('');

  // Lọc đơn hàng theo bộ lọc thời gian Admin chọn
  const filteredOrders = useMemo(
    () => filterOrdersByPeriod(allOrders, period, customStart, customEnd),
    [allOrders, period, customStart, customEnd]
  );

  // Tính toàn bộ chỉ số thống kê từ đơn hàng đã lọc + lịch sử từng khách
  const analytics = useMemo(
    () =>
      computeAdminAnalytics(
        allOrders,
        filteredOrders,
        products,
        period,
        categoryFilter
      ),
    [allOrders, filteredOrders, products, period, categoryFilter]
  );

  const rankedProducts = useMemo(() => {
    const copy = [...analytics.topProducts];
    if (productRankBy === 'quantity') {
      return copy.sort((a, b) => b.quantitySold - a.quantitySold || b.revenue - a.revenue);
    }
    if (productRankBy === 'reorder') {
      return copy.sort(
        (a, b) =>
          b.reorderCount - a.reorderCount ||
          b.repeatBuyerCount - a.repeatBuyerCount ||
          b.quantitySold - a.quantitySold
      );
    }
    return copy.sort((a, b) => b.revenue - a.revenue || b.quantitySold - a.quantitySold);
  }, [analytics.topProducts, productRankBy]);

  const maxSeriesRevenue = useMemo(
    () => Math.max(1, ...analytics.revenueSeries.map((b) => b.revenue)),
    [analytics.revenueSeries]
  );

  // Danh sách khách hàng tổng hợp (kết hợp khách đã quản lý + khách phát sinh từ đơn hàng mới)
  const mergedCustomers = useMemo(() => {
    const map = new Map<string, ManagedCustomerRecord>();
    for (const c of customers) {
      map.set(normalizePhoneDigits(c.phone), c);
    }
    for (const summary of Object.values(analytics.customerSummaries)) {
      if (!map.has(summary.phone)) {
        map.set(summary.phone, {
          id: `cus-${summary.phone}`,
          name: summary.name,
          phone: summary.phone,
          email: 'khachhang@dau.vn',
          tier: summary.validOrders >= 2 ? 'Khách quay lại DAU' : 'Khách mua mới',
          points: Math.round(summary.totalSpent / 2000),
          status: 'active',
          joinedDate: summary.lastOrderDate.split('-').pop()?.trim() || 'Hôm nay',
          favoriteDrink: summary.reorderedItems[0]?.name || 'Đang cập nhật',
        });
      }
    }
    return Array.from(map.values()).map((c) => {
      const phoneKey = normalizePhoneDigits(c.phone);
      const summary = analytics.customerSummaries[phoneKey];
      return {
        record: c,
        validOrders: summary?.validOrders ?? 0,
        totalOrders: summary?.totalOrders ?? 0,
        totalSpent: summary?.totalSpent ?? 0,
        isReturning: summary?.isReturning ?? false,
        reorderedItems: summary?.reorderedItems ?? [],
        lastOrderDate: summary?.lastOrderDate ?? c.joinedDate,
      };
    });
  }, [customers, analytics.customerSummaries]);

  const filteredCustomersList = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    return mergedCustomers
      .filter(({ record, isReturning, validOrders }) => {
        if (customerSegment === 'returning' && !isReturning) return false;
        if (customerSegment === 'one_time' && validOrders !== 1) return false;
        if (customerSegment === 'locked' && record.status !== 'locked') return false;
        if (q) {
          return (
            record.name.toLowerCase().includes(q) ||
            record.phone.includes(q) ||
            record.email.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => b.totalSpent - a.totalSpent || b.validOrders - a.validOrders);
  }, [mergedCustomers, customerSearch, customerSegment]);

  const inspectedCustomerOrders = useMemo(() => {
    if (!inspectingCustomerPhone) return [];
    const target = normalizePhoneDigits(inspectingCustomerPhone);
    return allOrders.filter(
      (o) => normalizePhoneDigits(o.recipientPhone || o.recipientName) === target
    );
  }, [allOrders, inspectingCustomerPhone]);

  const filteredProductsList = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (productCatTab !== 'all' && p.category !== productCatTab) return false;
      if (q) {
        return (
          p.name.toLowerCase().includes(q) ||
          (p.subCategory || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [products, productSearch, productCatTab]);

  const filteredOrdersTable = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return filteredOrders.filter((o) => {
      if (orderStatusFilter !== 'all' && o.status !== orderStatusFilter) return false;
      if (q) {
        return (
          o.id.toLowerCase().includes(q) ||
          o.recipientName.toLowerCase().includes(q) ||
          o.recipientPhone.includes(q)
        );
      }
      return true;
    });
  }, [filteredOrders, orderStatusFilter, orderSearch]);

  const openCreateProductModal = () => {
    setEditingProduct(null);
    setProdForm({
      name: '',
      basePrice: '55000',
      category: 'drinks',
      subCategory: 'Trà trái cây',
      shortDesc: '',
      ingredients: '',
      origin: '',
      image: DEFAULT_PRODUCTS[0].image,
      isBestSeller: false,
      isNewArrival: true,
    });
    setProductModalOpen(true);
  };

  const openEditProductModal = (p: Product) => {
    setEditingProduct(p);
    setProdForm({
      name: p.name,
      basePrice: String(p.basePrice),
      category: p.category,
      subCategory: p.subCategory || SUBCATEGORY_BY_CATEGORY[p.category][0],
      shortDesc: p.shortDesc,
      ingredients: p.ingredients || '',
      origin: p.origin || '',
      image: p.image,
      isBestSeller: Boolean(p.isBestSeller),
      isNewArrival: Boolean(p.isNewArrival),
    });
    setProductModalOpen(true);
  };

  const handleSaveProductForm = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = prodForm.name.trim();
    const numericPrice = Math.max(1000, Number(prodForm.basePrice) || 50000);
    if (trimmedName.length < 2) {
      onNotify('Vui lòng nhập tên món hợp lệ (tối thiểu 2 ký tự).');
      return;
    }

    const slug = trimmedName
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');

    if (editingProduct) {
      const updated: Product = {
        ...editingProduct,
        name: trimmedName,
        basePrice: numericPrice,
        category: prodForm.category,
        categoryLabel: CATEGORY_LABELS[prodForm.category],
        subCategory: prodForm.subCategory,
        subCategories: Array.from(
          new Set([
            prodForm.subCategory,
            ...(prodForm.isBestSeller ? ['Best Seller'] : []),
          ])
        ),
        shortDesc: prodForm.shortDesc.trim() || editingProduct.shortDesc,
        ingredients: prodForm.ingredients.trim() || undefined,
        origin: prodForm.origin.trim() || undefined,
        image: prodForm.image.trim() || editingProduct.image,
        isBestSeller: prodForm.isBestSeller,
        isNewArrival: prodForm.isNewArrival,
        isDrinkCustomizable: prodForm.category === 'drinks',
      };
      onUpdateProduct(updated);
      onNotify(`Đã cập nhật món "${trimmedName}".`);
    } else {
      const newId = `${slug || 'mon-moi'}-${Date.now().toString().slice(-4)}`;
      const created: Product = {
        id: newId,
        slug: newId,
        name: trimmedName,
        shortDesc:
          prodForm.shortDesc.trim() ||
          'Thức uống / món thủ công mới ra mắt tại DAU Artisan Tea.',
        description:
          prodForm.shortDesc.trim() ||
          'Chế biến tươi mới mỗi ngày từ nguyên liệu tuyển chọn chuẩn vị DAU.',
        category: prodForm.category,
        categoryLabel: CATEGORY_LABELS[prodForm.category],
        basePrice: numericPrice,
        image: prodForm.image.trim() || DEFAULT_PRODUCTS[0].image,
        rating: 5.0,
        reviewCount: 1,
        isDrinkCustomizable: prodForm.category === 'drinks',
        sizes:
          prodForm.category === 'drinks'
            ? [
                { code: 'M', label: 'Size M', price: numericPrice },
                { code: 'L', label: 'Size L', price: numericPrice + 10000 },
              ]
            : undefined,
        tags: [prodForm.subCategory, ...(prodForm.isBestSeller ? ['Best Seller'] : [])],
        subCategory: prodForm.subCategory,
        subCategories: [
          prodForm.subCategory,
          ...(prodForm.isBestSeller ? ['Best Seller'] : []),
        ],
        isBestSeller: prodForm.isBestSeller,
        isNewArrival: prodForm.isNewArrival,
        ingredients: prodForm.ingredients.trim() || undefined,
        origin: prodForm.origin.trim() || undefined,
      };
      onAddProduct(created);
      onNotify(`Đã thêm món mới "${trimmedName}" vào thực đơn!`);
    }

    setProductModalOpen(false);
  };

  const tabItems: { id: AdminTab; label: string; icon: string }[] = [
    { id: 'overview', label: 'Thống kê doanh thu', icon: 'analytics' },
    { id: 'products', label: 'Quản lý món', icon: 'restaurant_menu' },
    { id: 'customers', label: 'Quản lý người dùng', icon: 'group' },
    { id: 'orders', label: 'Quản lý đơn hàng', icon: 'receipt_long' },
  ];

  const activeTabLabel =
    tabItems.find((t) => t.id === activeTab)?.label || 'Thống kê';

  return (
    <div className="min-h-[calc(100vh-5rem)] bg-[#F7F4EE] text-espresso">
      <div className="max-w-[1440px] mx-auto flex flex-col lg:flex-row min-h-[calc(100vh-5rem)]">
        {/* LEFT WORKSPACE SIDEBAR */}
        <aside className="w-full lg:w-[260px] shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-[#E4DDD0] p-4 lg:p-5 flex flex-col justify-between gap-4">
          <div className="space-y-5">
            <div className="px-2 pt-1 pb-3 border-b border-[#EFE9DD] flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold text-primary">DAU Console</p>
                <h1 className="font-display text-lg font-bold text-espresso leading-tight">
                  Quản trị hệ thống
                </h1>
              </div>
              <span className="text-[11px] font-mono-num font-semibold text-primary bg-[#E8EFE5] px-2 py-0.5 rounded-md">
                Admin
              </span>
            </div>

            <nav
              aria-label="Menu quản trị"
              className="flex lg:flex-col gap-1.5 overflow-x-auto no-scrollbar"
            >
              {tabItems.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[#2C4C35] text-white font-semibold'
                        : 'text-on-surface-variant hover:bg-[#F4EEE3] hover:text-espresso'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[19px]">
                      {tab.icon}
                    </span>
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Admin Account Info & Actions */}
          <div className="hidden lg:block pt-4 border-t border-[#EFE9DD] space-y-3">
            <div className="px-2">
              <p className="text-xs font-bold text-espresso truncate">{user.name}</p>
              <p className="text-[11px] font-mono-num text-on-surface-variant">
                SĐT: {user.phone}
              </p>
            </div>
            <div className="flex flex-col gap-1.5">
              <button
                type="button"
                onClick={() => onNavigate('home')}
                className="w-full px-3 py-2 rounded-xl border border-[#DFD7C8] text-xs font-semibold text-espresso hover:bg-[#F7F4EE] transition-colors flex items-center gap-2 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">storefront</span>
                <span>Xem trang cửa hàng</span>
              </button>
              <button
                type="button"
                onClick={onSignOut}
                className="w-full px-3 py-2 rounded-xl text-xs font-semibold text-error hover:bg-error-container/35 transition-colors flex items-center gap-2 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">logout</span>
                <span>Đăng xuất Admin</span>
              </button>
            </div>
          </div>
        </aside>

        {/* MAIN CONTENT VIEWPORT */}
        <div className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 space-y-6">
          {/* Top Breadcrumb + Global Time Filter Bar */}
          <div className="bg-white border border-[#E4DDD0] rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs sm:text-sm text-on-surface-variant">
                <span>DAU Quản trị</span>
                <span aria-hidden="true">/</span>
                <span className="font-semibold text-espresso">{activeTabLabel}</span>
              </div>

              <div className="flex items-center gap-2 lg:hidden">
                <button
                  type="button"
                  onClick={() => onNavigate('home')}
                  className="px-3 py-1.5 rounded-lg border border-[#DFD7C8] text-xs font-semibold text-espresso cursor-pointer whitespace-nowrap"
                >
                  Cửa hàng
                </button>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold text-error border border-error/30 cursor-pointer whitespace-nowrap"
                >
                  Đăng xuất
                </button>
              </div>
            </div>

            {/* Bộ lọc thời gian cho Thống kê & Đơn hàng */}
            {(activeTab === 'overview' || activeTab === 'orders') && (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#F0EAE0]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-semibold text-on-surface-variant mr-1">
                    Kỳ thống kê:
                  </span>
                  {(
                    [
                      'today',
                      'yesterday',
                      'this_month',
                      'last_month',
                      'custom',
                      'all',
                    ] as AnalyticsPeriodFilter[]
                  ).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPeriod(p)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        period === p
                          ? 'bg-[#2C4C35] text-white'
                          : 'bg-[#F4EEE3] text-espresso hover:bg-[#EAE1D2]'
                      }`}
                    >
                      {PERIOD_LABELS[p]}
                    </button>
                  ))}
                </div>

                {activeTab === 'overview' && (
                  <div className="flex items-center gap-2">
                    <label
                      htmlFor="admin-cat-filter"
                      className="text-xs font-medium text-on-surface-variant whitespace-nowrap"
                    >
                      Nhóm món:
                    </label>
                    <select
                      id="admin-cat-filter"
                      value={categoryFilter}
                      onChange={(e) =>
                        setCategoryFilter(e.target.value as 'all' | ProductCategory)
                      }
                      className="px-3 py-1.5 rounded-lg bg-[#F7F4EE] border border-[#DFD7C8] text-xs font-semibold text-espresso focus:outline-none cursor-pointer"
                    >
                      <option value="all">Tất cả danh mục</option>
                      <option value="drinks">Trà &amp; Đồ uống</option>
                      <option value="pastries">Bánh ngọt</option>
                      <option value="tea-gifts">Trà khô &amp; Quà tặng</option>
                      <option value="accessories">Phụ kiện</option>
                    </select>
                  </div>
                )}
              </div>
            )}

            {/* Chọn khoảng ngày tùy chọn khi period === 'custom' */}
            {(activeTab === 'overview' || activeTab === 'orders') &&
              period === 'custom' && (
                <div className="flex flex-wrap items-center gap-3 pt-2 text-xs">
                  <div className="flex items-center gap-2">
                    <label htmlFor="admin-start-date" className="font-semibold text-espresso">
                      Từ ngày:
                    </label>
                    <input
                      id="admin-start-date"
                      type="date"
                      value={customStart}
                      onChange={(e) => setCustomStart(e.target.value)}
                      className="px-3 py-1.5 rounded-lg bg-[#F7F4EE] border border-[#DFD7C8] font-mono-num text-espresso"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <label htmlFor="admin-end-date" className="font-semibold text-espresso">
                      Đến ngày:
                    </label>
                    <input
                      id="admin-end-date"
                      type="date"
                      value={customEnd}
                      onChange={(e) => setCustomEnd(e.target.value)}
                      className="px-3 py-1.5 rounded-lg bg-[#F7F4EE] border border-[#DFD7C8] font-mono-num text-espresso"
                    />
                  </div>
                </div>
              )}
          </div>

          {/* =================================================================
           * TAB 1: THỐNG KÊ DOANH THU, TOP SẢN PHẨM, ĐẶT LẠI & % QUAY LẠI
           * ================================================================= */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* 4 KPI Summary Cards (1px hairline border, tabular figures) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {/* KPI 1: Tổng doanh thu */}
                <div className="bg-white border border-[#E4DDD0] rounded-2xl p-5 space-y-2">
                  <p className="text-xs font-medium text-on-surface-variant">
                    Tổng doanh thu ({PERIOD_LABELS[period]})
                  </p>
                  <p className="font-mono-num text-2xl sm:text-3xl font-bold text-espresso">
                    {formatVnd(analytics.totalRevenue)}
                  </p>
                  <p className="text-xs text-on-surface-variant font-mono-num">
                    {analytics.validOrderCount} đơn thành công · TB{' '}
                    {formatVnd(analytics.averageOrderValue)}/đơn
                  </p>
                </div>

                {/* KPI 2: Món được mua nhiều nhất */}
                <div className="bg-white border border-[#E4DDD0] rounded-2xl p-5 space-y-2">
                  <p className="text-xs font-medium text-on-surface-variant">
                    Món được mua nhiều nhất
                  </p>
                  {analytics.mostPurchasedProduct ? (
                    <>
                      <p className="font-display text-lg font-bold text-espresso truncate">
                        {analytics.mostPurchasedProduct.name}
                      </p>
                      <p className="text-xs text-primary font-semibold font-mono-num">
                        {analytics.mostPurchasedProduct.quantitySold} phần bán ra ·{' '}
                        {formatVnd(analytics.mostPurchasedProduct.revenue)}
                      </p>
                    </>
                  ) : (
                    <p className="text-sm text-on-surface-variant">
                      Chưa có đơn hàng trong kỳ lọc
                    </p>
                  )}
                </div>

                {/* KPI 3: Món được khách đặt lại nhiều nhất */}
                <div className="bg-white border border-[#E4DDD0] rounded-2xl p-5 space-y-2">
                  <p className="text-xs font-medium text-on-surface-variant">
                    Món khách đặt lại nhiều nhất
                  </p>
                  {analytics.mostReorderedProduct ? (
                    <>
                      <p className="font-display text-lg font-bold text-espresso truncate">
                        {analytics.mostReorderedProduct.name}
                      </p>
                      <p className="text-xs text-[#2C4C35] font-semibold font-mono-num">
                        {analytics.mostReorderedProduct.reorderCount} lượt đặt lại ·{' '}
                        {analytics.mostReorderedProduct.repeatBuyerCount} khách quen
                      </p>
                    </>
                  ) : (
                    <p className="text-sm text-on-surface-variant">
                      Chưa ghi nhận lượt đặt lại
                    </p>
                  )}
                </div>

                {/* KPI 4: Tỷ lệ % khách quay lại mua (từ lịch sử từng khách) */}
                <div className="bg-white border border-[#E4DDD0] rounded-2xl p-5 space-y-2">
                  <p className="text-xs font-medium text-on-surface-variant">
                    Tỷ lệ khách quay lại mua
                  </p>
                  <p className="font-mono-num text-2xl sm:text-3xl font-bold text-[#16A34A]">
                    {analytics.returningCustomerRatePct}%
                  </p>
                  <p className="text-xs text-on-surface-variant font-mono-num">
                    {analytics.returningCustomerCount}/
                    {analytics.totalActiveCustomersInPeriod} khách có lịch sử ≥ 2 đơn
                  </p>
                </div>
              </div>

              {/* Row 2: Biểu đồ Doanh thu + Phân tích Khách quay lại */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                {/* Biểu đồ doanh thu theo kỳ lọc */}
                <div className="lg:col-span-8 bg-white border border-[#E4DDD0] rounded-2xl p-5 sm:p-6 flex flex-col justify-between space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-lg font-bold text-espresso">
                        Biểu đồ doanh thu ({PERIOD_LABELS[period]})
                      </h2>
                      <p className="text-xs text-on-surface-variant">
                        Tổng hợp thực tế từ các đơn hàng không bị hủy trong bộ lọc đã chọn
                      </p>
                    </div>
                    <span className="font-mono-num text-xs font-semibold text-espresso">
                      {analytics.totalItemsSold} sản phẩm đã bán
                    </span>
                  </div>

                  {analytics.revenueSeries.length === 0 ? (
                    <div className="h-52 flex flex-col items-center justify-center text-center text-sm text-on-surface-variant border border-dashed border-[#E4DDD0] rounded-xl">
                      <p>Không có dữ liệu doanh thu trong khoảng thời gian này.</p>
                      <button
                        type="button"
                        onClick={() => setPeriod('this_month')}
                        className="mt-2 text-xs font-semibold text-primary hover:underline cursor-pointer"
                      >
                        Xem dữ liệu Tháng này
                      </button>
                    </div>
                  ) : (
                    <div className="h-56 flex items-end gap-3 sm:gap-5 pt-6 pb-2 px-1 border-b border-[#EFE9DD]">
                      {analytics.revenueSeries.map((bucket) => {
                        const heightPct = Math.max(
                          6,
                          Math.round((bucket.revenue / maxSeriesRevenue) * 100)
                        );
                        return (
                          <div
                            key={bucket.label}
                            className="flex-1 flex flex-col items-center justify-end h-full group min-w-0"
                          >
                            <span className="font-mono-num text-[11px] font-semibold text-espresso mb-1.5 opacity-85 group-hover:opacity-100 truncate max-w-full">
                              {bucket.revenue > 0
                                ? `${Math.round(bucket.revenue / 1000)}k`
                                : '0'}
                            </span>
                            <div
                              className="w-full max-w-[48px] rounded-t-lg bg-[#7FA882] group-hover:bg-[#2C4C35] transition-colors relative"
                              style={{ height: `${heightPct}%` }}
                              title={`${bucket.label}: ${formatVnd(bucket.revenue)} (${bucket.orderCount} đơn)`}
                            />
                            <span className="font-mono-num text-[11px] text-on-surface-variant mt-2 truncate max-w-full">
                              {bucket.label}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Phân tích chi tiết Khách quay lại dựa trên lịch sử từng khách */}
                <div className="lg:col-span-4 bg-white border border-[#E4DDD0] rounded-2xl p-5 sm:p-6 space-y-4">
                  <div>
                    <h2 className="font-display text-lg font-bold text-espresso">
                      Phân tích khách quay lại
                    </h2>
                    <p className="text-xs text-on-surface-variant mt-0.5">
                      Tính dựa trên lịch sử đơn hàng của từng số điện thoại khách
                    </p>
                  </div>

                  <div className="space-y-3 pt-1">
                    {[
                      {
                        label: 'Khách mua lần đầu (1 đơn)',
                        count: analytics.oneTimeCustomerCount,
                        color: 'bg-[#D9D0C3]',
                      },
                      {
                        label: 'Quay lại lần 2 (2 đơn)',
                        count: analytics.repeatTwiceCount,
                        color: 'bg-[#7FA882]',
                      },
                      {
                        label: 'Khách trung thành (≥ 3 đơn)',
                        count: analytics.repeatThreePlusCount,
                        color: 'bg-[#2C4C35]',
                      },
                    ].map((row) => {
                      const pct =
                        analytics.totalActiveCustomersInPeriod > 0
                          ? Math.round(
                              (row.count / analytics.totalActiveCustomersInPeriod) * 100
                            )
                          : 0;
                      return (
                        <div key={row.label} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-espresso">{row.label}</span>
                            <span className="font-mono-num font-semibold text-espresso">
                              {row.count} khách ({pct}%)
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-[#F4EEE3] overflow-hidden">
                            <div
                              className={`h-full rounded-full ${row.color}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="pt-3 border-t border-[#EFE9DD] flex items-center justify-between text-xs">
                    <span className="text-on-surface-variant">Đơn bị hủy trong kỳ</span>
                    <span className="font-mono-num font-semibold text-error">
                      {analytics.cancelledOrderCount} đơn
                    </span>
                  </div>
                </div>
              </div>

              {/* Row 3: Bảng TOP SẢN PHẨM & TỔNG TIỀN BÁN ĐƯỢC THEO MÓN */}
              <div className="bg-white border border-[#E4DDD0] rounded-2xl overflow-hidden">
                <div className="px-5 sm:px-6 py-4 border-b border-[#EFE9DD] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-bold text-espresso">
                      Top sản phẩm &amp; Doanh thu theo món
                    </h2>
                    <p className="text-xs text-on-surface-variant">
                      Thống kê số lượng bán, lượt khách đặt lại và tổng tiền thu được cho từng món
                    </p>
                  </div>

                  {/* Bộ chọn xếp hạng bảng */}
                  <div className="flex items-center gap-1 p-1 bg-[#F4EEE3] rounded-lg">
                    {(
                      [
                        { id: 'revenue', label: 'Theo doanh thu' },
                        { id: 'quantity', label: 'Mua nhiều nhất' },
                        { id: 'reorder', label: 'Đặt lại nhiều nhất' },
                      ] as { id: ProductRankBy; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setProductRankBy(opt.id)}
                        className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          productRankBy === opt.id
                            ? 'bg-white text-espresso shadow-xs'
                            : 'text-on-surface-variant hover:text-espresso'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {rankedProducts.length === 0 ? (
                  <div className="p-10 text-center text-sm text-on-surface-variant">
                    Không có sản phẩm nào được bán trong bộ lọc hiện tại.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[#EFE9DD] bg-[#FAF7F2] text-xs font-semibold text-on-surface-variant">
                          <th className="py-3 px-4 w-12 text-center">#</th>
                          <th className="py-3 px-4">Sản phẩm</th>
                          <th className="py-3 px-4">Nhóm món</th>
                          <th className="py-3 px-4 text-right">SL bán</th>
                          <th className="py-3 px-4 text-right">Lượt đặt lại</th>
                          <th className="py-3 px-4 text-right">Tổng tiền bán được</th>
                          <th className="py-3 px-4 text-right w-32">Tỷ trọng</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F0EAE0] text-sm">
                        {rankedProducts.map((item, idx) => (
                          <tr
                            key={item.productId}
                            className="hover:bg-[#FAF7F2]/80 transition-colors"
                          >
                            <td className="py-3 px-4 text-center font-mono-num text-xs font-bold text-on-surface-variant">
                              {idx + 1}
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-3 min-w-[200px]">
                                <div className="w-10 h-10 rounded-lg overflow-hidden bg-[#F4EEE3] shrink-0">
                                  <SafeImage
                                    src={item.image}
                                    alt={item.name}
                                    className="w-full h-full object-cover"
                                  />
                                </div>
                                <div className="min-w-0">
                                  <p className="font-semibold text-espresso truncate">
                                    {item.name}
                                  </p>
                                  <p className="text-xs text-on-surface-variant">
                                    {item.orderCount} đơn hàng · {item.uniqueCustomerCount} khách
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-4 text-xs text-on-surface-variant whitespace-nowrap">
                              {item.subCategory} · {item.categoryLabel}
                            </td>
                            <td className="py-3 px-4 text-right font-mono-num font-bold text-espresso whitespace-nowrap">
                              {item.quantitySold}
                            </td>
                            <td className="py-3 px-4 text-right font-mono-num text-xs whitespace-nowrap">
                              {item.reorderCount > 0 ? (
                                <span className="font-semibold text-[#2C4C35]">
                                  {item.reorderCount} lần ({item.repeatBuyerCount} khách)
                                </span>
                              ) : (
                                <span className="text-on-surface-variant">0</span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right font-mono-num font-bold text-primary whitespace-nowrap">
                              {formatVnd(item.revenue)}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="flex items-center justify-end gap-2">
                                <div className="w-16 h-1.5 rounded-full bg-[#F4EEE3] overflow-hidden hidden sm:block">
                                  <div
                                    className="h-full bg-[#2C4C35] rounded-full"
                                    style={{ width: `${Math.min(100, item.revenueSharePct)}%` }}
                                  />
                                </div>
                                <span className="font-mono-num text-xs font-semibold text-espresso w-11 text-right">
                                  {item.revenueSharePct}%
                                </span>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* =================================================================
           * TAB 2: QUẢN LÝ MÓN (THÊM / SỬA / BẬT-TẮT / XÓA)
           * ================================================================= */}
          {activeTab === 'products' && (
            <div className="space-y-5">
              <div className="bg-white border border-[#E4DDD0] rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
                  <div className="relative flex-1 max-w-xs">
                    <span className="material-symbols-outlined text-[18px] text-outline absolute left-3 top-1/2 -translate-y-1/2">
                      search
                    </span>
                    <input
                      type="text"
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      placeholder="Tìm tên món hoặc nhóm..."
                      className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#F7F4EE] border border-[#DFD7C8] text-xs sm:text-sm focus:outline-none focus:border-primary"
                    />
                  </div>

                  <div className="flex items-center gap-1 p-1 bg-[#F4EEE3] rounded-lg overflow-x-auto">
                    {(
                      [
                        { id: 'all', label: 'Tất cả' },
                        { id: 'drinks', label: 'Đồ uống' },
                        { id: 'pastries', label: 'Bánh ngọt' },
                        { id: 'tea-gifts', label: 'Trà khô' },
                        { id: 'accessories', label: 'Phụ kiện' },
                      ] as { id: 'all' | ProductCategory; label: string }[]
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setProductCatTab(t.id)}
                        className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer ${
                          productCatTab === t.id
                            ? 'bg-white text-espresso shadow-xs'
                            : 'text-on-surface-variant hover:text-espresso'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={openCreateProductModal}
                  className="px-4 py-2.5 rounded-xl bg-[#2C4C35] hover:bg-[#1f3726] text-white text-xs sm:text-sm font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px]">add</span>
                  <span>Thêm món mới</span>
                </button>
              </div>

              <div className="bg-white border border-[#E4DDD0] rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#EFE9DD] bg-[#FAF7F2] text-xs font-semibold text-on-surface-variant">
                        <th className="py-3 px-4">Món</th>
                        <th className="py-3 px-4">Nhóm</th>
                        <th className="py-3 px-4 text-right">Giá bán</th>
                        <th className="py-3 px-4">Gắn nhãn</th>
                        <th className="py-3 px-4">Trạng thái</th>
                        <th className="py-3 px-4 text-right">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0EAE0] text-sm">
                      {filteredProductsList.map((p) => (
                        <tr key={p.id} className="hover:bg-[#FAF7F2]/80">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3 min-w-[210px]">
                              <div className="w-10 h-10 rounded-lg overflow-hidden bg-[#F4EEE3] shrink-0">
                                <SafeImage
                                  src={p.image}
                                  alt={p.name}
                                  className="w-full h-full object-cover"
                                />
                              </div>
                              <div className="min-w-0">
                                <p className="font-semibold text-espresso truncate">{p.name}</p>
                                <p className="text-xs text-on-surface-variant truncate max-w-[260px]">
                                  {p.shortDesc}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-xs text-on-surface-variant whitespace-nowrap">
                            {p.subCategory || p.categoryLabel}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-num font-bold text-espresso whitespace-nowrap">
                            {formatVnd(p.basePrice)}
                          </td>
                          <td className="py-3 px-4 text-xs text-on-surface-variant whitespace-nowrap">
                            {[
                              p.isBestSeller ? 'Bán chạy' : '',
                              p.isNewArrival ? 'Món mới' : '',
                            ]
                              .filter(Boolean)
                              .join(' · ') || 'Tiêu chuẩn'}
                          </td>
                          <td className="py-3 px-4 text-xs font-semibold whitespace-nowrap">
                            {p.isOutOfStock ? (
                              <span className="text-error">Tạm hết hàng</span>
                            ) : (
                              <span className="text-[#16A34A]">Đang bán</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => openEditProductModal(p)}
                                className="px-2.5 py-1 rounded-lg border border-[#DFD7C8] text-xs font-semibold text-espresso hover:bg-[#F4EEE3] cursor-pointer"
                              >
                                Sửa
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  onUpdateProduct({
                                    ...p,
                                    isOutOfStock: !p.isOutOfStock,
                                  });
                                  onNotify(
                                    !p.isOutOfStock
                                      ? `Đã tạm ẩn món "${p.name}".`
                                      : `Đã mở bán lại món "${p.name}".`
                                  );
                                }}
                                className="px-2.5 py-1 rounded-lg border border-[#DFD7C8] text-xs font-semibold text-on-surface-variant hover:text-espresso cursor-pointer"
                              >
                                {p.isOutOfStock ? 'Mở bán' : 'Tạm ngưng'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteProduct(p.id);
                                  onNotify(`Đã xóa món "${p.name}" khỏi thực đơn.`);
                                }}
                                className="px-2.5 py-1 rounded-lg text-xs font-semibold text-error hover:bg-error-container/35 cursor-pointer"
                              >
                                Xóa
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* =================================================================
           * TAB 3: QUẢN LÝ NGƯỜI DÙNG & LỊCH SỬ MUA TỪNG KHÁCH
           * ================================================================= */}
          {activeTab === 'customers' && (
            <div className="space-y-5">
              <div className="bg-white border border-[#E4DDD0] rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[220px] max-w-sm">
                  <span className="material-symbols-outlined text-[18px] text-outline absolute left-3 top-1/2 -translate-y-1/2">
                    search
                  </span>
                  <input
                    type="text"
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    placeholder="Tìm tên, số điện thoại khách hàng..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#F7F4EE] border border-[#DFD7C8] text-xs sm:text-sm focus:outline-none focus:border-primary"
                  />
                </div>

                <div className="flex items-center gap-1 p-1 bg-[#F4EEE3] rounded-lg overflow-x-auto">
                  {(
                    [
                      { id: 'all', label: 'Tất cả khách' },
                      { id: 'returning', label: 'Quay lại (≥ 2 đơn)' },
                      { id: 'one_time', label: 'Mua 1 lần' },
                      { id: 'locked', label: 'Đang khóa' },
                    ] as const
                  ).map((seg) => (
                    <button
                      key={seg.id}
                      type="button"
                      onClick={() => setCustomerSegment(seg.id)}
                      className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer ${
                        customerSegment === seg.id
                          ? 'bg-white text-espresso shadow-xs'
                          : 'text-on-surface-variant hover:text-espresso'
                      }`}
                    >
                      {seg.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-white border border-[#E4DDD0] rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#EFE9DD] bg-[#FAF7F2] text-xs font-semibold text-on-surface-variant">
                        <th className="py-3 px-4">Khách hàng</th>
                        <th className="py-3 px-4">Hạng thành viên</th>
                        <th className="py-3 px-4 text-right">Số đơn</th>
                        <th className="py-3 px-4">Món hay đặt lại</th>
                        <th className="py-3 px-4 text-right">Tổng chi tiêu</th>
                        <th className="py-3 px-4 text-right">Điểm</th>
                        <th className="py-3 px-4">Trạng thái</th>
                        <th className="py-3 px-4 text-right">Quản lý</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0EAE0] text-sm">
                      {filteredCustomersList.map(
                        ({
                          record,
                          validOrders,
                          totalSpent,
                          isReturning,
                          reorderedItems,
                        }) => (
                          <tr key={record.id} className="hover:bg-[#FAF7F2]/80">
                            <td className="py-3 px-4">
                              <p className="font-semibold text-espresso">{record.name}</p>
                              <p className="font-mono-num text-xs text-on-surface-variant">
                                {record.phone} · {record.email}
                              </p>
                            </td>
                            <td className="py-3 px-4 text-xs text-on-surface-variant">
                              <p className="font-medium text-espresso">{record.tier}</p>
                              <p>
                                {isReturning
                                  ? `Khách quay lại (${validOrders} đơn)`
                                  : validOrders === 1
                                  ? 'Mua lần đầu'
                                  : 'Chưa phát sinh đơn'}
                              </p>
                            </td>
                            <td className="py-3 px-4 text-right font-mono-num font-bold text-espresso">
                              {validOrders}
                            </td>
                            <td className="py-3 px-4 text-xs text-on-surface-variant max-w-[220px] truncate">
                              {reorderedItems.length > 0
                                ? reorderedItems
                                    .map((ri) => `${ri.name} (×${ri.count})`)
                                    .join(', ')
                                : record.favoriteDrink}
                            </td>
                            <td className="py-3 px-4 text-right font-mono-num font-bold text-primary whitespace-nowrap">
                              {formatVnd(totalSpent)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono-num font-semibold text-espresso">
                              {record.points}
                            </td>
                            <td className="py-3 px-4 text-xs font-semibold whitespace-nowrap">
                              {record.status === 'active' ? (
                                <span className="text-[#16A34A]">Hoạt động</span>
                              ) : (
                                <span className="text-error">Tạm khóa</span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setInspectingCustomerPhone(record.phone)}
                                  className="px-2.5 py-1 rounded-lg border border-[#DFD7C8] text-xs font-semibold text-espresso hover:bg-[#F4EEE3] cursor-pointer"
                                >
                                  Lịch sử ({validOrders})
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onUpdateCustomer({
                                      ...record,
                                      points: record.points + 50,
                                    });
                                    onNotify(
                                      `Đã cộng +50 DAU Points cho khách ${record.name}.`
                                    );
                                  }}
                                  className="px-2.5 py-1 rounded-lg border border-[#DFD7C8] text-xs font-semibold text-primary hover:bg-[#E8EFE5] cursor-pointer"
                                >
                                  +50đ
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextStatus =
                                      record.status === 'active' ? 'locked' : 'active';
                                    onUpdateCustomer({ ...record, status: nextStatus });
                                    onNotify(
                                      nextStatus === 'locked'
                                        ? `Đã tạm khóa tài khoản ${record.name}.`
                                        : `Đã mở khóa tài khoản ${record.name}.`
                                    );
                                  }}
                                  className="px-2.5 py-1 rounded-lg text-xs font-semibold text-error hover:bg-error-container/35 cursor-pointer"
                                >
                                  {record.status === 'active' ? 'Khóa' : 'Mở khóa'}
                                </button>
                              </div>
                            </td>
                          </tr>
                        )
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* =================================================================
           * TAB 4: QUẢN LÝ ĐƠN HÀNG THEO KỲ LỌC
           * ================================================================= */}
          {activeTab === 'orders' && (
            <div className="space-y-5">
              <div className="bg-white border border-[#E4DDD0] rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[220px] max-w-sm">
                  <span className="material-symbols-outlined text-[18px] text-outline absolute left-3 top-1/2 -translate-y-1/2">
                    search
                  </span>
                  <input
                    type="text"
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                    placeholder="Tìm mã đơn (#DAU...), tên hoặc SĐT khách..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#F7F4EE] border border-[#DFD7C8] text-xs sm:text-sm focus:outline-none focus:border-primary"
                  />
                </div>

                <div className="flex items-center gap-1 p-1 bg-[#F4EEE3] rounded-lg">
                  {(
                    [
                      { id: 'all', label: 'Tất cả' },
                      { id: 'delivered', label: 'Thành công' },
                      { id: 'processing', label: 'Đang xử lý' },
                      { id: 'cancelled', label: 'Đã hủy' },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setOrderStatusFilter(st.id)}
                      className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer ${
                        orderStatusFilter === st.id
                          ? 'bg-white text-espresso shadow-xs'
                          : 'text-on-surface-variant hover:text-espresso'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-white border border-[#E4DDD0] rounded-2xl overflow-hidden">
                {filteredOrdersTable.length === 0 ? (
                  <div className="p-10 text-center text-sm text-on-surface-variant">
                    Không có đơn hàng nào khớp bộ lọc thời gian {PERIOD_LABELS[period]}.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[#EFE9DD] bg-[#FAF7F2] text-xs font-semibold text-on-surface-variant">
                          <th className="py-3 px-4">Mã đơn</th>
                          <th className="py-3 px-4">Thời gian</th>
                          <th className="py-3 px-4">Khách hàng</th>
                          <th className="py-3 px-4">Chi tiết món</th>
                          <th className="py-3 px-4 text-right">Tổng tiền</th>
                          <th className="py-3 px-4">Trạng thái</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F0EAE0] text-sm">
                        {filteredOrdersTable.map((order) => (
                          <tr key={order.id} className="hover:bg-[#FAF7F2]/80">
                            <td className="py-3 px-4 font-mono-num font-bold text-espresso whitespace-nowrap">
                              {order.id}
                            </td>
                            <td className="py-3 px-4 font-mono-num text-xs text-on-surface-variant whitespace-nowrap">
                              {order.date}
                            </td>
                            <td className="py-3 px-4">
                              <p className="font-semibold text-espresso">
                                {order.recipientName}
                              </p>
                              <p className="font-mono-num text-xs text-on-surface-variant">
                                {order.recipientPhone}
                              </p>
                            </td>
                            <td className="py-3 px-4 text-xs text-on-surface-variant max-w-xs">
                              {order.items
                                .map((it) => `${it.name} (×${it.quantity})`)
                                .join(', ')}
                            </td>
                            <td className="py-3 px-4 text-right font-mono-num font-bold text-primary whitespace-nowrap">
                              {formatVnd(order.total)}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <select
                                value={order.status}
                                onChange={(e) => {
                                  const next = e.target.value as OrderStatus;
                                  onUpdateOrderStatus(order.id, next);
                                  onNotify(`Đã cập nhật trạng thái đơn ${order.id}.`);
                                }}
                                className={`px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer focus:outline-none ${
                                  order.status === 'delivered'
                                    ? 'border-[#16A34A]/40 bg-[#f1fbf5] text-[#16A34A]'
                                    : order.status === 'processing'
                                    ? 'border-[#D97706]/40 bg-amber/10 text-[#9a6700]'
                                    : 'border-error/40 bg-error-container/30 text-error'
                                }`}
                              >
                                <option value="delivered">Đã giao thành công</option>
                                <option value="processing">Đang pha chế &amp; Giao</option>
                                <option value="cancelled">Đã hủy</option>
                              </select>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* =====================================================================
       * MODAL THÊM / SỬA MÓN (ADMIN)
       * ===================================================================== */}
      {productModalOpen && (
        <div className="fixed inset-0 z-50 bg-on-surface/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white rounded-2xl shadow-zen-lg border border-[#E4DDD0] overflow-hidden">
            <div className="px-6 py-4 border-b border-[#EFE9DD] flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-espresso">
                {editingProduct ? `Chỉnh sửa: ${editingProduct.name}` : 'Thêm món mới vào Thực đơn'}
              </h3>
              <button
                type="button"
                onClick={() => setProductModalOpen(false)}
                className="w-8 h-8 rounded-lg hover:bg-[#F4EEE3] flex items-center justify-center cursor-pointer"
                aria-label="Đóng"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            <form onSubmit={handleSaveProductForm} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1 sm:col-span-2">
                  <label className="block text-xs font-semibold text-espresso">
                    Tên món *
                  </label>
                  <input
                    type="text"
                    required
                    value={prodForm.name}
                    onChange={(e) => setProdForm((f) => ({ ...f, name: e.target.value }))}
                    placeholder="VD: Trà Oolong Mơ Vàng"
                    className="w-full px-3.5 py-2 rounded-xl bg-[#F7F4EE] border border-[#DFD7C8] text-sm focus:outline-none focus:border-primary"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-espresso">
                    Giá bán (VNĐ) *
                  </label>
                  <input
                    type="number"
                    min={1000}
                    step={1000}
                    required
                    value={prodForm.basePrice}
                    onChange={(e) =>
                      setProdForm((f) => ({ ...f, basePrice: e.target.value }))
                    }
                    className="w-full px-3.5 py-2 rounded-xl bg-[#F7F4EE] border border-[#DFD7C8] text-sm font-mono-num focus:outline-none focus:border-primary"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-espresso">
                    Danh mục chính
                  </label>
                  <select
                    value={prodForm.category}
                    onChange={(e) => {
                      const cat = e.target.value as ProductCategory;
                      setProdForm((f) => ({
                        ...f,
                        category: cat,
                        subCategory: SUBCATEGORY_BY_CATEGORY[cat][0],
                      }));
                    }}
                    className="w-full px-3.5 py-2 rounded-xl bg-[#F7F4EE] border border-[#DFD7C8] text-sm focus:outline-none cursor-pointer"
                  >
                    <option value="drinks">Trà &amp; Đồ uống</option>
                    <option value="pastries">Bánh ngọt</option>
                    <option value="tea-gifts">Trà khô &amp; Quà tặng</option>
                    <option value="accessories">Phụ kiện</option>
                  </select>
                </div>

                <div className="space-y-1 sm:col-span-2">
                  <label className="block text-xs font-semibold text-espresso">
                    Nhóm món (áp dụng bộ gợi ý tùy chọn tương ứng)
                  </label>
                  <select
                    value={prodForm.subCategory}
                    onChange={(e) =>
                      setProdForm((f) => ({ ...f, subCategory: e.target.value }))
                    }
                    className="w-full px-3.5 py-2 rounded-xl bg-[#F7F4EE] border border-[#DFD7C8] text-sm focus:outline-none cursor-pointer"
                  >
                    {SUBCATEGORY_BY_CATEGORY[prodForm.category].map((sub) => (
                      <option key={sub} value={sub}>
                        {sub}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1 sm:col-span-2">
                  <label className="block text-xs font-semibold text-espresso">
                    Mô tả ngắn
                  </label>
                  <input
                    type="text"
                    value={prodForm.shortDesc}
                    onChange={(e) =>
                      setProdForm((f) => ({ ...f, shortDesc: e.target.value }))
                    }
                    placeholder="Hương vị đặc trưng ngắn gọn..."
                    className="w-full px-3.5 py-2 rounded-xl bg-[#F7F4EE] border border-[#DFD7C8] text-sm focus:outline-none focus:border-primary"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-espresso">
                    Thành phần
                  </label>
                  <input
                    type="text"
                    value={prodForm.ingredients}
                    onChange={(e) =>
                      setProdForm((f) => ({ ...f, ingredients: e.target.value }))
                    }
                    placeholder="Trà Oolong, trái cây..."
                    className="w-full px-3.5 py-2 rounded-xl bg-[#F7F4EE] border border-[#DFD7C8] text-sm focus:outline-none focus:border-primary"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-espresso">
                    Nguồn gốc
                  </label>
                  <input
                    type="text"
                    value={prodForm.origin}
                    onChange={(e) =>
                      setProdForm((f) => ({ ...f, origin: e.target.value }))
                    }
                    placeholder="Bảo Lộc, Đà Lạt..."
                    className="w-full px-3.5 py-2 rounded-xl bg-[#F7F4EE] border border-[#DFD7C8] text-sm focus:outline-none focus:border-primary"
                  />
                </div>

                <div className="space-y-1 sm:col-span-2">
                  <label className="block text-xs font-semibold text-espresso">
                    URL Hình ảnh
                  </label>
                  <input
                    type="url"
                    value={prodForm.image}
                    onChange={(e) =>
                      setProdForm((f) => ({ ...f, image: e.target.value }))
                    }
                    className="w-full px-3.5 py-2 rounded-xl bg-[#F7F4EE] border border-[#DFD7C8] text-xs font-mono-num focus:outline-none focus:border-primary"
                  />
                </div>

                <div className="sm:col-span-2 flex items-center gap-6 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-espresso cursor-pointer">
                    <input
                      type="checkbox"
                      checked={prodForm.isBestSeller}
                      onChange={(e) =>
                        setProdForm((f) => ({ ...f, isBestSeller: e.target.checked }))
                      }
                      className="w-4 h-4 accent-[#2C4C35]"
                    />
                    <span>Đánh dấu Bán chạy nhất</span>
                  </label>

                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-espresso cursor-pointer">
                    <input
                      type="checkbox"
                      checked={prodForm.isNewArrival}
                      onChange={(e) =>
                        setProdForm((f) => ({ ...f, isNewArrival: e.target.checked }))
                      }
                      className="w-4 h-4 accent-[#2C4C35]"
                    />
                    <span>Đánh dấu Món mới</span>
                  </label>
                </div>
              </div>

              <div className="pt-3 border-t border-[#EFE9DD] flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setProductModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#DFD7C8] text-xs font-semibold text-espresso cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#2C4C35] hover:bg-[#1f3726] text-white text-xs font-semibold cursor-pointer"
                >
                  {editingProduct ? 'Lưu thay đổi' : 'Tạo món mới'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =====================================================================
       * MODAL XEM CHI TIẾT LỊCH SỬ MUA TỪNG KHÁCH HÀNG
       * ===================================================================== */}
      {inspectingCustomerPhone && (
        <div className="fixed inset-0 z-50 bg-on-surface/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-white rounded-2xl shadow-zen-lg border border-[#E4DDD0] overflow-hidden">
            <div className="px-6 py-4 border-b border-[#EFE9DD] flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-bold text-espresso">
                  Lịch sử mua hàng của khách ({inspectingCustomerPhone})
                </h3>
                <p className="text-xs text-on-surface-variant">
                  Dùng để xác định tỷ lệ khách quay lại và các món khách thường đặt lại
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectingCustomerPhone(null)}
                className="w-8 h-8 rounded-lg hover:bg-[#F4EEE3] flex items-center justify-center cursor-pointer"
                aria-label="Đóng"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            <div className="p-6 max-h-[70vh] overflow-y-auto space-y-3">
              {inspectedCustomerOrders.length === 0 ? (
                <p className="text-sm text-on-surface-variant text-center py-6">
                  Khách hàng này chưa có đơn hàng nào được ghi nhận.
                </p>
              ) : (
                inspectedCustomerOrders.map((ord) => (
                  <div
                    key={ord.id}
                    className="p-4 rounded-xl border border-[#EFE9DD] bg-[#FAF7F2] space-y-2"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono-num font-bold text-espresso">
                        {ord.id} · {ord.date}
                      </span>
                      <span className="font-semibold text-primary">
                        {ord.statusLabel}
                      </span>
                    </div>
                    <div className="text-xs text-on-surface-variant space-y-0.5">
                      {ord.items.map((it, i) => (
                        <p key={`${ord.id}-${i}`}>
                          • <strong className="text-espresso">{it.name}</strong> ×{it.quantity} —{' '}
                          <span className="font-mono-num">
                            {formatVnd(it.unitPrice * it.quantity)}
                          </span>
                        </p>
                      ))}
                    </div>
                    <div className="pt-1 border-t border-[#E4DDD0] flex items-center justify-between text-xs">
                      <span className="text-on-surface-variant">{ord.paymentMethod}</span>
                      <span className="font-mono-num font-bold text-espresso">
                        Tổng: {formatVnd(ord.total)}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
