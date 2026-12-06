import React, { useCallback, useMemo, useState, useEffect } from 'react';
import {
  AlgorithmSettings,
  AppNotification,
  CustomerSegmentType,
  FlavorProfile,
  InteractionEvent,
  InteractionSource,
  ManagedCustomerRecord,
  Order,
  OrderStatus,
  Product,
  ProductAttributes,
  ProductCategory,
  ScreenRoute,
  UserProfile,
  ViolationLog,
} from '../types';
import {
  AnalyticsPeriodFilter,
  computeAdminAnalytics,
  filterOrdersByPeriod,
  normalizePhoneDigits,
} from '../data/adminConfig';
import { formatVnd, INITIAL_USER_PROFILE, PRODUCTS as DEFAULT_PRODUCTS } from '../data/dauData';
import {
  AnalyticsWindowPeriod,
  classifyCustomerSegment,
  computeRecommendationAnalytics,
  DEFAULT_ALGORITHM_SETTINGS,
  FLAVOR_PROFILES,
  getProductAttributes,
  rankProductsForUser,
  UserSegmentAnalyticsFilter,
} from '../utils/recommendationEngine';
import { SafeImage } from '../components/SafeImage';
import { StatusTimeline } from '../components/StatusTimeline';
import { ORDER_STATUS_META } from '../utils/orderStatus';
import { ABTestingDashboard } from '../components/admin/ABTestingDashboard';
import { ReportViolationModal } from '../components/ReportViolationModal';
import { NotificationCenter } from '../components/NotificationCenter';

type AdminTab =
  | 'overview'
  | 'recommend_analytics'
  | 'ab_testing'
  | 'algorithm'
  | 'products'
  | 'customers'
  | 'orders';
type ProductRankBy = 'revenue' | 'quantity' | 'reorder';

interface AdminPageProps {
  user: UserProfile;
  adminToken?: string | null;
  onAdminAuthenticated?: (
    user: { id: string; name: string; phone: string; role: 'staff' | 'admin' },
    token: string
  ) => void;
  onClearAdminToken?: () => void;
  products: Product[];
  allOrders: Order[];
  customers: ManagedCustomerRecord[];
  algorithmSettings?: AlgorithmSettings;
  interactions?: InteractionEvent[];
  onUpdateAlgorithmSettings?: (next: AlgorithmSettings) => void;
  onAddProduct: (product: Product) => void;
  onUpdateProduct: (product: Product) => void;
  onDeleteProduct: (productId: string) => void;
  onUpdateOrderStatus?: (orderId: string, status: OrderStatus) => void;
  onUpdateCustomer: (customer: ManagedCustomerRecord) => void;
  onNavigate: (route: ScreenRoute) => void;
  onSignOut: () => void;
  onNotify: (msg: string) => void;
  notifications?: AppNotification[];
  unreadNotificationCount?: number;
  notificationsLoading?: boolean;
  onMarkNotificationRead?: (id: number | string) => void;
  onMarkAllNotificationsRead?: () => void;
  onClickNotification?: (notif: AppNotification) => void;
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

function getOrderStageElapsedMinutes(order: Order, now: number): number | null {
  const stageTime = [...(order.timeline || [])]
    .reverse()
    .find((entry) => entry.status === order.status && !entry.systemAlert)?.time;
  const stageTimeMs = stageTime ? Date.parse(stageTime) : Number.NaN;
  return Number.isFinite(stageTimeMs)
    ? Math.max(0, Math.floor((now - stageTimeMs) / 60000))
    : null;
}

function getTodayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const AdminPage: React.FC<AdminPageProps> = ({
  user,
  adminToken = null,
  onAdminAuthenticated,
  onClearAdminToken,
  products,
  allOrders,
  customers,
  algorithmSettings = DEFAULT_ALGORITHM_SETTINGS,
  interactions = [],
  onUpdateAlgorithmSettings,
  onAddProduct,
  onUpdateProduct,
  onDeleteProduct,
  onUpdateOrderStatus,
  onUpdateCustomer,
  onNavigate,
  onSignOut,
  onNotify,
  notifications = [],
  unreadNotificationCount = 0,
  notificationsLoading = false,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onClickNotification,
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
  const [recPeriod, setRecPeriod] = useState<AnalyticsWindowPeriod>('all');
  const [recModuleFilter, setRecModuleFilter] = useState<'all' | InteractionSource>('all');
  const [recSegmentFilter, setRecSegmentFilter] = useState<UserSegmentAnalyticsFilter>('all');

  // Algorithm Draft State
  const [algoDraft, setAlgoDraft] = useState<AlgorithmSettings>(algorithmSettings);
  const [simCustomerPhone, setSimCustomerPhone] = useState<string>(
    customers[0]?.phone || '0908123456'
  );

  useEffect(() => {
    setAlgoDraft(algorithmSettings);
  }, [algorithmSettings]);

  // Product Management State
  const [productSearch, setProductSearch] = useState('');
  const [productCatTab, setProductCatTab] = useState<'all' | ProductCategory>('all');
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [attrError, setAttrError] = useState<string | null>(null);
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
    strength: '' | 1 | 2 | 3 | 4 | 5;
    sweetness: '' | 1 | 2 | 3 | 4 | 5;
    flavorProfile: '' | FlavorProfile;
    hasCaffeine: '' | 'yes' | 'no';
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
    strength: 3,
    sweetness: 2,
    flavorProfile: 'Trái cây',
    hasCaffeine: 'yes',
  });

  // Customer Management State
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerSegment, setCustomerSegment] = useState<
    'all' | CustomerSegmentType | 'warning' | 'locked'
  >('all');
  const [inspectingCustomerPhone, setInspectingCustomerPhone] = useState<string | null>(
    null
  );
  const [serverCustomersById, setServerCustomersById] = useState<
    Record<string, ManagedCustomerRecord>
  >({});
  const [unlockingUserId, setUnlockingUserId] = useState<string | null>(null);
  const [inspectedViolations, setInspectedViolations] = useState<{
    loading: boolean;
    logs: ViolationLog[];
  }>({ loading: false, logs: [] });

  // Order Management State
  const [orderStatusFilter, setOrderStatusFilter] = useState<
    'all' | 'pending' | 'preparing_group' | 'delivery_group' | 'completed_group' | 'cancelled'
  >('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [inspectingOrder, setInspectingOrder] = useState<Order | null>(null);
  const [violationTargetOrder, setViolationTargetOrder] = useState<Order | null>(null);
  const [reportedOrderIds, setReportedOrderIds] = useState<Record<string, boolean>>({});
  const [incidentOrders, setIncidentOrders] = useState<Order[]>([]);
  const [incidentError, setIncidentError] = useState<string | null>(null);
  const [incidentClock, setIncidentClock] = useState(() => Date.now());

  const fetchServerCustomers = useCallback(async () => {
    if (!adminToken) return;
    try {
      const res = await fetch('/api/admin/customers', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.customers)) {
        const nextMap: Record<string, ManagedCustomerRecord> = {};
        for (const c of data.customers as ManagedCustomerRecord[]) {
          if (c?.id) nextMap[c.id] = c;
        }
        setServerCustomersById(nextMap);
      }
    } catch {
      // ignore temporary network issues
    }
  }, [adminToken]);

  const fetchServerOrdersMeta = useCallback(async () => {
    if (!adminToken) return;
    try {
      const res = await fetch('/api/admin/orders', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.orders)) {
        const nextReported: Record<string, boolean> = {};
        for (const ord of data.orders as Array<Order & { violationReported?: boolean }>) {
          if (ord.violationReported) {
            nextReported[ord.id] = true;
          }
        }
        setReportedOrderIds(nextReported);
      }
    } catch {
      // ignore
    }
  }, [adminToken]);

  const fetchOrderIncidents = useCallback(async () => {
    if (!adminToken) {
      setIncidentOrders([]);
      return;
    }

    try {
      const res = await fetch('/api/admin/orders/incidents', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.status === 401 || res.status === 403) {
        onClearAdminToken?.();
        setIncidentError('Phiên quản trị đã hết hạn. Vui lòng đăng nhập lại.');
        return;
      }
      if (!res.ok) throw new Error('Không thể tải danh sách đơn hàng đang gặp sự cố.');
      const data = await res.json();
      setIncidentOrders(Array.isArray(data.incidents) ? data.incidents as Order[] : []);
      setIncidentError(null);
    } catch (error) {
      setIncidentError(
        error instanceof Error ? error.message : 'Lỗi kết nối khi tải danh sách sự cố.'
      );
    }
  }, [adminToken, onClearAdminToken]);

  useEffect(() => {
    void fetchOrderIncidents();
    void fetchServerCustomers();
    void fetchServerOrdersMeta();
    const timer = window.setInterval(() => {
      setIncidentClock(Date.now());
      void fetchOrderIncidents();
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [fetchOrderIncidents, fetchServerCustomers, fetchServerOrdersMeta]);

  useEffect(() => {
    if (activeTab === 'customers') {
      void fetchServerCustomers();
    } else if (activeTab === 'orders') {
      void fetchServerOrdersMeta();
    }
  }, [activeTab, fetchServerCustomers, fetchServerOrdersMeta]);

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

  const recAnalytics = useMemo(
    () =>
      computeRecommendationAnalytics(interactions, products, {
        period: recPeriod,
        module: recModuleFilter,
        segment: recSegmentFilter,
        orders: allOrders,
        customers,
      }),
    [interactions, products, recPeriod, recModuleFilter, recSegmentFilter, allOrders, customers]
  );

  // Danh sách khách hàng tổng hợp (kết hợp khách đã quản lý + dữ liệu tín nhiệm từ server + khách phát sinh từ đơn hàng mới)
  const mergedCustomers = useMemo(() => {
    const map = new Map<string, ManagedCustomerRecord>();
    for (const c of customers) {
      const serverMatch = serverCustomersById[c.id];
      map.set(normalizePhoneDigits(c.phone), serverMatch ? { ...c, ...serverMatch } : c);
    }
    for (const sc of Object.values(serverCustomersById)) {
      const key = normalizePhoneDigits(sc.phone);
      const existing = map.get(key);
      map.set(key, existing ? { ...existing, ...sc } : sc);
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
          violationCount: 0,
          accountStatus: 'active',
          joinedDate: summary.lastOrderDate.split('-').pop()?.trim() || 'Hôm nay',
          favoriteDrink: summary.reorderedItems[0]?.name || 'Đang cập nhật',
          tasteTags: ['#ÍtĐường', '#TràTráiCây'],
        });
      }
    }
    return Array.from(map.values()).map((c) => {
      const phoneKey = normalizePhoneDigits(c.phone);
      const summary = analytics.customerSummaries[phoneKey];
      const validOrders = summary?.validOrders ?? 0;
      const lastOrderDate = summary?.lastOrderDate ?? c.joinedDate;
      const segInfo = classifyCustomerSegment(c, validOrders, lastOrderDate);
      return {
        record: c,
        validOrders,
        totalOrders: summary?.totalOrders ?? 0,
        totalSpent: summary?.totalSpent ?? 0,
        isReturning: summary?.isReturning ?? false,
        reorderedItems: summary?.reorderedItems ?? [],
        lastOrderDate,
        segment: segInfo.segment,
        segmentLabel: segInfo.label,
      };
    });
  }, [customers, serverCustomersById, analytics.customerSummaries]);

  const handleUnlockCustomerAccount = useCallback(
    async (record: ManagedCustomerRecord) => {
      if (!adminToken) {
        onNotify('Vui lòng đăng nhập quyền Quản trị viên để mở khóa tài khoản.');
        return;
      }
      setUnlockingUserId(record.id);
      try {
        const res = await fetch(
          `/api/admin/users/${encodeURIComponent(record.id)}/unlock`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${adminToken}`,
            },
          }
        );
        const data = await res.json();
        if (!res.ok || !data.user) {
          onNotify(data.error || 'Không thể mở khóa tài khoản khách hàng.');
          return;
        }
        const unlocked = data.user as ManagedCustomerRecord;
        setServerCustomersById((prev) => ({ ...prev, [unlocked.id]: unlocked }));
        onUpdateCustomer(unlocked);
        onNotify(data.message || `Đã mở khóa tài khoản ${unlocked.name}.`);
      } catch {
        onNotify('Không thể kết nối máy chủ để mở khóa tài khoản.');
      } finally {
        setUnlockingUserId(null);
      }
    },
    [adminToken, onNotify, onUpdateCustomer]
  );

  useEffect(() => {
    if (!inspectingCustomerPhone || !adminToken) {
      setInspectedViolations({ loading: false, logs: [] });
      return;
    }
    const matched = mergedCustomers.find(
      (c) =>
        normalizePhoneDigits(c.record.phone) ===
        normalizePhoneDigits(inspectingCustomerPhone)
    );
    if (!matched) return;
    setInspectedViolations({ loading: true, logs: [] });
    fetch(`/api/admin/users/${encodeURIComponent(matched.record.id)}/violations`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        setInspectedViolations({
          loading: false,
          logs: Array.isArray(data?.violations) ? (data.violations as ViolationLog[]) : [],
        });
      })
      .catch(() => setInspectedViolations({ loading: false, logs: [] }));
  }, [inspectingCustomerPhone, adminToken, mergedCustomers]);

  const filteredCustomersList = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    return mergedCustomers
      .filter(({ record, segment }) => {
        const effectiveAccountStatus =
          record.accountStatus || (record.status === 'locked' ? 'suspended' : 'active');
        if (customerSegment === 'locked' && effectiveAccountStatus !== 'suspended') {
          return false;
        }
        if (customerSegment === 'warning' && effectiveAccountStatus !== 'warning') {
          return false;
        }
        if (
          customerSegment !== 'all' &&
          customerSegment !== 'locked' &&
          customerSegment !== 'warning' &&
          segment !== customerSegment
        ) {
          return false;
        }
        if (q) {
          return (
            record.name.toLowerCase().includes(q) ||
            record.phone.includes(q) ||
            record.email.toLowerCase().includes(q) ||
            (record.tasteTags || []).join(' ').toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => b.totalSpent - a.totalSpent || b.validOrders - a.validOrders);
  }, [mergedCustomers, customerSearch, customerSegment]);

  // Simulator: preview ranking for chosen customer
  const simulatedTopProducts = useMemo(() => {
    const targetCus = mergedCustomers.find(
      (c) => normalizePhoneDigits(c.record.phone) === normalizePhoneDigits(simCustomerPhone)
    );
    const resolvedId = targetCus?.record.id || 'cus-sim';
    const simUser: UserProfile = {
      ...INITIAL_USER_PROFILE,
      id: resolvedId,
      isSignedIn: true,
      name: targetCus?.record.name || 'Khách mẫu',
      phone: targetCus?.record.phone || simCustomerPhone,
      tasteTags: targetCus?.record.tasteTags || ['#ÍtĐường', '#TràTráiCây'],
      tastePreferences: targetCus?.record.tastePreferences,
    };
    const cusOrders = allOrders.filter(
      (o) =>
        (o.userId && o.userId === resolvedId) ||
        normalizePhoneDigits(o.recipientPhone) === normalizePhoneDigits(simUser.phone)
    );
    return rankProductsForUser(
      products.filter((p) => !p.isOutOfStock),
      simUser,
      cusOrders,
      allOrders,
      algoDraft,
      interactions
    ).slice(0, 5);
  }, [mergedCustomers, simCustomerPhone, allOrders, products, algoDraft, interactions]);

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
      if (orderStatusFilter === 'pending' && o.status !== 'pending') return false;
      if (
        orderStatusFilter === 'preparing_group' &&
        o.status !== 'confirmed' &&
        o.status !== 'preparing'
      ) {
        return false;
      }
      if (
        orderStatusFilter === 'delivery_group' &&
        o.status !== 'ready' &&
        o.status !== 'delivering' &&
        o.status !== 'arrived'
      ) {
        return false;
      }
      if (
        orderStatusFilter === 'completed_group' &&
        o.status !== 'completed' &&
        o.status !== 'delivered'
      ) {
        return false;
      }
      if (orderStatusFilter === 'cancelled' && o.status !== 'cancelled') return false;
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
    setAttrError(null);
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
      strength: '',
      sweetness: '',
      flavorProfile: '',
      hasCaffeine: '',
    });
    setProductModalOpen(true);
  };

  const openEditProductModal = (p: Product) => {
    const attr = getProductAttributes(p);
    setEditingProduct(p);
    setAttrError(null);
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
      strength: attr.strength,
      sweetness: attr.sweetness,
      flavorProfile: attr.flavorProfile,
      hasCaffeine: attr.hasCaffeine ? 'yes' : 'no',
    });
    setProductModalOpen(true);
  };

  const handleSaveProductForm = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = prodForm.name.trim();
    const numericPrice = Math.max(1000, Number(prodForm.basePrice) || 50000);
    if (trimmedName.length < 2) {
      setAttrError('Vui lòng nhập tên món hợp lệ (tối thiểu 2 ký tự).');
      return;
    }

    if (
      prodForm.strength === '' ||
      prodForm.sweetness === '' ||
      prodForm.flavorProfile === '' ||
      prodForm.hasCaffeine === ''
    ) {
      setAttrError(
        'Bắt buộc gán đầy đủ Thuộc tính Sản phẩm (Độ đậm, Độ ngọt, Hương vị, Caffeine) để thuật toán Cosine Similarity tính điểm tương đồng.'
      );
      return;
    }

    setAttrError(null);
    const attributes: ProductAttributes = {
      strength: prodForm.strength,
      sweetness: prodForm.sweetness,
      flavorProfile: prodForm.flavorProfile,
      hasCaffeine: prodForm.hasCaffeine === 'yes',
    };

    const slug = trimmedName
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');

    const numericSourness = (attributes.flavorProfile === 'Trái cây' ? 4 : 2) as 1 | 2 | 3 | 4 | 5;
    const numericCreaminess = (
      attributes.flavorProfile === 'Sữa hạt' || attributes.flavorProfile === 'Bánh ngọt'
        ? 4
        : 2
    ) as 1 | 2 | 3 | 4 | 5;
    const derivedMilkType =
      attributes.flavorProfile === 'Sữa hạt'
        ? ('plant' as const)
        : prodForm.subCategory.toLowerCase().includes('latte') ||
          prodForm.subCategory.toLowerCase().includes('sữa')
        ? ('dairy' as const)
        : ('none' as const);
    const derivedFlavorTags = Array.from(
      new Set([prodForm.subCategory, attributes.flavorProfile])
    );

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
        caffeineLevel: attributes.hasCaffeine
          ? attributes.strength >= 4
            ? 'high'
            : 'medium'
          : 'none',
        caffeineScore: attributes.strength,
        sweetnessLevel: attributes.sweetness,
        sournessLevel: numericSourness,
        creaminessLevel: numericCreaminess,
        milkType: derivedMilkType,
        flavorTags: derivedFlavorTags,
        attributes,
      };
      onUpdateProduct(updated);
      onNotify(`Đã cập nhật món "${trimmedName}" và vector thuộc tính Content-based.`);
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
        tags: [
          prodForm.subCategory,
          attributes.flavorProfile,
          attributes.hasCaffeine ? 'Có Caffeine' : 'Không Caffeine',
          ...(prodForm.isBestSeller ? ['Best Seller'] : []),
        ],
        subCategory: prodForm.subCategory,
        subCategories: [
          prodForm.subCategory,
          ...(prodForm.isBestSeller ? ['Best Seller'] : []),
        ],
        caffeineLevel: attributes.hasCaffeine
          ? attributes.strength >= 4
            ? 'high'
            : 'medium'
          : 'none',
        caffeineScore: attributes.strength,
        sweetnessLevel: attributes.sweetness,
        sournessLevel: numericSourness,
        creaminessLevel: numericCreaminess,
        milkType: derivedMilkType,
        flavorTags: derivedFlavorTags,
        attributes,
        isBestSeller: prodForm.isBestSeller,
        isNewArrival: prodForm.isNewArrival,
        ingredients: prodForm.ingredients.trim() || undefined,
        origin: prodForm.origin.trim() || undefined,
      };
      onAddProduct(created);
      onNotify(`Đã thêm món "${trimmedName}" kèm tag thuộc tính Cosine Similarity!`);
    }

    setProductModalOpen(false);
  };

  const tabItems: { id: AdminTab; label: string; icon: string }[] = [
    { id: 'overview', label: 'Thống kê doanh thu', icon: 'analytics' },
    { id: 'recommend_analytics', label: 'Thống kê Gợi ý', icon: 'query_stats' },
    { id: 'ab_testing', label: 'A/B Testing', icon: 'science' },
    { id: 'algorithm', label: 'Cấu hình Thuật toán', icon: 'tune' },
    { id: 'products', label: 'Món & Thuộc tính', icon: 'restaurant_menu' },
    { id: 'customers', label: 'Người dùng & Gu', icon: 'group' },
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

              <div className="flex items-center gap-2">
                {onMarkNotificationRead && onMarkAllNotificationsRead && (
                  <NotificationCenter
                    notifications={notifications}
                    unreadCount={unreadNotificationCount}
                    loading={notificationsLoading}
                    userRole="admin"
                    onMarkAsRead={onMarkNotificationRead}
                    onMarkAllAsRead={onMarkAllNotificationsRead}
                    onNotificationClick={onClickNotification}
                  />
                )}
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
              <section className="rounded-2xl border border-[#F5B5B0] bg-white p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-lg font-bold text-[#9E2A2B]">
                      Đơn hàng đang gặp sự cố
                    </h2>
                    <p className="text-xs text-on-surface-variant mt-1">
                      Đơn đang trễ hoặc vừa bị hệ thống tự động hủy trong 24 giờ qua.
                    </p>
                  </div>
                  <span className="rounded-full bg-[#FDECEC] px-3 py-1 text-xs font-bold text-[#9E2A2B]">
                    {incidentOrders.length} đơn
                  </span>
                </div>
                {incidentError && (
                  <p className="text-xs text-[#9E2A2B]" role="alert">{incidentError}</p>
                )}
                {incidentOrders.length === 0 ? (
                  <p className="rounded-xl bg-[#FAF7F2] px-4 py-3 text-sm text-on-surface-variant">
                    Hiện không có đơn hàng nào cần can thiệp.
                  </p>
                ) : (
                  <div className="divide-y divide-[#EFE9DD]">
                    {incidentOrders.map((incident) => {
                      const statusMeta = ORDER_STATUS_META[incident.status] || ORDER_STATUS_META.pending;
                      const elapsedMinutes = getOrderStageElapsedMinutes(incident, incidentClock);
                      return (
                        <button
                          key={incident.id}
                          type="button"
                          onClick={() => setInspectingOrder(incident)}
                          className="w-full flex flex-wrap items-center justify-between gap-3 py-3 text-left hover:bg-[#FAF7F2] cursor-pointer"
                        >
                          <span className="min-w-[220px] flex-1">
                            <span className="block font-mono-num font-bold text-espresso">
                              {incident.id} · {incident.recipientName}
                            </span>
                            <span className="block text-xs text-on-surface-variant mt-1">
                              {incident.staffName || incident.staffId || 'Chưa phân công nhân viên'}
                              {elapsedMinutes !== null && ` · ${elapsedMinutes} phút ở trạng thái này`}
                            </span>
                            {incident.status === 'cancelled' && incident.cancelReason && (
                              <span className="block text-xs text-[#9E2A2B] mt-1">
                                {incident.cancelReason}
                              </span>
                            )}
                          </span>
                          <span className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${statusMeta.badgeClass}`}>
                            {incident.isDelayed ? 'Trễ · ' : ''}{statusMeta.label}
                          </span>
                          <span className="text-xs font-semibold text-[#2C4C35]">Xem chi tiết →</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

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
           * TAB: THỐNG KÊ GỢI Ý (RECOMMENDATION ANALYTICS)
           * ================================================================= */}
          {activeTab === 'recommend_analytics' && (
            <div className="space-y-6">
              {/* Bộ lọc Thời gian, Tệp khách & Module cho Thống kê Gợi ý */}
              <div className="bg-white border border-[#E4DDD0] rounded-2xl p-4 sm:px-5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-semibold text-on-surface-variant mr-1">
                    Khoảng thời gian:
                  </span>
                  {(
                    [
                      { id: '7d', label: '7 ngày qua' },
                      { id: '30d', label: '30 ngày qua' },
                      { id: 'all', label: 'Toàn thời gian' },
                    ] as { id: AnalyticsWindowPeriod; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setRecPeriod(opt.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        recPeriod === opt.id
                          ? 'bg-[#2C4C35] text-white'
                          : 'bg-[#F4EEE3] text-espresso hover:bg-[#EAE1D2]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-2">
                    <label
                      htmlFor="rec-segment-filter"
                      className="text-xs font-medium text-on-surface-variant whitespace-nowrap"
                    >
                      Tệp khách hàng:
                    </label>
                    <select
                      id="rec-segment-filter"
                      value={recSegmentFilter}
                      onChange={(e) =>
                        setRecSegmentFilter(e.target.value as UserSegmentAnalyticsFilter)
                      }
                      className="px-3 py-1.5 rounded-lg bg-[#F7F4EE] border border-[#DFD7C8] text-xs font-semibold text-espresso focus:outline-none cursor-pointer"
                    >
                      <option value="all">Tất cả tệp khách</option>
                      <option value="guest">Khách vãng lai (Guest)</option>
                      <option value="new_user">User mới (≤ 1 đơn)</option>
                      <option value="returning_user">User cũ / Trung thành (≥ 2 đơn)</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-2">
                    <label
                      htmlFor="rec-module-filter"
                      className="text-xs font-medium text-on-surface-variant whitespace-nowrap"
                    >
                      Module:
                    </label>
                    <select
                      id="rec-module-filter"
                      value={recModuleFilter}
                      onChange={(e) =>
                        setRecModuleFilter(e.target.value as 'all' | InteractionSource)
                      }
                      className="px-3 py-1.5 rounded-lg bg-[#F7F4EE] border border-[#DFD7C8] text-xs font-semibold text-espresso focus:outline-none cursor-pointer"
                    >
                      <option value="all">Tất cả module</option>
                      <option value="home_recommend">Trang chủ (Gợi ý theo Gu)</option>
                      <option value="detail">Trang chi tiết (Món tương tự)</option>
                      <option value="side_cart">Side-cart (Cross-sell)</option>
                      <option value="menu">Thực đơn (Xếp hạng thông minh)</option>
                      <option value="for_you">Dành riêng cho bạn</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* 4 KPI Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <div className="bg-white border border-[#E4DDD0] rounded-2xl p-5 space-y-2">
                  <p className="text-xs font-medium text-on-surface-variant">
                    CTR (Click-Through Rate)
                  </p>
                  <p className="font-mono-num text-2xl sm:text-3xl font-bold text-[#2C4C35]">
                    {recAnalytics.ctrPct}%
                  </p>
                  <p className="text-xs text-on-surface-variant font-mono-num">
                    {recAnalytics.recommendedClicks} click / {recAnalytics.recommendedViews} lượt hiển thị
                  </p>
                </div>

                <div className="bg-white border border-[#E4DDD0] rounded-2xl p-5 space-y-2">
                  <p className="text-xs font-medium text-on-surface-variant">
                    Conversion Rate (Mua từ gợi ý)
                  </p>
                  <p className="font-mono-num text-2xl sm:text-3xl font-bold text-[#16A34A]">
                    {recAnalytics.conversionPct}%
                  </p>
                  <p className="text-xs text-on-surface-variant font-mono-num">
                    {recAnalytics.recommendedPurchases} đơn mua / {recAnalytics.recommendedClicks} click
                  </p>
                </div>

                <div className="bg-white border border-[#E4DDD0] rounded-2xl p-5 space-y-2">
                  <p className="text-xs font-medium text-on-surface-variant">
                    Doanh thu từ món gợi ý
                  </p>
                  <p className="font-mono-num text-2xl sm:text-3xl font-bold text-espresso">
                    {formatVnd(recAnalytics.recommendedRevenue)}
                  </p>
                  <p className="text-xs text-on-surface-variant font-mono-num">
                    {recAnalytics.recommendedAdds} lượt thêm giỏ từ module gợi ý
                  </p>
                </div>

                <div className="bg-white border border-[#E4DDD0] rounded-2xl p-5 space-y-2">
                  <p className="text-xs font-medium text-on-surface-variant">
                    Tổng bản ghi Tracking (`interactions`)
                  </p>
                  <p className="font-mono-num text-2xl sm:text-3xl font-bold text-espresso">
                    {recAnalytics.totalInteractions}
                  </p>
                  <p className="text-xs text-on-surface-variant">
                    view · click · add_to_cart · purchase
                  </p>
                </div>
              </div>

              {/* Phễu chuyển đổi Gợi ý */}
              <div className="bg-white border border-[#E4DDD0] rounded-2xl p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-lg font-bold text-espresso">
                      Phễu chuyển đổi hành vi Gợi ý (Tracking Funnel)
                    </h2>
                    <p className="text-xs text-on-surface-variant">
                      Tổng hợp từ bảng interactions được ghi nhận theo thời gian thực qua POST /api/interactions
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  {[
                    {
                      label: '1. Hiển thị gợi ý (view)',
                      value: recAnalytics.recommendedViews,
                      pct: 100,
                      barColor: 'bg-[#CBD5C7]',
                    },
                    {
                      label: '2. Nhấp xem món (click)',
                      value: recAnalytics.recommendedClicks,
                      pct: recAnalytics.ctrPct,
                      barColor: 'bg-[#7FA882]',
                    },
                    {
                      label: '3. Thêm giỏ (add_to_cart)',
                      value: recAnalytics.recommendedAdds,
                      pct:
                        recAnalytics.recommendedViews > 0
                          ? Math.round(
                              (recAnalytics.recommendedAdds / recAnalytics.recommendedViews) *
                                1000
                            ) / 10
                          : 0,
                      barColor: 'bg-[#4E7B57]',
                    },
                    {
                      label: '4. Thanh toán (purchase)',
                      value: recAnalytics.recommendedPurchases,
                      pct:
                        recAnalytics.recommendedViews > 0
                          ? Math.round(
                              (recAnalytics.recommendedPurchases /
                                recAnalytics.recommendedViews) *
                                1000
                            ) / 10
                          : 0,
                      barColor: 'bg-[#2C4C35]',
                    },
                  ].map((step) => (
                    <div
                      key={step.label}
                      className="p-4 rounded-xl bg-[#FAF7F2] border border-[#EFE9DD] space-y-2"
                    >
                      <p className="text-xs font-medium text-on-surface-variant">
                        {step.label}
                      </p>
                      <div className="flex items-baseline justify-between">
                        <span className="font-mono-num text-xl font-bold text-espresso">
                          {step.value}
                        </span>
                        <span className="font-mono-num text-xs font-semibold text-primary">
                          {step.pct}%
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[#E8E1D4] overflow-hidden">
                        <div
                          className={`h-full rounded-full ${step.barColor}`}
                          style={{ width: `${Math.min(100, step.pct)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Biểu đồ CTR & Conversion Rate theo từng Module gợi ý */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Chart 1: CTR theo Module */}
                <div className="bg-white border border-[#E4DDD0] rounded-2xl p-5 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between gap-2 border-b border-[#EFE9DD] pb-3">
                    <div>
                      <h3 className="font-display text-base font-bold text-espresso">
                        Biểu đồ CTR theo từng Module gợi ý
                      </h3>
                      <p className="text-xs text-on-surface-variant mt-0.5">
                        Tỷ lệ nhấp chuột (click / view) tại từng vị trí hiển thị
                      </p>
                    </div>
                    <span className="font-mono-num text-xs font-bold text-[#2C4C35] bg-[#E8EFE5] px-2.5 py-1 rounded-md">
                      TB {recAnalytics.ctrPct}%
                    </span>
                  </div>

                  <div className="space-y-3.5">
                    {recAnalytics.moduleStats.map((mod) => {
                      const maxCtr = Math.max(
                        1,
                        ...recAnalytics.moduleStats.map((m) => m.ctrPct)
                      );
                      const barPct = Math.round((mod.ctrPct / maxCtr) * 100);
                      return (
                        <div key={mod.source} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs gap-2">
                            <span className="font-semibold text-espresso truncate">
                              {mod.label}
                            </span>
                            <span className="font-mono-num text-on-surface-variant shrink-0">
                              {mod.clicks}/{mod.views} ·{' '}
                              <strong className="text-[#2C4C35]">{mod.ctrPct}%</strong>
                            </span>
                          </div>
                          <div className="h-2.5 rounded-full bg-[#F4EEE3] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#7FA882] transition-all duration-500"
                              style={{ width: `${Math.max(mod.ctrPct > 0 ? 6 : 0, barPct)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Chart 2: Conversion Rate theo Module */}
                <div className="bg-white border border-[#E4DDD0] rounded-2xl p-5 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between gap-2 border-b border-[#EFE9DD] pb-3">
                    <div>
                      <h3 className="font-display text-base font-bold text-espresso">
                        Biểu đồ Conversion Rate theo Module
                      </h3>
                      <p className="text-xs text-on-surface-variant mt-0.5">
                        Tỷ lệ chuyển đổi đơn mua (purchase / click) &amp; thêm giỏ hàng
                      </p>
                    </div>
                    <span className="font-mono-num text-xs font-bold text-[#16A34A] bg-[#f1fbf5] px-2.5 py-1 rounded-md">
                      TB {recAnalytics.conversionPct}%
                    </span>
                  </div>

                  <div className="space-y-3.5">
                    {recAnalytics.moduleStats.map((mod) => {
                      const maxConv = Math.max(
                        1,
                        ...recAnalytics.moduleStats.map((m) => m.conversionPct)
                      );
                      const barPct = Math.round((mod.conversionPct / maxConv) * 100);
                      return (
                        <div key={mod.source} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs gap-2">
                            <span className="font-semibold text-espresso truncate">
                              {mod.label}
                            </span>
                            <span className="font-mono-num text-on-surface-variant shrink-0">
                              {mod.purchases} mua · {mod.adds} giỏ ·{' '}
                              <strong className="text-[#16A34A]">{mod.conversionPct}%</strong>
                            </span>
                          </div>
                          <div className="h-2.5 rounded-full bg-[#F4EEE3] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#2C4C35] transition-all duration-500"
                              style={{
                                width: `${Math.max(mod.conversionPct > 0 ? 6 : 0, barPct)}%`,
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Bảng xếp hạng: Top 5 gợi ý nhiều nhất & Top 5 chuyển đổi cao nhất */}
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
                {/* Bảng 1: Top 5 món được gợi ý nhiều nhất */}
                <div className="bg-white border border-[#E4DDD0] rounded-2xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-[#EFE9DD]">
                    <h3 className="font-display text-base font-bold text-espresso">
                      Top 5 món được gợi ý nhiều nhất
                    </h3>
                    <p className="text-xs text-on-surface-variant">
                      Các sản phẩm xuất hiện nhiều nhất trên các module gợi ý &amp; tỷ lệ click
                    </p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[#EFE9DD] bg-[#FAF7F2] text-xs font-semibold text-on-surface-variant">
                          <th className="py-2.5 px-4">#</th>
                          <th className="py-2.5 px-4">Sản phẩm</th>
                          <th className="py-2.5 px-4 text-right">Hiển thị</th>
                          <th className="py-2.5 px-4 text-right">CTR</th>
                          <th className="py-2.5 px-4 text-right">Mua</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F0EAE0] text-sm">
                        {recAnalytics.top5MostRecommended.map((row, idx) => (
                          <tr key={row.productId} className="hover:bg-[#FAF7F2]/80">
                            <td className="py-3 px-4 font-mono-num text-xs font-bold text-on-surface-variant">
                              {idx + 1}
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-2.5 min-w-[160px]">
                                <div className="w-8 h-8 rounded-lg overflow-hidden bg-[#F4EEE3] shrink-0">
                                  <SafeImage
                                    src={row.image}
                                    alt={row.name}
                                    className="w-full h-full object-cover"
                                  />
                                </div>
                                <div className="min-w-0">
                                  <p className="font-semibold text-espresso truncate text-xs">
                                    {row.name}
                                  </p>
                                  <p className="text-[11px] text-on-surface-variant">
                                    {row.flavorProfile}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-4 text-right font-mono-num text-xs font-semibold text-espresso">
                              {row.recommendedViews}
                            </td>
                            <td className="py-3 px-4 text-right font-mono-num text-xs font-semibold text-[#2C4C35]">
                              {row.ctrPct}%
                            </td>
                            <td className="py-3 px-4 text-right font-mono-num text-xs font-bold text-[#16A34A]">
                              {row.recommendedPurchases}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Bảng 2: Top 5 sản phẩm có tỷ lệ chuyển đổi cao nhất */}
                <div className="bg-white border border-[#E4DDD0] rounded-2xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-[#EFE9DD]">
                    <h3 className="font-display text-base font-bold text-espresso">
                      Top 5 sản phẩm có tỷ lệ chuyển đổi cao nhất
                    </h3>
                    <p className="text-xs text-on-surface-variant">
                      Xếp hạng theo Conversion Rate (lượt mua / click) từ gợi ý đạt hiệu quả cao nhất
                    </p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[#EFE9DD] bg-[#FAF7F2] text-xs font-semibold text-on-surface-variant">
                          <th className="py-2.5 px-4">#</th>
                          <th className="py-2.5 px-4">Sản phẩm</th>
                          <th className="py-2.5 px-4 text-right whitespace-nowrap">Lượt gợi ý</th>
                          <th className="py-2.5 px-4 text-right">Click</th>
                          <th className="py-2.5 px-4 text-right">Mua</th>
                          <th className="py-2.5 px-4 text-right whitespace-nowrap">Conv Rate</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F0EAE0] text-sm">
                        {recAnalytics.top5HighestConversion.map((row, idx) => (
                          <tr key={row.productId} className="hover:bg-[#FAF7F2]/80">
                            <td className="py-3 px-4 font-mono-num text-xs font-bold text-on-surface-variant tabular-nums">
                              {idx + 1}
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-2.5 min-w-[150px]">
                                <div className="w-8 h-8 rounded-lg overflow-hidden bg-[#F4EEE3] shrink-0">
                                  <SafeImage
                                    src={row.image}
                                    alt={row.name}
                                    className="w-full h-full object-cover"
                                  />
                                </div>
                                <div className="min-w-0">
                                  <p className="font-semibold text-espresso truncate text-xs">
                                    {row.name}
                                  </p>
                                  <p className="text-[11px] text-on-surface-variant">
                                    CTR {row.ctrPct}% · {row.flavorProfile}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-4 text-right font-mono-num text-xs text-on-surface-variant tabular-nums">
                              {row.recommendedViews}
                            </td>
                            <td className="py-3 px-4 text-right font-mono-num text-xs text-espresso tabular-nums">
                              {row.recommendedClicks}
                            </td>
                            <td className="py-3 px-4 text-right font-mono-num text-xs font-semibold text-espresso tabular-nums">
                              {row.recommendedPurchases}
                            </td>
                            <td className="py-3 px-4 text-right font-mono-num text-xs font-bold text-[#16A34A] tabular-nums">
                              {row.conversionPct}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {/* Bảng 3: Top 5 món được gợi ý nhưng ít người mua */}
              <div className="bg-white border border-[#E4DDD0] rounded-2xl overflow-hidden">
                <div className="px-5 py-4 border-b border-[#EFE9DD] flex items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-base font-bold text-espresso">
                      Top 5 món được gợi ý nhưng ít người mua
                    </h3>
                    <p className="text-xs text-on-surface-variant">
                      Giúp Admin kiểm tra tag thuộc tính sai lệch hoặc điều chỉnh trọng số
                    </p>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#EFE9DD] bg-[#FAF7F2] text-xs font-semibold text-on-surface-variant">
                        <th className="py-2.5 px-4">Sản phẩm</th>
                        <th className="py-2.5 px-4 text-right">Hiển thị</th>
                        <th className="py-2.5 px-4 text-right">Click</th>
                        <th className="py-2.5 px-4 text-right">Conv</th>
                        <th className="py-2.5 px-4 text-right">Xử lý</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0EAE0] text-sm">
                      {recAnalytics.top5RecommendedLowPurchase.map((row) => {
                        const prodObj = products.find((p) => p.id === row.productId);
                        return (
                          <tr key={row.productId} className="hover:bg-[#FAF7F2]/80">
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-2.5 min-w-[160px]">
                                <div className="w-8 h-8 rounded-lg overflow-hidden bg-[#F4EEE3] shrink-0">
                                  <SafeImage
                                    src={row.image}
                                    alt={row.name}
                                    className="w-full h-full object-cover"
                                  />
                                </div>
                                <div className="min-w-0">
                                  <p className="font-semibold text-espresso truncate text-xs">
                                    {row.name}
                                  </p>
                                  <p className="text-[11px] text-[#B45309]">
                                    {row.recommendedPurchases} lượt mua · {row.flavorProfile}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-4 text-right font-mono-num text-xs text-espresso">
                              {row.recommendedViews}
                            </td>
                            <td className="py-3 px-4 text-right font-mono-num text-xs text-on-surface-variant">
                              {row.recommendedClicks}
                            </td>
                            <td className="py-3 px-4 text-right font-mono-num text-xs font-bold text-error">
                              {row.conversionPct}%
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              {prodObj && (
                                <button
                                  type="button"
                                  onClick={() => openEditProductModal(prodObj)}
                                  className="px-2.5 py-1 rounded-lg border border-[#DFD7C8] text-[11px] font-semibold text-espresso hover:bg-[#F4EEE3] cursor-pointer"
                                >
                                  Sửa tag
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Nhật ký bảng interactions mới nhất */}
              <div className="bg-white border border-[#E4DDD0] rounded-2xl overflow-hidden">
                <div className="px-5 py-4 border-b border-[#EFE9DD] flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-base font-bold text-espresso">
                      Nhật ký hành vi người dùng (`interactions` table)
                    </h3>
                    <p className="text-xs text-on-surface-variant">
                      Hiển thị 12 thao tác gần nhất: user_id, product_id, action, source, timestamp
                    </p>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#EFE9DD] bg-[#FAF7F2] text-xs font-semibold text-on-surface-variant">
                        <th className="py-2.5 px-4">user_id</th>
                        <th className="py-2.5 px-4">product_id</th>
                        <th className="py-2.5 px-4">action</th>
                        <th className="py-2.5 px-4">source</th>
                        <th className="py-2.5 px-4">Từ gợi ý</th>
                        <th className="py-2.5 px-4 text-right">timestamp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0EAE0] text-xs">
                      {interactions.slice(0, 12).map((ev) => (
                        <tr key={ev.id} className="hover:bg-[#FAF7F2]/80">
                          <td className="py-2.5 px-4 font-mono-num font-semibold text-espresso">
                            {ev.user_id}
                          </td>
                          <td className="py-2.5 px-4 font-mono-num text-primary">
                            {ev.product_id}
                          </td>
                          <td className="py-2.5 px-4 font-mono-num font-semibold">
                            <span
                              className={`px-2 py-0.5 rounded-md ${
                                ev.action === 'purchase'
                                  ? 'bg-[#f1fbf5] text-[#16A34A]'
                                  : ev.action === 'add_to_cart'
                                  ? 'bg-[#E8EFE5] text-[#2C4C35]'
                                  : 'bg-[#F4EEE3] text-espresso'
                              }`}
                            >
                              {ev.action}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 font-mono-num text-on-surface-variant">
                            {ev.source}
                          </td>
                          <td className="py-2.5 px-4">
                            {ev.is_recommended ? (
                              <span className="text-[#2C4C35] font-semibold">Có</span>
                            ) : (
                              <span className="text-on-surface-variant">Không</span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono-num text-on-surface-variant whitespace-nowrap">
                            {new Date(ev.timestamp).toLocaleString('vi-VN')}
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
           * TAB: A/B TESTING (ĐO LƯỜNG THUẬT TOÁN)
           * ================================================================= */}
          {activeTab === 'ab_testing' && (
            <ABTestingDashboard
              adminToken={adminToken}
              onAdminAuthenticated={onAdminAuthenticated}
              onClearAdminToken={onClearAdminToken}
              onNotify={onNotify}
            />
          )}

          {/* =================================================================
           * TAB: CẤU HÌNH THUẬT TOÁN (ALGORITHM SETTINGS)
           * ================================================================= */}
          {activeTab === 'algorithm' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* Cột trái: Chỉnh trọng số Hybrid Scoring */}
                <div className="lg:col-span-7 bg-white border border-[#E4DDD0] rounded-2xl p-5 sm:p-6 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EFE9DD] pb-4">
                    <div>
                      <h2 className="font-display text-lg font-bold text-espresso">
                        Trọng số Thuật toán Gợi ý (Hybrid Weights)
                      </h2>
                      <p className="text-xs text-on-surface-variant mt-0.5">
                        Điều chỉnh tỷ trọng giữa lọc theo nội dung (Cosine Similarity), lọc cộng tác và độ phổ biến
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAlgoDraft(DEFAULT_ALGORITHM_SETTINGS)}
                      className="px-3 py-1.5 rounded-lg border border-[#DFD7C8] text-xs font-semibold text-espresso hover:bg-[#F4EEE3] cursor-pointer"
                    >
                      Mặc định (40/40/20)
                    </button>
                  </div>

                  {/* Công thức trực tiếp */}
                  <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#EFE9DD] space-y-2">
                    <p className="text-[11px] font-semibold text-on-surface-variant uppercase tracking-wider">
                      Công thức chấm điểm hiện tại
                    </p>
                    {(() => {
                      const sumW = Math.max(
                        1,
                        algoDraft.contentWeight +
                          algoDraft.collabWeight +
                          algoDraft.bestsellerWeight
                      );
                      const cPct = Math.round((algoDraft.contentWeight / sumW) * 100);
                      const lPct = Math.round((algoDraft.collabWeight / sumW) * 100);
                      const bPct = Math.max(0, 100 - cPct - lPct);
                      return (
                        <p className="font-mono-num text-sm font-bold text-espresso">
                          Điểm gợi ý = {cPct}% Content-based + {lPct}% Collaborative + {bPct}% Bestseller
                        </p>
                      );
                    })()}
                  </div>

                  <div className="space-y-4">
                    {[
                      {
                        key: 'contentWeight' as const,
                        label: 'Content-based (Cosine Similarity trên Thuộc tính)',
                        desc: 'So khớp vector [Độ đậm, Độ ngọt, Hương vị, Caffeine] với Gu người dùng',
                        value: algoDraft.contentWeight,
                      },
                      {
                        key: 'collabWeight' as const,
                        label: 'Collaborative Filtering (Hành vi đồng mua)',
                        desc: 'Gợi ý món dựa trên lịch sử những khách có cùng lựa chọn',
                        value: algoDraft.collabWeight,
                      },
                      {
                        key: 'bestsellerWeight' as const,
                        label: 'Bestseller Popularity (Xu hướng bán chạy)',
                        desc: 'Ưu tiên các món có lượt mua và đánh giá cao toàn quán',
                        value: algoDraft.bestsellerWeight,
                      },
                    ].map((slider) => (
                      <div key={slider.key} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-espresso">{slider.label}</span>
                          <span className="font-mono-num font-bold text-[#2C4C35] text-sm">
                            {slider.value}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={5}
                          value={slider.value}
                          onChange={(e) =>
                            setAlgoDraft((prev) => ({
                              ...prev,
                              [slider.key]: Number(e.target.value),
                            }))
                          }
                          className="w-full accent-[#2C4C35] cursor-pointer"
                        />
                        <p className="text-[11px] text-on-surface-variant">{slider.desc}</p>
                      </div>
                    ))}
                  </div>

                  <div className="pt-3 border-t border-[#EFE9DD] flex items-center justify-end gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        const total = Math.max(
                          1,
                          algoDraft.contentWeight +
                            algoDraft.collabWeight +
                            algoDraft.bestsellerWeight
                        );
                        const normalized: AlgorithmSettings = {
                          ...algoDraft,
                          contentWeight: Math.round((algoDraft.contentWeight / total) * 100),
                          collabWeight: Math.round((algoDraft.collabWeight / total) * 100),
                          bestsellerWeight: Math.max(
                            0,
                            100 -
                              Math.round((algoDraft.contentWeight / total) * 100) -
                              Math.round((algoDraft.collabWeight / total) * 100)
                          ),
                        };
                        setAlgoDraft(normalized);
                        onUpdateAlgorithmSettings?.(normalized);
                        onNotify(
                          `Đã cập nhật trọng số thuật toán (${normalized.contentWeight}/${normalized.collabWeight}/${normalized.bestsellerWeight})!`
                        );
                      }}
                      className="px-5 py-2.5 rounded-xl bg-[#2C4C35] hover:bg-[#1f3726] text-white text-xs font-semibold cursor-pointer"
                    >
                      Lưu &amp; Áp dụng trọng số
                    </button>
                  </div>
                </div>

                {/* Cột phải: Bật/Tắt các Module gợi ý trên Trang chủ */}
                <div className="lg:col-span-5 bg-white border border-[#E4DDD0] rounded-2xl p-5 sm:p-6 space-y-4">
                  <div className="border-b border-[#EFE9DD] pb-3">
                    <h2 className="font-display text-lg font-bold text-espresso">
                      Bật / Tắt Module Trang chủ
                    </h2>
                    <p className="text-xs text-on-surface-variant mt-0.5">
                      Kiểm soát các khối hiển thị trên Trang chủ cho Khách &amp; Thành viên
                    </p>
                  </div>

                  <div className="space-y-3">
                    {(
                      [
                        {
                          key: 'bestSeller',
                          title: 'Khối Best-seller (Khách vãng lai)',
                          desc: 'Hiển thị 4 sản phẩm bán chạy nhất',
                        },
                        {
                          key: 'newArrivals',
                          title: 'Khối Món mới lên kệ (Khách vãng lai)',
                          desc: 'Giới thiệu các mẻ trà/bánh vừa ra mắt',
                        },
                        {
                          key: 'tasteMatch',
                          title: 'Khối Gợi ý theo Gu (Cosine + Hybrid)',
                          desc: 'Khám phá hương vị cho Khách & Khuyến nghị theo gu cho Thành viên',
                        },
                        {
                          key: 'memberFavorites',
                          title: 'Khối Món quen yêu thích (Thành viên)',
                          desc: 'Top 3 món khách đã mua nhiều nhất để gọi lại 1 chạm',
                        },
                        {
                          key: 'perfectCombo',
                          title: 'Khối Combo hoàn hảo (Thành viên)',
                          desc: 'Ghép đôi đồ uống quen + bánh thủ công tiết kiệm 10%',
                        },
                      ] as const
                    ).map((mod) => {
                      const enabled = algoDraft.homeModules[mod.key];
                      return (
                        <div
                          key={mod.key}
                          className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#FAF7F2] border border-[#EFE9DD]"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-espresso">{mod.title}</p>
                            <p className="text-[11px] text-on-surface-variant mt-0.5">
                              {mod.desc}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const nextSettings: AlgorithmSettings = {
                                ...algoDraft,
                                homeModules: {
                                  ...algoDraft.homeModules,
                                  [mod.key]: !enabled,
                                },
                              };
                              setAlgoDraft(nextSettings);
                              onUpdateAlgorithmSettings?.(nextSettings);
                              onNotify(
                                `${!enabled ? 'Đã bật' : 'Đã tắt'} module "${mod.title}".`
                              );
                            }}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 cursor-pointer transition-colors ${
                              enabled
                                ? 'bg-[#2C4C35] text-white'
                                : 'bg-[#E6DFD3] text-on-surface-variant'
                            }`}
                          >
                            {enabled ? 'Đang bật' : 'Đang tắt'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Bộ mô phỏng xếp hạng trực tiếp cho từng Profile Gu */}
              <div className="bg-white border border-[#E4DDD0] rounded-2xl p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-base font-bold text-espresso">
                      Kiểm thử Xếp hạng Gợi ý theo Gu Khách hàng (Live Preview)
                    </h3>
                    <p className="text-xs text-on-surface-variant">
                      Chọn 1 khách hàng để xem điểm Cosine Similarity, Collaborative &amp; Hybrid thay đổi tức thời theo trọng số
                    </p>
                  </div>
                  <select
                    value={simCustomerPhone}
                    onChange={(e) => setSimCustomerPhone(e.target.value)}
                    className="px-3.5 py-2 rounded-xl bg-[#F7F4EE] border border-[#DFD7C8] text-xs font-semibold text-espresso cursor-pointer"
                  >
                    {mergedCustomers.map((c) => (
                      <option key={c.record.id} value={c.record.phone}>
                        {c.record.name} ({(c.record.tasteTags || []).join(', ') || 'Chưa gắn gu'})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#EFE9DD] bg-[#FAF7F2] text-xs font-semibold text-on-surface-variant">
                        <th className="py-2.5 px-4">#</th>
                        <th className="py-2.5 px-4">Sản phẩm</th>
                        <th className="py-2.5 px-4">Thẻ động</th>
                        <th className="py-2.5 px-4 text-right">Cosine</th>
                        <th className="py-2.5 px-4 text-right">Collab</th>
                        <th className="py-2.5 px-4 text-right">Bestseller</th>
                        <th className="py-2.5 px-4 text-right">Điểm Hybrid</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0EAE0] text-xs">
                      {simulatedTopProducts.map((row, idx) => (
                        <tr key={row.product.id}>
                          <td className="py-2.5 px-4 font-mono-num font-bold">{idx + 1}</td>
                          <td className="py-2.5 px-4 font-semibold text-espresso">
                            {row.product.name}
                          </td>
                          <td className="py-2.5 px-4">
                            <span className="px-2 py-0.5 rounded-md bg-[#E8EFE5] text-[#2C4C35] font-semibold">
                              {row.dynamicTag || 'Chuẩn vị'}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono-num">
                            {Math.round(row.cosineScore * 100)}%
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono-num">
                            {Math.round(row.collabScore * 100)}%
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono-num">
                            {Math.round(row.bestsellerScore * 100)}%
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono-num font-bold text-[#2C4C35]">
                            {(row.hybridScore * 100).toFixed(1)} đ
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="pt-3 border-t border-[#EFE9DD] flex flex-wrap gap-3 text-[11px] font-mono-num text-on-surface-variant">
                  <span>API Active:</span>
                  <span className="px-2 py-0.5 rounded bg-[#FAF7F2] border border-[#E4DDD0]">
                    POST /api/interactions
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[#FAF7F2] border border-[#E4DDD0]">
                    GET /api/recommend/home
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[#FAF7F2] border border-[#E4DDD0]">
                    GET /api/recommend/similar/:productId
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[#FAF7F2] border border-[#E4DDD0]">
                    POST /api/recommend/settings
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* =================================================================
           * TAB 2: QUẢN LÝ MÓN & THUỘC TÍNH CONTENT-BASED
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
                        <th className="py-3 px-4">Thuộc tính Cosine Similarity</th>
                        <th className="py-3 px-4 text-right">Giá bán</th>
                        <th className="py-3 px-4">Trạng thái</th>
                        <th className="py-3 px-4 text-right">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0EAE0] text-sm">
                      {filteredProductsList.map((p) => {
                        const attr = getProductAttributes(p);
                        return (
                        <tr key={p.id} className="hover:bg-[#FAF7F2]/80">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3 min-w-[200px]">
                              <div className="w-10 h-10 rounded-lg overflow-hidden bg-[#F4EEE3] shrink-0">
                                <SafeImage
                                  src={p.image}
                                  alt={p.name}
                                  className="w-full h-full object-cover"
                                />
                              </div>
                              <div className="min-w-0">
                                <p className="font-semibold text-espresso truncate">{p.name}</p>
                                <p className="text-xs text-on-surface-variant truncate max-w-[220px]">
                                  {[
                                    p.isBestSeller ? 'Bán chạy' : '',
                                    p.isNewArrival ? 'Món mới' : '',
                                  ]
                                    .filter(Boolean)
                                    .join(' · ') || p.shortDesc}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-xs text-on-surface-variant whitespace-nowrap">
                            {p.subCategory || p.categoryLabel}
                          </td>
                          <td className="py-3 px-4 text-xs">
                            <div className="flex flex-wrap items-center gap-1.5 min-w-[230px]">
                              <span className="px-2 py-0.5 rounded bg-[#FAF7F2] border border-[#E4DDD0] font-mono-num text-[11px] text-espresso">
                                Đậm: {attr.strength}/5
                              </span>
                              <span className="px-2 py-0.5 rounded bg-[#FAF7F2] border border-[#E4DDD0] font-mono-num text-[11px] text-espresso">
                                Ngọt: {attr.sweetness}/5
                              </span>
                              <span className="px-2 py-0.5 rounded bg-[#E8EFE5] text-[11px] font-semibold text-[#2C4C35]">
                                {attr.flavorProfile}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                                  attr.hasCaffeine
                                    ? 'bg-[#FEF3C7] text-[#92400E]'
                                    : 'bg-[#F4EEE3] text-on-surface-variant'
                                }`}
                              >
                                {attr.hasCaffeine ? 'Caffeine: Có' : '0% Caffeine'}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono-num font-bold text-espresso whitespace-nowrap">
                            {formatVnd(p.basePrice)}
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
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* =================================================================
           * TAB 3: QUẢN LÝ NGƯỜI DÙNG, PHÂN KHÚC & PROFILE GU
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
                    placeholder="Tìm tên, SĐT hoặc tag gu (#ÍtĐường...)..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#F7F4EE] border border-[#DFD7C8] text-xs sm:text-sm focus:outline-none focus:border-primary"
                  />
                </div>

                <div className="flex items-center gap-1 p-1 bg-[#F4EEE3] rounded-lg overflow-x-auto">
                  {(
                    [
                      { id: 'all', label: 'Tất cả' },
                      { id: 'loyal_user', label: 'User trung thành' },
                      { id: 'new_user', label: 'User mới' },
                      { id: 'inactive_user', label: 'User ít hoạt động' },
                      { id: 'warning', label: 'Cảnh báo' },
                      { id: 'locked', label: 'Đã khóa' },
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
                        <th className="py-3 px-4">Phân khúc (Segment)</th>
                        <th className="py-3 px-4">Profile Gu</th>
                        <th className="py-3 px-4 text-right">Số đơn</th>
                        <th className="py-3 px-4 text-center">Số lần vi phạm</th>
                        <th className="py-3 px-4">Trạng thái</th>
                        <th className="py-3 px-4 text-right">Tổng chi tiêu</th>
                        <th className="py-3 px-4 text-right">Điểm</th>
                        <th className="py-3 px-4 text-right">Quản lý</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0EAE0] text-sm">
                      {filteredCustomersList.map(
                        ({
                          record,
                          validOrders,
                          totalSpent,
                          reorderedItems,
                          segment,
                          segmentLabel,
                        }) => {
                          const vCount = Math.max(0, Number(record.violationCount ?? 0));
                          const accStatus =
                            record.accountStatus ||
                            (record.status === 'locked' ? 'suspended' : 'active');
                          const isSuspended = accStatus === 'suspended';
                          const isWarning = accStatus === 'warning';

                          return (
                          <tr key={record.id} className="hover:bg-[#FAF7F2]/80">
                            <td className="py-3 px-4">
                              <p className="font-semibold text-espresso">{record.name}</p>
                              <p className="font-mono-num text-xs text-on-surface-variant">
                                {record.phone}
                              </p>
                            </td>
                            <td className="py-3 px-4 text-xs whitespace-nowrap">
                              <span
                                className={`inline-block px-2.5 py-1 rounded-md font-semibold ${
                                  segment === 'loyal_user'
                                    ? 'bg-[#E8EFE5] text-[#2C4C35]'
                                    : segment === 'new_user'
                                    ? 'bg-[#EFF6FF] text-[#1D4ED8]'
                                    : 'bg-[#FEF3C7] text-[#92400E]'
                                }`}
                              >
                                {segmentLabel}
                              </span>
                              <p className="text-[11px] text-on-surface-variant mt-1">
                                {record.tier}
                              </p>
                            </td>
                            <td className="py-3 px-4 text-xs">
                              <div className="flex flex-wrap gap-1 max-w-[210px]">
                                {(record.tasteTags && record.tasteTags.length > 0
                                  ? record.tasteTags
                                  : ['#ChưaGắnGu']
                                ).map((tag) => (
                                  <span
                                    key={tag}
                                    className="px-2 py-0.5 rounded bg-[#FAF7F2] border border-[#E4DDD0] text-[11px] font-medium text-espresso"
                                  >
                                    {tag}
                                  </span>
                                ))}
                              </div>
                              <p className="text-[11px] text-on-surface-variant mt-1 truncate max-w-[210px]">
                                Hay đặt:{' '}
                                {reorderedItems.length > 0
                                  ? reorderedItems
                                      .map((ri) => `${ri.name} (×${ri.count})`)
                                      .join(', ')
                                  : record.favoriteDrink}
                              </p>
                            </td>
                            <td className="py-3 px-4 text-right font-mono-num font-bold text-espresso">
                              {validOrders}
                            </td>
                            <td className="py-3 px-4 text-center">
                              <span
                                className={`font-mono-num inline-flex items-center justify-center min-w-[2.25rem] px-2 py-0.5 rounded-md border text-xs font-bold tabular-nums ${
                                  vCount >= 3
                                    ? 'border-[#F5B5B0] bg-[#FDECEC] text-[#B42318]'
                                    : vCount > 0
                                    ? 'border-[#F5C57B] bg-[#FFF8EB] text-[#8A5100]'
                                    : 'border-[#E4DDD0] bg-[#FAF7F2] text-on-surface-variant'
                                }`}
                              >
                                {vCount}
                              </span>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              {isSuspended ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#F5B5B0] bg-[#FDECEC] text-[#B42318] text-xs font-semibold">
                                  <span className="material-symbols-outlined text-[15px]">
                                    lock
                                  </span>
                                  <span>Đã khóa</span>
                                </span>
                              ) : isWarning ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#F5C57B] bg-[#FFF8EB] text-[#8A5100] text-xs font-semibold">
                                  <span className="material-symbols-outlined text-[15px]">
                                    warning
                                  </span>
                                  <span>Cảnh báo</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#CBE0CC] bg-[#E8EFE5] text-[#2C4C35] text-xs font-semibold">
                                  <span className="material-symbols-outlined text-[15px]">
                                    check_circle
                                  </span>
                                  <span>Hoạt động</span>
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right font-mono-num font-bold text-primary whitespace-nowrap">
                              {formatVnd(totalSpent)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono-num font-semibold text-espresso">
                              {record.points}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setInspectingCustomerPhone(record.phone)}
                                  className="px-2.5 py-1 rounded-lg border border-[#DFD7C8] text-xs font-semibold text-espresso hover:bg-[#F4EEE3] cursor-pointer"
                                >
                                  Hồ sơ Gu ({validOrders})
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
                                {isSuspended && (
                                  <button
                                    type="button"
                                    disabled={unlockingUserId === record.id}
                                    onClick={() => void handleUnlockCustomerAccount(record)}
                                    className="px-2.5 py-1 rounded-lg border border-[#7FA882] bg-[#E8EFE5] hover:bg-[#d7e6d2] text-[#2C4C35] text-xs font-bold cursor-pointer disabled:opacity-60 whitespace-nowrap"
                                  >
                                    {unlockingUserId === record.id ? 'Đang mở...' : 'Mở khóa'}
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                        }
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

                <div className="flex items-center gap-1 p-1 bg-[#F4EEE3] rounded-lg overflow-x-auto max-w-full">
                  {(
                    [
                      { id: 'all', label: 'Tất cả' },
                      { id: 'pending', label: 'Chờ xác nhận' },
                      { id: 'preparing_group', label: 'Đang pha chế' },
                      { id: 'delivery_group', label: 'Giao hàng' },
                      { id: 'completed_group', label: 'Hoàn thành' },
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
                          <th className="py-3 px-4 text-right">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F0EAE0] text-sm">
                        {filteredOrdersTable.map((order) => {
                          const meta =
                            ORDER_STATUS_META[order.status] || ORDER_STATUS_META.pending;
                          const canReport =
                            order.status === 'cancelled' || order.status === 'arrived';
                          const alreadyReported = Boolean(
                            reportedOrderIds[order.id] ||
                              (order as Order & { violationReported?: boolean })
                                .violationReported
                          );
                          return (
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
                                <span
                                  className={`inline-block px-2.5 py-1 rounded-lg border text-xs font-semibold ${meta.badgeClass}`}
                                >
                                  {meta.label}
                                </span>
                                {order.staffName && (
                                  <p className="text-[11px] text-on-surface-variant mt-1">
                                    NV: {order.staffName}
                                  </p>
                                )}
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  {canReport &&
                                    (alreadyReported ? (
                                      <span className="px-2.5 py-1.5 rounded-lg border border-[#E4DDD0] bg-[#FAF7F2] text-[11px] font-semibold text-on-surface-variant">
                                        Đã báo vi phạm
                                      </span>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setViolationTargetOrder(order)}
                                        className="px-2.5 py-1.5 rounded-lg border border-[#F5C57B] bg-[#FFF8EB] hover:bg-[#FEECC8] text-xs font-bold text-[#8A5100] cursor-pointer whitespace-nowrap"
                                      >
                                        Báo cáo vi phạm
                                      </button>
                                    ))}
                                  <button
                                    type="button"
                                    onClick={() => setInspectingOrder(order)}
                                    className="px-3 py-1.5 rounded-lg border border-[#DFD7C8] bg-[#FAF7F2] hover:bg-[#EFE9DD] text-xs font-semibold text-espresso cursor-pointer whitespace-nowrap"
                                  >
                                    Xem timeline
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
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

                <div className="sm:col-span-2 p-4 rounded-xl bg-[#FAF7F2] border border-[#DFD7C8] space-y-3">
                  <div>
                    <p className="text-xs font-bold text-[#2C4C35]">
                      Thuộc tính Thuật toán Content-based (Bắt buộc) *
                    </p>
                    <p className="text-[11px] text-on-surface-variant">
                      Cần thiết để hệ thống tính điểm tương đồng Cosine Similarity với Gu của khách hàng
                    </p>
                  </div>

                  {attrError && (
                    <div className="p-2.5 rounded-lg bg-error-container/40 border border-error/40 text-xs font-semibold text-error">
                      {attrError}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-espresso">
                        Độ đậm (1–5) *
                      </label>
                      <div className="flex items-center gap-1.5">
                        {([1, 2, 3, 4, 5] as const).map((lvl) => (
                          <button
                            key={lvl}
                            type="button"
                            onClick={() =>
                              setProdForm((f) => ({ ...f, strength: lvl }))
                            }
                            className={`flex-1 py-1.5 rounded-lg text-xs font-mono-num font-bold border cursor-pointer ${
                              prodForm.strength === lvl
                                ? 'bg-[#2C4C35] text-white border-[#2C4C35]'
                                : 'bg-white text-espresso border-[#DFD7C8]'
                            }`}
                          >
                            {lvl}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-espresso">
                        Độ ngọt (1–5) *
                      </label>
                      <div className="flex items-center gap-1.5">
                        {([1, 2, 3, 4, 5] as const).map((lvl) => (
                          <button
                            key={lvl}
                            type="button"
                            onClick={() =>
                              setProdForm((f) => ({ ...f, sweetness: lvl }))
                            }
                            className={`flex-1 py-1.5 rounded-lg text-xs font-mono-num font-bold border cursor-pointer ${
                              prodForm.sweetness === lvl
                                ? 'bg-[#2C4C35] text-white border-[#2C4C35]'
                                : 'bg-white text-espresso border-[#DFD7C8]'
                            }`}
                          >
                            {lvl}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-espresso">
                        Hương vị chính *
                      </label>
                      <select
                        value={prodForm.flavorProfile}
                        onChange={(e) =>
                          setProdForm((f) => ({
                            ...f,
                            flavorProfile: e.target.value as FlavorProfile | '',
                          }))
                        }
                        className="w-full px-3 py-2 rounded-xl bg-white border border-[#DFD7C8] text-xs font-semibold text-espresso cursor-pointer"
                      >
                        <option value="">-- Chọn hương vị --</option>
                        {FLAVOR_PROFILES.map((fp) => (
                          <option key={fp} value={fp}>
                            {fp}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-espresso">
                        Caffeine *
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        {(
                          [
                            { id: 'yes', label: 'Có' },
                            { id: 'no', label: 'Không' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              setProdForm((f) => ({ ...f, hasCaffeine: opt.id }))
                            }
                            className={`py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                              prodForm.hasCaffeine === opt.id
                                ? 'bg-[#2C4C35] text-white border-[#2C4C35]'
                                : 'bg-white text-espresso border-[#DFD7C8]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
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
       * MODAL XEM CHI TIẾT PROFILE GU & LỊCH SỬ MUA TỪNG KHÁCH HÀNG
       * ===================================================================== */}
      {inspectingCustomerPhone && (
        <div className="fixed inset-0 z-50 bg-on-surface/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-white rounded-2xl shadow-zen-lg border border-[#E4DDD0] overflow-hidden">
            <div className="px-6 py-4 border-b border-[#EFE9DD] flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-bold text-espresso">
                  Hồ sơ Gu &amp; Lịch sử mua hàng ({inspectingCustomerPhone})
                </h3>
                <p className="text-xs text-on-surface-variant">
                  Phân khúc, Profile Gu cá nhân và các món đặt lại từ dữ liệu mua hàng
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

            <div className="p-6 max-h-[75vh] overflow-y-auto space-y-4">
              {(() => {
                const matched = mergedCustomers.find(
                  (c) =>
                    normalizePhoneDigits(c.record.phone) ===
                    normalizePhoneDigits(inspectingCustomerPhone)
                );
                if (!matched) return null;
                const vCount = Math.max(0, Number(matched.record.violationCount ?? 0));
                const accStatus =
                  matched.record.accountStatus ||
                  (matched.record.status === 'locked' ? 'suspended' : 'active');
                return (
                  <div className="space-y-3">
                    <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E4DDD0] space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-bold text-sm text-espresso">
                            {matched.record.name}
                          </p>
                          <p className="text-xs text-on-surface-variant">
                            Phân khúc:{' '}
                            <strong className="text-[#2C4C35]">
                              {matched.segmentLabel}
                            </strong>{' '}
                            · Hạng: {matched.record.tier}
                          </p>
                        </div>
                        <span className="font-mono-num text-xs font-bold text-primary">
                          {matched.record.points} điểm DAU
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <span className="text-xs font-semibold text-espresso mr-1">
                          Profile Gu:
                        </span>
                        {(matched.record.tasteTags || ['#ChưaGắnGu']).map((t) => (
                          <span
                            key={t}
                            className="px-2.5 py-0.5 rounded-md bg-white border border-[#DFD7C8] text-xs font-semibold text-[#2C4C35]"
                          >
                            {t}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="p-4 rounded-xl border border-[#E4DDD0] bg-white space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-espresso">
                          Hồ sơ tín nhiệm nhận hàng ({vCount} lần vi phạm)
                        </p>
                        {accStatus === 'suspended' && (
                          <button
                            type="button"
                            disabled={unlockingUserId === matched.record.id}
                            onClick={() => void handleUnlockCustomerAccount(matched.record)}
                            className="px-3 py-1 rounded-lg border border-[#7FA882] bg-[#E8EFE5] text-[#2C4C35] text-xs font-bold cursor-pointer whitespace-nowrap"
                          >
                            Mở khóa tài khoản
                          </button>
                        )}
                      </div>
                      {inspectedViolations.loading ? (
                        <p className="text-xs text-on-surface-variant">
                          Đang tải lịch sử vi phạm...
                        </p>
                      ) : inspectedViolations.logs.length === 0 ? (
                        <p className="text-xs text-[#2C4C35]">
                          Tài khoản chưa có lịch sử vi phạm nhận hàng.
                        </p>
                      ) : (
                        <ul className="space-y-1.5 text-xs">
                          {inspectedViolations.logs.map((log) => (
                            <li
                              key={log.id}
                              className="p-2.5 rounded-lg bg-[#FDECEC]/60 border border-[#F5B5B0] text-espresso"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-[#B42318]">
                                  {log.violationType}
                                  {log.orderId ? ` · ${log.orderId}` : ''}
                                </span>
                                <span className="font-mono-num text-[11px] text-on-surface-variant">
                                  {new Date(log.createdAt).toLocaleString('vi-VN')}
                                </span>
                              </div>
                              {log.note && (
                                <p className="text-on-surface-variant mt-0.5">{log.note}</p>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                );
              })()}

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

      {/* =====================================================================
       * MODAL XEM TIMELINE TRẠNG THÁI ĐƠN HÀNG (ADMIN)
       * ===================================================================== */}
      {inspectingOrder && (
        <div className="fixed inset-0 z-50 bg-on-surface/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-white rounded-2xl shadow-zen-lg border border-[#E4DDD0] overflow-hidden">
            <div className="px-6 py-4 border-b border-[#EFE9DD] flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-bold text-espresso">
                  Timeline đơn hàng <span className="font-mono-num">{inspectingOrder.id}</span>
                </h3>
                <p className="text-xs text-on-surface-variant">
                  {inspectingOrder.recipientName} · {inspectingOrder.recipientPhone} ·{' '}
                  <strong className="font-mono-num text-primary">
                    {formatVnd(inspectingOrder.total)}
                  </strong>
                </p>
                <p className="text-xs text-on-surface-variant mt-1">
                  Nhân viên: {inspectingOrder.staffName || inspectingOrder.staffId || 'Chưa phân công'}
                  {getOrderStageElapsedMinutes(inspectingOrder, incidentClock) !== null &&
                    ` · ${getOrderStageElapsedMinutes(inspectingOrder, incidentClock)} phút ở trạng thái này`}
                  {inspectingOrder.isDelayed && ' · ĐANG TRỄ'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectingOrder(null)}
                className="w-8 h-8 rounded-lg hover:bg-[#F4EEE3] flex items-center justify-center cursor-pointer"
                aria-label="Đóng"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>
            <div className="p-6 max-h-[75vh] overflow-y-auto">
              <StatusTimeline order={inspectingOrder} compact />
            </div>
          </div>
        </div>
      )}

      <ReportViolationModal
        open={Boolean(violationTargetOrder)}
        order={violationTargetOrder}
        authToken={adminToken}
        onClose={() => setViolationTargetOrder(null)}
        onSuccess={({ orderId, user: updatedCustomer, message }) => {
          setReportedOrderIds((prev) => ({ ...prev, [orderId]: true }));
          setServerCustomersById((prev) => ({
            ...prev,
            [updatedCustomer.id]: updatedCustomer,
          }));
          onUpdateCustomer(updatedCustomer);
          onNotify(message);
        }}
      />
    </div>
  );
};
