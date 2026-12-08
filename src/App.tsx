import { useState, useEffect, useCallback } from 'react';
import {
  AccountStatus,
  Address,
  AlgorithmSettings,
  AppNotification,
  CartItem,
  InteractionAction,
  InteractionEvent,
  InteractionSource,
  ManagedCustomerRecord,
  Order,
  OrderStatus,
  Product,
  ProductCategory,
  ProductReview,
  ScreenRoute,
  TastePreferences,
  UserProfile,
} from './types';
import {
  INITIAL_ADDRESSES,
  INITIAL_CART_ITEMS,
  INITIAL_ORDERS,
  INITIAL_REVIEWS,
  INITIAL_USER_PROFILE,
  PRODUCTS,
} from './data/dauData';
import {
  ADMIN_CREDENTIALS,
  buildSeededStoreOrders,
  INITIAL_MANAGED_CUSTOMERS,
  normalizePhoneDigits,
  verifyAdminCredentials,
} from './data/adminConfig';
import {
  buildInitialInteractions,
  DEFAULT_ALGORITHM_SETTINGS,
  mergeAndDeduplicateInteractions,
} from './utils/recommendationEngine';
import { Navbar } from './components/Navbar';
import { MobileBottomNav } from './components/MobileBottomNav';
import { FloatingCartBar } from './components/FloatingCartBar';
import { Footer } from './components/Footer';
import {
  MicroMomentsToasts,
  PostPurchaseToastState,
} from './components/MicroMomentsToasts';
import { SideCartDrawer } from './components/SideCartDrawer';
import {
  GrabFoodItemModal,
  GrabFoodItemOptionsPayload,
} from './components/GrabFoodItemModal';
import { OnboardingQuizModal, SwipeBatchItem } from './components/OnboardingQuizModal';
import { SearchModal } from './components/Modals';
import { HomePage } from './pages/HomePage';
import { MenuPage } from './pages/MenuPage';
import { ForYouPage } from './pages/ForYouPage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { CartPage, CheckoutActionResult, GuestCheckoutReceipt } from './pages/CartPage';
import { AccountPortalPage } from './pages/AccountPortalPage';
import { AboutPage, ContactPage } from './pages/AboutAndContactPages';
import { AuthPage } from './pages/AuthPage';
import { AdminPage } from './pages/AdminPage';
import { StaffDashboard } from './pages/StaffDashboard';
import { OrderActivityPage } from './pages/OrderActivityPage';
import { SwipeCardsPage } from './pages/SwipeCardsPage';
import { VnPaySandboxPage } from './pages/VnPaySandboxPage';
import { VnPayResultPage } from './pages/VnPayResultPage';
import { ORDER_STATUS_META } from './utils/orderStatus';

const STORAGE_KEY = 'dau_tea_app_state_v3';
const ADMIN_STORE_KEY = 'dau_tea_admin_store_v1';
const GUEST_SESSION_KEY = 'dau_guest_session_id';

function getOrCreateGuestSessionId(): string {
  try {
    const existing = localStorage.getItem(GUEST_SESSION_KEY);
    if (existing && existing.startsWith('dau_sess_')) return existing;
    const uuid =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const next = `dau_sess_${uuid}`;
    localStorage.setItem(GUEST_SESSION_KEY, next);
    return next;
  } catch {
    return `dau_sess_${Date.now()}`;
  }
}

function createGuestUserProfile(sessionId: string): UserProfile {
  return {
    ...INITIAL_USER_PROFILE,
    id: sessionId,
    role: 'customer',
    name: 'Khách vãng lai',
    phone: '',
    email: '',
    birthday: '',
    tier: 'Khách vãng lai',
    points: 0,
    tasteTags: [],
    tastePreferences: undefined,
    onboardingCompleted: false,
    violationCount: 0,
    accountStatus: 'active',
    isSignedIn: false,
  };
}

function getInitialMenuRouteFromUrl(): {
  route: ScreenRoute;
  category: 'all' | ProductCategory;
  activityOrderId: string | null;
  trackingToken: string | null;
  productId: string | null;
} {
  try {
    const pathname = window.location.pathname || '/';
    const params = new URLSearchParams(window.location.search);
    if (pathname.startsWith('/product/') || pathname.startsWith('/menu/product/')) {
      const rawId = pathname
        .replace(/^\/menu\/product\//, '')
        .replace(/^\/product\//, '')
        .split('/')[0]
        .trim();
      const decodedProductId = rawId ? decodeURIComponent(rawId) : null;
      return {
        route: 'product',
        category: 'all',
        activityOrderId: null,
        trackingToken: null,
        productId: decodedProductId,
      };
    }
    if (pathname.startsWith('/staff')) {
      return { route: 'staff', category: 'all', activityOrderId: null, trackingToken: null, productId: null };
    }
    if (pathname.startsWith('/admin')) {
      return { route: 'admin', category: 'all', activityOrderId: null, trackingToken: null, productId: null };
    }
    if (pathname.startsWith('/swipe')) {
      return { route: 'swipe', category: 'all', activityOrderId: null, trackingToken: null, productId: null };
    }
    if (pathname.startsWith('/for-you')) {
      return { route: 'for-you', category: 'all', activityOrderId: null, trackingToken: null, productId: null };
    }
    if (pathname.startsWith('/about')) {
      return { route: 'about', category: 'all', activityOrderId: null, trackingToken: null, productId: null };
    }
    if (pathname.startsWith('/contact')) {
      return { route: 'contact', category: 'all', activityOrderId: null, trackingToken: null, productId: null };
    }
    if (pathname.startsWith('/cart')) {
      return { route: 'cart', category: 'all', activityOrderId: null, trackingToken: null, productId: null };
    }
    if (pathname.startsWith('/auth')) {
      return { route: 'auth', category: 'all', activityOrderId: null, trackingToken: null, productId: null };
    }
    if (pathname.startsWith('/account/orders')) {
      return { route: 'account-orders', category: 'all', activityOrderId: null, trackingToken: null, productId: null };
    }
    if (pathname.startsWith('/account/addresses')) {
      return { route: 'account-addresses', category: 'all', activityOrderId: null, trackingToken: null, productId: null };
    }
    if (pathname.startsWith('/account')) {
      return { route: 'account-profile', category: 'all', activityOrderId: null, trackingToken: null, productId: null };
    }
    if (pathname.startsWith('/vnpay-sandbox')) {
      return { route: 'vnpay-sandbox', category: 'all', activityOrderId: null, trackingToken: null, productId: null };
    }
    if (pathname.startsWith('/payment/vnpay-return') || pathname.startsWith('/vnpay-return')) {
      return { route: 'vnpay-return', category: 'all', activityOrderId: null, trackingToken: null, productId: null };
    }
    if (pathname.startsWith('/track-order')) {
      const rest = pathname.replace(/^\/track-order\/?/, '').trim();
      const decoded = rest ? decodeURIComponent(rest) : null;
      const token = params.get('token')?.trim() || null;
      return {
        route: 'track-order',
        category: 'all',
        activityOrderId: decoded,
        trackingToken: token,
        productId: null,
      };
    }
    if (pathname.startsWith('/activity')) {
      const rest = pathname.replace(/^\/activity\/?/, '').trim();
      const decoded = rest ? decodeURIComponent(rest) : null;
      return { route: 'activity', category: 'all', activityOrderId: decoded, trackingToken: null, productId: null };
    }
    const cat = params.get('category');
    const isValidCat =
      cat === 'drinks' || cat === 'pastries' || cat === 'tea-gifts' || cat === 'accessories';
    if (pathname.startsWith('/menu') || isValidCat) {
      return {
        route: 'menu',
        category: isValidCat ? cat : 'all',
        activityOrderId: null,
        trackingToken: null,
        productId: null,
      };
    }
  } catch {
    // ignore URL parsing errors
  }
  return { route: 'home', category: 'all', activityOrderId: null, trackingToken: null, productId: null };
}

export default function App() {
  const initialMenuNav = getInitialMenuRouteFromUrl();
  const [route, setRoute] = useState<ScreenRoute>(initialMenuNav.route);
  const [menuCategory, setMenuCategory] = useState<'all' | ProductCategory>(initialMenuNav.category);
  const [activityOrderId, setActivityOrderId] = useState<string | null>(
    initialMenuNav.activityOrderId
  );
  const [trackingToken, setTrackingToken] = useState<string | null>(
    initialMenuNav.trackingToken
  );
  const [urlKey, setUrlKey] = useState<string>(() =>
    typeof window !== 'undefined' ? `${window.location.pathname}${window.location.search}` : '/'
  );
  const [staffToken, setStaffToken] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem('dau_staff_session_token');
    } catch {
      return null;
    }
  });
  const [selectedProductId, setSelectedProductId] = useState<string>(
    initialMenuNav.productId || 'tra-dao-cam-sa'
  );

  const [guestSessionId] = useState<string>(() => getOrCreateGuestSessionId());
  const [showOnboardingQuiz, setShowOnboardingQuiz] = useState(false);

  const [user, setUser] = useState<UserProfile>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.user && parsed.user.isSignedIn === true) {
          const u = parsed.user as Partial<UserProfile>;
          return {
            ...INITIAL_USER_PROFILE,
            ...u,
            isSignedIn: true,
            id:
              u.id ||
              (u.role === 'admin'
                ? 'adm-01'
                : u.phone === '0908123456'
                ? 'cus-01'
                : `usr-${Date.now()}`),
          };
        }
      }
    } catch {
      // ignore storage errors
    }
    return createGuestUserProfile(guestSessionId);
  });

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed.cart)) return parsed.cart;
      }
    } catch {
      // ignore
    }
    return INITIAL_CART_ITEMS;
  });

  const [orders, setOrders] = useState<Order[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.user?.isSignedIn === true && Array.isArray(parsed.orders)) {
          return parsed.orders;
        }
      }
    } catch {
      // ignore
    }
    return [];
  });

  const [addresses, setAddresses] = useState<Address[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.user?.isSignedIn === true && Array.isArray(parsed.addresses)) {
          return parsed.addresses;
        }
      }
    } catch {
      // ignore
    }
    return [];
  });

  const [products, setProducts] = useState<Product[]>(() => {
    try {
      const saved = localStorage.getItem(ADMIN_STORE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed.products) && parsed.products.length > 0) {
          return parsed.products;
        }
      }
    } catch {
      // ignore
    }
    return PRODUCTS;
  });

  const [allStoreOrders, setAllStoreOrders] = useState<Order[]>(() => {
    try {
      const saved = localStorage.getItem(ADMIN_STORE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed.allStoreOrders) && parsed.allStoreOrders.length > 0) {
          return parsed.allStoreOrders;
        }
      }
    } catch {
      // ignore
    }
    return buildSeededStoreOrders();
  });

  const [managedCustomers, setManagedCustomers] = useState<ManagedCustomerRecord[]>(() => {
    try {
      const saved = localStorage.getItem(ADMIN_STORE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed.managedCustomers) && parsed.managedCustomers.length > 0) {
          return parsed.managedCustomers;
        }
      }
    } catch {
      // ignore
    }
    return INITIAL_MANAGED_CUSTOMERS;
  });

  const [algorithmSettings, setAlgorithmSettings] = useState<AlgorithmSettings>(() => {
    try {
      const saved = localStorage.getItem(ADMIN_STORE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.algorithmSettings) return parsed.algorithmSettings;
      }
    } catch {
      // ignore
    }
    return DEFAULT_ALGORITHM_SETTINGS;
  });

  const [interactions, setInteractions] = useState<InteractionEvent[]>(() => {
    try {
      const saved = localStorage.getItem(ADMIN_STORE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed.interactions) && parsed.interactions.length > 0) {
          return parsed.interactions;
        }
      }
    } catch {
      // ignore
    }
    return buildInitialInteractions(PRODUCTS, buildSeededStoreOrders());
  });

  const [wishlistIds, setWishlistIds] = useState<string[]>(() =>
    user.isSignedIn ? ['tra-dao-cam-sa', 'matcha-latte-yen-mach'] : []
  );
  const [reviewsByProduct, setReviewsByProduct] = useState<Record<string, ProductReview[]>>(
    INITIAL_REVIEWS
  );

  // Modals, Side-cart, Receipts & Toasts
  const [customizingProduct, setCustomizingProduct] = useState<Product | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [sideCartOpen, setSideCartOpen] = useState(false);
  const [lastAddedProduct, setLastAddedProduct] = useState<Product | null>(null);
  const [lastAddedNote, setLastAddedNote] = useState<string | null>(null);
  const [guestReceipt, setGuestReceipt] = useState<GuestCheckoutReceipt | null>(null);
  const [snackbarMessage, setSnackbarMessage] = useState<string | null>(null);
  const [postPurchaseToast, setPostPurchaseToast] = useState<PostPurchaseToastState | null>(null);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0);
  const [notificationsLoading, setNotificationsLoading] = useState(false);

  const isAccountSuspended = Boolean(
    user.isSignedIn && user.role === 'customer' && user.accountStatus === 'suspended'
  );

  useEffect(() => {
    try {
      if (user.isSignedIn) {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ user, cart, orders, addresses })
        );
      } else {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ cart }));
      }
    } catch {
      // ignore
    }
  }, [user, cart, orders, addresses]);

  useEffect(() => {
    try {
      localStorage.setItem(
        ADMIN_STORE_KEY,
        JSON.stringify({
          products,
          allStoreOrders,
          managedCustomers,
          algorithmSettings,
          interactions: interactions.slice(0, 600),
        })
      );
    } catch {
      // ignore
    }
  }, [products, allStoreOrders, managedCustomers, algorithmSettings, interactions]);

  useEffect(() => {
    fetch('/api/recommend/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        products,
        orders: allStoreOrders,
        users: managedCustomers,
        activeUser: user,
      }),
    }).catch(() => undefined);
  }, [products, allStoreOrders, managedCustomers, user]);

  // Đồng bộ danh sách đơn mới nhất từ Backend khi vào Admin hoặc Lịch sử đơn (chỉ cho user đã đăng nhập)
  useEffect(() => {
    const canSyncAdmin = route === 'admin' && user.isSignedIn && user.role === 'admin';
    const canSyncAccountOrders = route === 'account-orders' && user.isSignedIn;
    if (!canSyncAdmin && !canSyncAccountOrders) return;

    fetch('/api/orders')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data || !Array.isArray(data.orders) || data.orders.length === 0) return;
        const serverOrders = data.orders as Order[];
        const serverMap = new Map(serverOrders.map((o) => [o.id, o]));
        if (canSyncAdmin) {
          setAllStoreOrders((prev) => {
            const mergedIds = new Set(serverOrders.map((o) => o.id));
            const extraLocal = prev.filter((o) => !mergedIds.has(o.id));
            return [...serverOrders, ...extraLocal];
          });
        }
        if (canSyncAccountOrders) {
          const userPhoneNorm = normalizePhoneDigits(user.phone);
          const ownedOrders = serverOrders.filter((o) => {
            if (user.role === 'admin' || user.role === 'staff') return true;
            if (o.userId && user.id && o.userId === user.id) return true;
            const ordPhone = normalizePhoneDigits(o.recipientPhone);
            return Boolean(userPhoneNorm && ordPhone && userPhoneNorm === ordPhone);
          });
          if (ownedOrders.length > 0) {
            setOrders((prev) => {
              const prevIds = new Set(prev.map((o) => o.id));
              const updatedPrev = prev.map((o) => serverMap.get(o.id) || o);
              const extraOwned = ownedOrders.filter((o) => !prevIds.has(o.id));
              return [...extraOwned, ...updatedPrev];
            });
          }
        }
      })
      .catch(() => undefined);
  }, [route, user.id, user.isSignedIn, user.phone, user.role]);

  // Chốt chặn tự động chuyển hướng nếu người dùng chưa đăng nhập cố truy cập trang Tài khoản / Quản trị
  useEffect(() => {
    if (
      !user.isSignedIn &&
      (route === 'account-profile' ||
        route === 'account-orders' ||
        route === 'account-addresses' ||
        route === 'admin')
    ) {
      setRoute('auth');
      try {
        window.history.replaceState(null, '', '/auth');
      } catch {
        // ignore
      }
    }
  }, [route, user.isSignedIn]);

  // Đồng bộ trạng thái tín nhiệm (violation_count, account_status) từ máy chủ cho khách hàng đang đăng nhập
  useEffect(() => {
    if (!user.isSignedIn || user.role !== 'customer' || !user.id) return;
    let cancelled = false;
    const qs = user.phone ? `?phone=${encodeURIComponent(user.phone)}` : '';
    fetch(`/api/users/${encodeURIComponent(user.id)}/status${qs}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        const nextStatus = (data.accountStatus || 'active') as AccountStatus;
        const nextCount = typeof data.violationCount === 'number' ? data.violationCount : 0;
        setUser((prev) => {
          if (prev.accountStatus === nextStatus && (prev.violationCount ?? 0) === nextCount) {
            return prev;
          }
          return {
            ...prev,
            accountStatus: nextStatus,
            violationCount: nextCount,
          };
        });
        setManagedCustomers((prev) =>
          prev.map((c) =>
            c.id === user.id || normalizePhoneDigits(c.phone) === normalizePhoneDigits(user.phone)
              ? {
                  ...c,
                  accountStatus: nextStatus,
                  violationCount: nextCount,
                  status: nextStatus === 'suspended' ? 'locked' : 'active',
                }
              : c
          )
        );
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [route, user.id, user.isSignedIn, user.phone, user.role]);

  const fetchNotifications = useCallback(
    async (silent = false) => {
      const isBackofficeUser =
        user.isSignedIn && (user.role === 'admin' || user.role === 'staff');

      // Nếu là tài khoản admin/staff nhưng chưa có token phiên làm việc thì không gọi endpoint phân quyền
      if (isBackofficeUser && !staffToken) {
        setNotifications([]);
        setUnreadNotificationCount(0);
        return;
      }

      const targetRole: 'customer' | 'staff' | 'admin' = isBackofficeUser
        ? (user.role as 'staff' | 'admin')
        : 'customer';
      const targetUserId = user.isSignedIn ? user.id : guestSessionId;
      const headers: Record<string, string> =
        isBackofficeUser && staffToken ? { Authorization: `Bearer ${staffToken}` } : {};

      if (!silent) setNotificationsLoading(true);
      try {
        const res = await fetch(
          `/api/notifications?userId=${encodeURIComponent(
            targetUserId
          )}&role=${encodeURIComponent(targetRole)}`,
          { headers }
        );
        if (!res.ok) return;
        const data = await res.json();
        if (Array.isArray(data.notifications)) {
          setNotifications(data.notifications as AppNotification[]);
          setUnreadNotificationCount(
            typeof data.unreadCount === 'number'
              ? data.unreadCount
              : (data.notifications as AppNotification[]).filter((n) => !n.isRead).length
          );
        }
      } catch {
        // giữ nguyên thông báo hiện có nếu tạm gián đoạn mạng
      } finally {
        if (!silent) setNotificationsLoading(false);
      }
    },
    [guestSessionId, staffToken, user.id, user.isSignedIn, user.role]
  );

  useEffect(() => {
    void fetchNotifications(false);
  }, [
    fetchNotifications,
    route,
    orders.length,
    allStoreOrders.length,
    user.violationCount,
    user.accountStatus,
  ]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void fetchNotifications(true);
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [fetchNotifications]);

  // Gộp log hành vi Guest -> User thực (CHỈ gộp/khử trùng bảng `interactions`, tuyệt đối KHÔNG đụng tới giỏ hàng thực tế)
  const mergeGuestSession = useCallback(
    (targetUserId: string) => {
      if (!guestSessionId || !targetUserId) return;
      setInteractions(
        (prev) =>
          mergeAndDeduplicateInteractions(prev, guestSessionId, targetUserId, 60_000)
            .merged
      );
      fetch('/api/interactions/merge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: guestSessionId,
          userId: targetUserId,
        }),
      }).catch(() => undefined);
    },
    [guestSessionId]
  );

  const trackInteraction = useCallback(
    (
      productId: string,
      action: InteractionAction,
      source: InteractionSource,
      isRecommended = false
    ) => {
      const actorId = user.isSignedIn ? user.id : guestSessionId;
      const event: InteractionEvent = {
        id: `int-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        user_id: actorId,
        product_id: productId,
        action,
        source,
        is_recommended: isRecommended,
        timestamp: new Date().toISOString(),
      };
      setInteractions((prev) => [event, ...prev].slice(0, 1200));

      fetch('/api/interactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: actorId,
          sessionId: guestSessionId,
          product_id: productId,
          action,
          source,
          is_recommended: isRecommended,
        }),
      }).catch(() => undefined);
    },
    [user.isSignedIn, user.id, guestSessionId]
  );

  const handleFlushSwipeBatch = useCallback(
    (items: SwipeBatchItem[]) => {
      if (!items || items.length === 0) return;
      const actorId = user.isSignedIn ? user.id : guestSessionId;
      const eventsPayload = items.map((it) => ({
        user_id: actorId,
        sessionId: guestSessionId,
        product_id: it.productId,
        action: (it.direction === 'right' ? 'click' : 'view') as InteractionAction,
        source: 'for_you' as InteractionSource,
        is_recommended: true,
        timestamp: it.timestamp,
      }));

      setInteractions((prev) => [
        ...eventsPayload
          .map((e, i) => ({
            id: `int-swipe-${Date.now()}-${i}`,
            ...e,
          }))
          .reverse(),
        ...prev,
      ].slice(0, 1200));

      fetch('/api/interactions/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ events: eventsPayload }),
      }).catch(() => undefined);
    },
    [user.isSignedIn, user.id, guestSessionId]
  );

  useEffect(() => {
    const handlePopState = () => {
      const parsed = getInitialMenuRouteFromUrl();
      setCustomizingProduct(null);
      setUrlKey(`${window.location.pathname}${window.location.search}`);
      setRoute(parsed.route);
      setMenuCategory(parsed.category);
      if (parsed.productId) {
        setSelectedProductId(parsed.productId);
      }
      if (parsed.activityOrderId !== undefined) {
        setActivityOrderId(parsed.activityOrderId);
      }
      setTrackingToken(parsed.trackingToken);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const syncHistoryUrl = useCallback((nextUrl: string) => {
    try {
      const current = `${window.location.pathname}${window.location.search}`;
      if (current !== nextUrl) {
        window.history.pushState(null, '', nextUrl);
      }
    } catch {
      // ignore history errors
    }
  }, []);

  const navigate = useCallback(
    (nextRoute: ScreenRoute) => {
      const requiresAuth =
        nextRoute === 'account-profile' ||
        nextRoute === 'account-orders' ||
        nextRoute === 'account-addresses' ||
        nextRoute === 'admin';
      const resolvedRoute: ScreenRoute =
        requiresAuth && !user.isSignedIn ? 'auth' : nextRoute;

      setRoute(resolvedRoute);
      if (resolvedRoute === 'menu') {
        setMenuCategory('all');
        syncHistoryUrl('/menu');
      } else if (resolvedRoute === 'staff') {
        syncHistoryUrl('/staff');
      } else if (resolvedRoute === 'admin') {
        syncHistoryUrl('/admin');
      } else if (resolvedRoute === 'track-order') {
        const targetId = activityOrderId || null;
        const tokenQuery = trackingToken ? `?token=${encodeURIComponent(trackingToken)}` : '';
        syncHistoryUrl(
          targetId ? `/track-order/${encodeURIComponent(targetId)}${tokenQuery}` : '/track-order'
        );
      } else if (resolvedRoute === 'activity') {
        const targetId = user.isSignedIn ? activityOrderId || orders[0]?.id || null : null;
        if (targetId && !activityOrderId) {
          setActivityOrderId(targetId);
        }
        syncHistoryUrl(targetId ? `/activity/${encodeURIComponent(targetId)}` : '/activity');
      } else if (resolvedRoute === 'swipe') {
        syncHistoryUrl('/swipe');
      } else if (resolvedRoute === 'for-you') {
        syncHistoryUrl('/for-you');
      } else if (resolvedRoute === 'about') {
        syncHistoryUrl('/about');
      } else if (resolvedRoute === 'contact') {
        syncHistoryUrl('/contact');
      } else if (resolvedRoute === 'cart') {
        syncHistoryUrl('/cart');
      } else if (resolvedRoute === 'account-profile') {
        syncHistoryUrl('/account/profile');
      } else if (resolvedRoute === 'account-orders') {
        syncHistoryUrl('/account/orders');
      } else if (resolvedRoute === 'account-addresses') {
        syncHistoryUrl('/account/addresses');
      } else if (resolvedRoute === 'product') {
        syncHistoryUrl(`/product/${encodeURIComponent(selectedProductId)}`);
      } else if (resolvedRoute === 'auth') {
        syncHistoryUrl('/auth');
      } else if (resolvedRoute === 'home') {
        syncHistoryUrl('/');
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [activityOrderId, orders, selectedProductId, syncHistoryUrl, trackingToken, user.isSignedIn]
  );

  const handleNavigateActivity = useCallback(
    (orderId: string) => {
      if (!user.isSignedIn) {
        setActivityOrderId(null);
        setRoute('auth');
        syncHistoryUrl('/auth');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      setActivityOrderId(orderId);
      setRoute('activity');
      syncHistoryUrl(`/activity/${encodeURIComponent(orderId)}`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [syncHistoryUrl, user.isSignedIn]
  );

  const handleNavigateTrackOrder = useCallback(
    (orderId: string, token?: string | null) => {
      const resolvedToken = token?.trim() || null;
      setActivityOrderId(orderId);
      setTrackingToken(resolvedToken);
      setRoute('track-order');
      const tokenQuery = resolvedToken
        ? `?token=${encodeURIComponent(resolvedToken)}`
        : '';
      syncHistoryUrl(`/track-order/${encodeURIComponent(orderId)}${tokenQuery}`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [syncHistoryUrl]
  );

  const handleNavigateUrl = useCallback((nextUrl: string) => {
    try {
      window.history.pushState(null, '', nextUrl);
      const parsed = getInitialMenuRouteFromUrl();
      setUrlKey(`${window.location.pathname}${window.location.search}`);
      setRoute(parsed.route);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      window.location.assign(nextUrl);
    }
  }, []);

  const handleNavigateMenuCategory = useCallback(
    (cat: 'all' | ProductCategory) => {
      setMenuCategory(cat);
      setRoute('menu');
      const nextUrl = cat === 'all' ? '/menu' : `/menu?category=${cat}`;
      syncHistoryUrl(nextUrl);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [syncHistoryUrl]
  );

  const handleOpenProductDetailPage = useCallback(
    (productId: string) => {
      setCustomizingProduct(null);
      setSelectedProductId(productId);
      setRoute('product');
      syncHistoryUrl(`/product/${encodeURIComponent(productId)}`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [syncHistoryUrl]
  );

  // Hành động Xem chi tiết (View Details): luôn điều hướng sang /product/:id, KHÔNG mở Modal Quick Add
  const handleSelectProduct = handleOpenProductDetailPage;

  const openSideCartForProduct = useCallback((addedProduct: Product, note?: string) => {
    setLastAddedProduct(addedProduct);
    setLastAddedNote(note || null);
    setSideCartOpen(true);
  }, []);

  const handleAddToCart = useCallback(
    (
      product: Product,
      options: {
        size?: string;
        ice?: string;
        sugar?: string;
        unitPrice: number;
        quantity: number;
      },
      goToCart = false
    ) => {
      if (isAccountSuspended) {
        setSnackbarMessage(
          'Tài khoản của bạn đã bị khóa đặt hàng do vi phạm chính sách nhận hàng nhiều lần.'
        );
        return;
      }
      trackInteraction(product.id, 'add_to_cart', 'detail', false);
      const cartKey = [
        product.id,
        options.size || 'Std',
        options.ice || '',
        options.sugar || '',
      ]
        .filter(Boolean)
        .join('__');

      setCart((prev) => {
        const existing = prev.find((i) => i.cartKey === cartKey);
        if (existing) {
          return prev.map((i) =>
            i.cartKey === cartKey ? { ...i, quantity: i.quantity + options.quantity } : i
          );
        }
        return [
          ...prev,
          {
            cartKey,
            productId: product.id,
            name: product.name,
            image: product.image,
            unitPrice: options.unitPrice,
            quantity: options.quantity,
            size: options.size,
            ice: options.ice,
            sugar: options.sugar,
          },
        ];
      });

      if (goToCart) {
        setSideCartOpen(false);
        navigate('cart');
      } else {
        const summary = [options.size, options.ice, options.sugar]
          .filter(Boolean)
          .join(' · ');
        openSideCartForProduct(
          product,
          summary
            ? `${summary} · ${options.unitPrice.toLocaleString('vi-VN')}đ`
            : `${options.unitPrice.toLocaleString('vi-VN')}đ`
        );
      }
    },
    [isAccountSuspended, navigate, openSideCartForProduct, trackInteraction]
  );

  const handleAddFromGrabFoodModal = useCallback(
    (product: Product, options: GrabFoodItemOptionsPayload) => {
      if (isAccountSuspended) {
        setCustomizingProduct(null);
        setSnackbarMessage(
          'Tài khoản của bạn đã bị khóa đặt hàng do vi phạm chính sách nhận hàng nhiều lần.'
        );
        return;
      }
      const toppingsSorted = [...options.toppings].sort().join(',');
      const addonsSorted = [...options.addons].sort().join(',');
      const noteTrimmed = options.note.trim();

      const cartKey = [
        product.id,
        options.size || 'M',
        options.ice || '',
        options.sugar || '',
        toppingsSorted,
        addonsSorted,
        noteTrimmed,
      ]
        .filter(Boolean)
        .join('__');

      setCart((prev) => {
        let next = [...prev];
        const existingIdx = next.findIndex((i) => i.cartKey === cartKey);
        if (existingIdx !== -1) {
          next[existingIdx] = {
            ...next[existingIdx],
            quantity: next[existingIdx].quantity + options.quantity,
          };
        } else {
          next.push({
            cartKey,
            productId: product.id,
            name: product.name,
            image: product.image,
            unitPrice: options.unitPrice,
            quantity: options.quantity,
            size: options.size,
            ice: options.ice,
            sugar: options.sugar,
            toppings: options.toppings,
            addons: options.addons,
            note: noteTrimmed || undefined,
          });
        }

        if (options.pairedProducts && options.pairedProducts.length > 0) {
          for (const paired of options.pairedProducts) {
            const pairedSize =
              paired.category === 'drinks' ? 'Size M' : 'Phần tiêu chuẩn';
            const pairedKey = `${paired.id}__${pairedSize}`;
            const pairedIdx = next.findIndex((i) => i.cartKey === pairedKey);
            if (pairedIdx !== -1) {
              next[pairedIdx] = {
                ...next[pairedIdx],
                quantity: next[pairedIdx].quantity + 1,
              };
            } else {
              next.push({
                cartKey: pairedKey,
                productId: paired.id,
                name: paired.name,
                image: paired.image,
                unitPrice: paired.basePrice,
                quantity: 1,
                size: pairedSize,
                addons: [`Gợi ý dùng kèm ${product.name}`],
              });
            }
          }
        }

        return next;
      });

      setCustomizingProduct(null);
      trackInteraction(product.id, 'add_to_cart', 'menu', false);
      if (options.pairedProducts && options.pairedProducts.length > 0) {
        options.pairedProducts.forEach((paired) => {
          trackInteraction(paired.id, 'add_to_cart', 'side_cart', true);
        });
      }
      const pairedCount = options.pairedProducts?.length || 0;
      const summary = [options.size, options.ice, options.sugar]
        .filter(Boolean)
        .join(' · ');
      openSideCartForProduct(
        product,
        summary
          ? `${summary} · ${options.unitPrice.toLocaleString('vi-VN')}đ`
          : `${options.unitPrice.toLocaleString('vi-VN')}đ`
      );
      setSnackbarMessage(
        pairedCount > 0
          ? `Đã thêm ${product.name} và ${pairedCount} món kèm vào giỏ hàng!`
          : `Đã thêm ${product.name} vào giỏ hàng!`
      );
    },
    [isAccountSuspended, openSideCartForProduct, trackInteraction]
  );

  const handleQuickAdd = useCallback(
    (product: Product) => {
      if (isAccountSuspended) {
        setSnackbarMessage(
          'Tài khoản của bạn đã bị khóa đặt hàng do vi phạm chính sách nhận hàng nhiều lần.'
        );
        return;
      }
      setCustomizingProduct(product);
    },
    [isAccountSuspended]
  );

  const handleQuickAddInsideSideCart = useCallback(
    (product: Product) => {
      if (isAccountSuspended) {
        setSnackbarMessage(
          'Tài khoản của bạn đã bị khóa đặt hàng do vi phạm chính sách nhận hàng nhiều lần.'
        );
        return;
      }
      trackInteraction(product.id, 'add_to_cart', 'side_cart', true);
      const defaultSize = product.sizes
        ? product.sizes[1] || product.sizes[0]
        : undefined;
      const size = defaultSize?.label;
      const ice = product.isDrinkCustomizable ? '70% đá' : undefined;
      const sugar = product.isDrinkCustomizable ? '50% đường' : undefined;
      const unitPrice = defaultSize ? defaultSize.price : product.basePrice;
      const cartKey = [product.id, size || 'Std', ice || '', sugar || '']
        .filter(Boolean)
        .join('__');

      setCart((prev) => {
        const existing = prev.find((i) => i.cartKey === cartKey);
        if (existing) {
          return prev.map((i) =>
            i.cartKey === cartKey ? { ...i, quantity: i.quantity + 1 } : i
          );
        }
        return [
          ...prev,
          {
            cartKey,
            productId: product.id,
            name: product.name,
            image: product.image,
            unitPrice,
            quantity: 1,
            size,
            ice,
            sugar,
          },
        ];
      });
    },
    [isAccountSuspended, trackInteraction]
  );

  const handleAddCombo = useCallback(() => {
    if (isAccountSuspended) {
      setSnackbarMessage(
        'Tài khoản của bạn đã bị khóa đặt hàng do vi phạm chính sách nhận hàng nhiều lần.'
      );
      return;
    }
    const tea = PRODUCTS.find((p) => p.id === 'tra-dao-cam-sa')!;
    const cookie = PRODUCTS.find((p) => p.id === 'banh-quy-bo-vani')!;
    setCart((prev) => [
      ...prev,
      {
        cartKey: `${tea.id}__M__70% đá__50% đường__combo_${Date.now()}`,
        productId: tea.id,
        name: 'Set Chiều An Yên (Trà Đào Cam Sả + Bánh Quy)',
        image: tea.image,
        unitPrice: 75000,
        quantity: 1,
        size: 'Size M • 70% đá • 50% đường',
        ice: cookie.name,
      },
    ]);
    openSideCartForProduct(tea, 'Set Chiều An Yên (+ Bánh quy bơ vani) · 75.000đ');
  }, [isAccountSuspended, openSideCartForProduct]);

  const handleAddPerfectCombo = useCallback(
    (drink: Product, pastry: Product, bundlePrice: number) => {
      if (isAccountSuspended) {
        setSnackbarMessage(
          'Tài khoản của bạn đã bị khóa đặt hàng do vi phạm chính sách nhận hàng nhiều lần.'
        );
        return;
      }
      const cartKey = `combo__${drink.id}__${pastry.id}`;
      setCart((prev) => {
        const existing = prev.find((i) => i.cartKey === cartKey);
        if (existing) {
          return prev.map((i) =>
            i.cartKey === cartKey ? { ...i, quantity: i.quantity + 1 } : i
          );
        }
        return [
          ...prev,
          {
            cartKey,
            productId: drink.id,
            name: `Combo Hoàn Hảo (${drink.name} + ${pastry.name})`,
            image: drink.image,
            unitPrice: bundlePrice,
            quantity: 1,
            size: `Size M • 50% đường · Kèm ${pastry.name}`,
          },
        ];
      });
      openSideCartForProduct(
        drink,
        `Combo kèm ${pastry.name} · ${bundlePrice.toLocaleString('vi-VN')}đ`
      );
    },
    [isAccountSuspended, openSideCartForProduct]
  );

  const handleAddCrossSellBundle = useCallback(
    (
      mainProduct: Product,
      mainOptions: {
        size?: string;
        ice?: string;
        sugar?: string;
        unitPrice: number;
        quantity: number;
      },
      extraProducts: Product[]
    ) => {
      if (isAccountSuspended) {
        setSnackbarMessage(
          'Tài khoản của bạn đã bị khóa đặt hàng do vi phạm chính sách nhận hàng nhiều lần.'
        );
        return;
      }
      trackInteraction(mainProduct.id, 'add_to_cart', 'detail', false);
      extraProducts.forEach((p) => {
        trackInteraction(p.id, 'add_to_cart', 'detail', true);
      });

      setCart((prev) => {
        const next = [...prev];
        const mainKey = [
          mainProduct.id,
          mainOptions.size || 'Std',
          mainOptions.ice || '',
          mainOptions.sugar || '',
        ]
          .filter(Boolean)
          .join('__');

        const mainIdx = next.findIndex((i) => i.cartKey === mainKey);
        if (mainIdx !== -1) {
          next[mainIdx] = {
            ...next[mainIdx],
            quantity: next[mainIdx].quantity + mainOptions.quantity,
          };
        } else {
          next.push({
            cartKey: mainKey,
            productId: mainProduct.id,
            name: mainProduct.name,
            image: mainProduct.image,
            unitPrice: mainOptions.unitPrice,
            quantity: mainOptions.quantity,
            size: mainOptions.size,
            ice: mainOptions.ice,
            sugar: mainOptions.sugar,
          });
        }

        for (const extra of extraProducts) {
          const defaultSize = extra.sizes ? extra.sizes[1] || extra.sizes[0] : undefined;
          const unitPrice = defaultSize ? defaultSize.price : extra.basePrice;
          const size = defaultSize?.label;
          const ice = extra.isDrinkCustomizable ? '70% đá' : undefined;
          const sugar = extra.isDrinkCustomizable ? '50% đường' : undefined;
          const extraKey = [extra.id, size || 'Std', ice || '', sugar || '']
            .filter(Boolean)
            .join('__');

          const exIdx = next.findIndex((i) => i.cartKey === extraKey);
          if (exIdx !== -1) {
            next[exIdx] = {
              ...next[exIdx],
              quantity: next[exIdx].quantity + 1,
            };
          } else {
            next.push({
              cartKey: extraKey,
              productId: extra.id,
              name: extra.name,
              image: extra.image,
              unitPrice,
              quantity: 1,
              size,
              ice,
              sugar,
            });
          }
        }
        return next;
      });

      const bundleSum =
        mainOptions.unitPrice * mainOptions.quantity +
        extraProducts.reduce((sum, p) => {
          const defaultSize = p.sizes ? p.sizes[1] || p.sizes[0] : undefined;
          return sum + (defaultSize ? defaultSize.price : p.basePrice);
        }, 0);

      openSideCartForProduct(
        mainProduct,
        `Combo ${1 + extraProducts.length} món · ${bundleSum.toLocaleString('vi-VN')}đ`
      );
    },
    [isAccountSuspended, openSideCartForProduct, trackInteraction]
  );

  const handleUpdateQty = useCallback((cartKey: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.cartKey === cartKey
            ? { ...item, quantity: item.quantity + delta }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  }, []);

  const handleRemoveCartItem = useCallback((cartKey: string) => {
    setCart((prev) => prev.filter((i) => i.cartKey !== cartKey));
  }, []);

  const handleClearCart = useCallback(() => {
    setCart([]);
    setSnackbarMessage('Đã làm trống giỏ hàng.');
  }, []);

  const buildOrderDate = () => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(now.getHours())}:${pad(now.getMinutes())} - ${pad(
      now.getDate()
    )}/${pad(now.getMonth() + 1)}/${now.getFullYear()}`;
  };

  const recordOrderForAdmin = useCallback(
    async (
      newOrder: Order,
      pointsEarned = 0,
      pointsSpent = 0
    ): Promise<{
      ok: boolean;
      error?: string;
      trackingToken?: string | null;
      accountWarning?: string | null;
      accountStatus?: AccountStatus;
      violationCount?: number;
    }> => {
      try {
        const res = await fetch('/api/orders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(newOrder),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (res.status === 403 && data?.accountStatus === 'suspended') {
            const normOrderPhone = normalizePhoneDigits(newOrder.recipientPhone);
            if (
              user.isSignedIn &&
              (user.id === newOrder.userId || normalizePhoneDigits(user.phone) === normOrderPhone)
            ) {
              setUser((prev) => ({
                ...prev,
                accountStatus: 'suspended',
                violationCount:
                  typeof data.violationCount === 'number'
                    ? data.violationCount
                    : prev.violationCount ?? 3,
              }));
            }
          }
          return {
            ok: false,
            error:
              data?.error ||
              'Tài khoản của bạn đã bị khóa do vi phạm chính sách nhận hàng nhiều lần. Vui lòng liên hệ hotline để được hỗ trợ.',
            accountStatus: data?.accountStatus,
            violationCount: data?.violationCount,
          };
        }

        setAllStoreOrders((prev) => [newOrder, ...prev]);
        newOrder.items.forEach((it) => {
          const isRec =
            it.optionsSummary.includes('Gợi ý') || it.optionsSummary.includes('Combo');
          trackInteraction(
            it.productId,
            'purchase',
            isRec ? 'side_cart' : 'menu',
            isRec
          );
        });
        const normPhone = normalizePhoneDigits(newOrder.recipientPhone);
        if (newOrder.userId) {
          setManagedCustomers((prev) => {
            const exists = prev.some(
              (c) =>
                (newOrder.userId && c.id === newOrder.userId) ||
                normalizePhoneDigits(c.phone) === normPhone
            );
            if (exists) {
              return prev.map((c) =>
                (newOrder.userId && c.id === newOrder.userId) ||
                normalizePhoneDigits(c.phone) === normPhone
                  ? {
                      ...c,
                      points: Math.max(0, c.points - pointsSpent) + pointsEarned,
                      favoriteDrink: newOrder.items[0]?.name || c.favoriteDrink,
                    }
                  : c
              );
            }
            return [
              {
                id: newOrder.userId || `cus-${Date.now()}`,
                name: newOrder.recipientName,
                phone: normPhone,
                email: newOrder.recipientEmail || 'khachhang@dau.vn',
                tier: 'Thành viên DAU Mới',
                points: pointsEarned,
                status: 'active',
                violationCount: 0,
                accountStatus: 'active',
                joinedDate: newOrder.date.split(' - ')[1] || 'Hôm nay',
                favoriteDrink: newOrder.items[0]?.name || 'Trà Đào Cam Sả',
                tasteTags: ['#ÍtĐường', '#TràTráiCây'],
              },
              ...prev,
            ];
          });
        }

        return {
          ok: true,
          trackingToken: data?.trackingToken || data?.order?.trackingToken || null,
          accountWarning: data?.accountWarning ?? null,
        };
      } catch {
        return {
          ok: false,
          error: 'Không thể kết nối máy chủ để tạo đơn hàng. Vui lòng thử lại.',
        };
      }
    },
    [trackInteraction, user.id, user.isSignedIn, user.phone]
  );

  const handleCheckoutMember = useCallback(
    async (payload: {
      address: Address;
      paymentMethod: string;
      recipientEmail?: string;
      voucherCode: string;
      discount: number;
      shippingFee: number;
      subtotal: number;
      total: number;
      earnedPoints: number;
      deliverySpeedNote?: string;
      pointsUsed?: number;
      deferCartClear?: boolean;
    }): Promise<CheckoutActionResult> => {
      if (cart.length === 0) {
        return { ok: false, error: 'Giỏ hàng đang trống.' };
      }
      if (isAccountSuspended) {
        return {
          ok: false,
          error:
            'Tài khoản của bạn đã bị khóa do vi phạm chính sách nhận hàng nhiều lần. Vui lòng liên hệ hotline để được hỗ trợ.',
        };
      }

      const uniqueSuffix = `${Date.now().toString().slice(-6)}${Math.floor(10 + Math.random() * 89)}`;
      const newOrderId = `#DAU${uniqueSuffix}`;
      const nowIso = new Date().toISOString();

      const newOrder: Order = {
        id: newOrderId,
        userId: user.id,
        isGuestOrder: false,
        date: buildOrderDate(),
        status: 'pending',
        statusLabel: ORDER_STATUS_META.pending.label,
        timeline: [
          {
            status: 'pending',
            time: nowIso,
            message: 'Đơn hàng đã được tạo, chờ nhân viên xác nhận',
          },
        ],
        items: cart.map((item) => ({
          productId: item.productId,
          name: item.name,
          image: item.image,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          optionsSummary:
            [
              item.size,
              item.ice,
              item.sugar,
              ...(item.toppings || []),
              ...(item.addons || []),
            ]
              .filter(Boolean)
              .join(' • ') || 'Phần tiêu chuẩn',
        })),
        subtotal: payload.subtotal,
        shippingFee: payload.shippingFee,
        discount: payload.discount,
        promotionCode: payload.voucherCode || null,
        total: payload.total,
        paymentMethod: payload.paymentMethod,
        recipientName: payload.address.recipientName,
        recipientPhone: payload.address.phone,
        recipientEmail: payload.recipientEmail?.trim() || null,
        deliveryAddress: `${payload.address.street}${payload.address.wardDistrictCity ? `, ${payload.address.wardDistrictCity}` : ''}`,
        deliverySpeedNote:
          payload.deliverySpeedNote || 'Dự kiến giao trong 25–35 phút (Đóng gói Xanh)',
      };

      const submitResult = await recordOrderForAdmin(
        newOrder,
        payload.earnedPoints,
        payload.pointsUsed || 0
      );
      if (!submitResult.ok) {
        if (submitResult.error) setSnackbarMessage(submitResult.error);
        return { ok: false, error: submitResult.error };
      }

      setAddresses((prev) => (prev.length > 0 ? prev : [payload.address]));
      setOrders((prev) => [newOrder, ...prev]);
      setActivityOrderId(newOrderId);
      if (!payload.deferCartClear) {
        setCart([]);
      }
      setGuestReceipt(null);
      setUser((prev) => ({
        ...prev,
        points: Math.max(0, prev.points - (payload.pointsUsed || 0)) + payload.earnedPoints,
        tasteMatchPercent: Math.min(99, prev.tasteMatchPercent + 2),
      }));

      if (!payload.deferCartClear) {
        setSnackbarMessage(
          submitResult.accountWarning
            ? `Đặt đơn ${newOrderId} thành công! ${submitResult.accountWarning}`
            : `Đặt đơn ${newOrderId} thành công! +${payload.earnedPoints} điểm DAU Points.`
        );
        setPostPurchaseToast({
          visible: true,
          orderId: newOrderId,
          keyId: Date.now(),
        });
      }
      return {
        ok: true,
        orderId: newOrderId,
        trackingToken: submitResult.trackingToken ?? null,
        accountWarning: submitResult.accountWarning ?? null,
      };
    },
    [cart, isAccountSuspended, recordOrderForAdmin, user.id]
  );

  const handleCheckoutGuestCreateMember = useCallback(
    async (payload: {
      guestName: string;
      guestPhone: string;
      guestStreet: string;
      guestEmail?: string;
      paymentMethod: string;
      voucherCode: string;
      discount: number;
      shippingFee: number;
      subtotal: number;
      total: number;
      earnedPoints: number;
      deliverySpeedNote?: string;
      deferCartClear?: boolean;
    }): Promise<CheckoutActionResult> => {
      if (cart.length === 0) {
        return { ok: false, error: 'Giỏ hàng đang trống.' };
      }

      const isDemoReturningPhone = payload.guestPhone === '0908123456';
      const createdUserId = isDemoReturningPhone ? 'cus-01' : `usr-${Date.now()}`;
      const baseOrders = isDemoReturningPhone ? orders : [];
      const uniqueSuffix = `${Date.now().toString().slice(-6)}${Math.floor(10 + Math.random() * 89)}`;
      const newOrderId = `#DAU${uniqueSuffix}`;
      const nowIso = new Date().toISOString();

      const newAddress: Address = {
        id: `addr-${Date.now()}`,
        label: 'Địa chỉ giao hàng',
        icon: 'home',
        recipientName: payload.guestName,
        phone: payload.guestPhone,
        street: payload.guestStreet,
        wardDistrictCity: 'TP.HCM',
        isDefault: true,
      };

      const newOrder: Order = {
        id: newOrderId,
        userId: createdUserId,
        isGuestOrder: false,
        date: buildOrderDate(),
        status: 'pending',
        statusLabel: ORDER_STATUS_META.pending.label,
        timeline: [
          {
            status: 'pending',
            time: nowIso,
            message: 'Đơn hàng đã được tạo, chờ nhân viên xác nhận',
          },
        ],
        items: cart.map((item) => ({
          productId: item.productId,
          name: item.name,
          image: item.image,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          optionsSummary:
            [
              item.size,
              item.ice,
              item.sugar,
              ...(item.toppings || []),
              ...(item.addons || []),
            ]
              .filter(Boolean)
              .join(' • ') || 'Phần tiêu chuẩn',
        })),
        subtotal: payload.subtotal,
        shippingFee: payload.shippingFee,
        discount: payload.discount,
        promotionCode: payload.voucherCode || null,
        total: payload.total,
        paymentMethod: payload.paymentMethod,
        recipientName: payload.guestName,
        recipientPhone: payload.guestPhone,
        recipientEmail: payload.guestEmail?.trim() || null,
        deliveryAddress: payload.guestStreet,
        deliverySpeedNote:
          payload.deliverySpeedNote || 'Dự kiến giao trong 25–35 phút (Đóng gói Xanh)',
      };

      const submitResult = await recordOrderForAdmin(newOrder, payload.earnedPoints, 0);
      if (!submitResult.ok) {
        if (submitResult.error) setSnackbarMessage(submitResult.error);
        return { ok: false, error: submitResult.error };
      }

      setAddresses((prev) => [newAddress, ...prev.map((a) => ({ ...a, isDefault: false }))]);
      setOrders([newOrder, ...baseOrders]);
      setActivityOrderId(newOrderId);
      mergeGuestSession(createdUserId);
      if (!payload.deferCartClear) {
        setCart([]);
      }
      setGuestReceipt(null);
      setUser((prev) => ({
        ...prev,
        id: createdUserId,
        role: 'customer',
        name: payload.guestName,
        phone: payload.guestPhone,
        email: payload.guestEmail?.trim() || prev.email,
        isSignedIn: true,
        points: isDemoReturningPhone ? prev.points + payload.earnedPoints : payload.earnedPoints,
        tier: isDemoReturningPhone ? prev.tier : 'Thành viên DAU Mới',
        tasteMatchPercent: isDemoReturningPhone ? Math.min(99, prev.tasteMatchPercent + 2) : 88,
      }));

      if (!payload.deferCartClear) {
        setSnackbarMessage(
          `Đã tạo tài khoản ${payload.guestName} & hoàn tất đơn ${newOrderId}! Tích lũy ngay +${payload.earnedPoints} điểm.`
        );
        setPostPurchaseToast({
          visible: true,
          orderId: newOrderId,
          keyId: Date.now(),
        });
      }
      return {
        ok: true,
        orderId: newOrderId,
        trackingToken: submitResult.trackingToken ?? null,
        accountWarning: submitResult.accountWarning ?? null,
      };
    },
    [cart, mergeGuestSession, orders, recordOrderForAdmin]
  );

  const handleCheckoutGuestOnly = useCallback(
    async (payload: {
      guestName: string;
      guestPhone: string;
      guestStreet: string;
      guestEmail?: string;
      paymentMethod: string;
      voucherCode: string;
      discount: number;
      shippingFee: number;
      subtotal: number;
      total: number;
      itemCount: number;
      deliverySpeedNote?: string;
      deferCartClear?: boolean;
    }): Promise<CheckoutActionResult> => {
      if (cart.length === 0) {
        return { ok: false, error: 'Giỏ hàng đang trống.' };
      }
      const uniqueSuffix = `${Date.now().toString().slice(-6)}${Math.floor(10 + Math.random() * 89)}`;
      const guestOrderCode = `#GUEST${uniqueSuffix}`;
      const nowIso = new Date().toISOString();
      const normalizedEmail = payload.guestEmail?.trim() || null;
      const guestOrder: Order = {
        id: guestOrderCode,
        userId: null,
        guestSessionId,
        isGuestOrder: true,
        date: buildOrderDate(),
        status: 'pending',
        statusLabel: ORDER_STATUS_META.pending.label,
        timeline: [
          {
            status: 'pending',
            time: nowIso,
            message: 'Đơn hàng đã được tạo, chờ nhân viên xác nhận',
          },
        ],
        items: cart.map((item) => ({
          productId: item.productId,
          name: item.name,
          image: item.image,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          optionsSummary:
            [
              item.size,
              item.ice,
              item.sugar,
              ...(item.toppings || []),
              ...(item.addons || []),
            ]
              .filter(Boolean)
              .join(' • ') || 'Phần tiêu chuẩn',
        })),
        subtotal: payload.subtotal,
        shippingFee: payload.shippingFee,
        discount: payload.discount,
        promotionCode: payload.voucherCode || null,
        total: payload.total,
        paymentMethod: payload.paymentMethod,
        recipientName: payload.guestName,
        recipientPhone: payload.guestPhone,
        recipientEmail: normalizedEmail,
        deliveryAddress: payload.guestStreet,
        deliverySpeedNote: payload.deliverySpeedNote,
      };

      const submitResult = await recordOrderForAdmin(guestOrder, 0, 0);
      if (!submitResult.ok) {
        if (submitResult.error) setSnackbarMessage(submitResult.error);
        return { ok: false, error: submitResult.error };
      }

      const returnedToken = submitResult.trackingToken ?? null;
      setActivityOrderId(guestOrderCode);
      setTrackingToken(returnedToken);
      if (returnedToken) {
        try {
          const raw = sessionStorage.getItem('dau_guest_tracking_tokens');
          const parsed = raw ? (JSON.parse(raw) as Record<string, string>) : {};
          parsed[guestOrderCode] = returnedToken;
          parsed[guestOrderCode.replace(/^#/, '').toLowerCase()] = returnedToken;
          sessionStorage.setItem('dau_guest_tracking_tokens', JSON.stringify(parsed));
        } catch {
          // ignore storage errors
        }
      }
      if (!payload.deferCartClear) {
        setCart([]);
      }
      setGuestReceipt({
        orderCode: guestOrderCode,
        recipientName: payload.guestName,
        phone: payload.guestPhone,
        email: normalizedEmail,
        addressText: payload.guestStreet,
        paymentMethod: payload.paymentMethod,
        total: payload.total,
        itemCount: payload.itemCount,
      });
      if (!payload.deferCartClear) {
        setSnackbarMessage(
          normalizedEmail
            ? `Đặt đơn ${guestOrderCode} thành công! Hóa đơn VNPay đã gửi tới ${normalizedEmail}.`
            : `Đơn ${guestOrderCode} đã gửi đến quán. Đang mở trang theo dõi đơn hàng!`
        );
      }
      return {
        ok: true,
        orderId: guestOrderCode,
        trackingToken: returnedToken,
        accountWarning: submitResult.accountWarning ?? null,
      };
    },
    [cart, guestSessionId, recordOrderForAdmin]
  );

  const handleReorder = useCallback(
    (order: Order) => {
      if (isAccountSuspended) {
        setSnackbarMessage(
          'Tài khoản của bạn đã bị khóa đặt hàng do vi phạm chính sách nhận hàng nhiều lần.'
        );
        return;
      }
      setCart((prev) => {
        const next = [...prev];
        for (const item of order.items) {
          const key = `${item.productId}__reorder__${item.optionsSummary}`;
          const existing = next.find((c) => c.cartKey === key);
          if (existing) {
            existing.quantity += item.quantity;
          } else {
            next.push({
              cartKey: key,
              productId: item.productId,
              name: item.name,
              image: item.image,
              unitPrice: item.unitPrice,
              quantity: item.quantity,
              size: item.optionsSummary,
            });
          }
        }
        return next;
      });
      setSnackbarMessage(`Đã thêm lại các món từ đơn ${order.id} vào giỏ hàng!`);
      navigate('cart');
    },
    [isAccountSuspended, navigate]
  );

  const handleDownloadReceipt = useCallback((order: Order) => {
    setSnackbarMessage(`Đã xuất hóa đơn VAT điện tử cho đơn ${order.id}.`);
  }, []);

  const handleToggleWishlist = useCallback((productId: string) => {
    setWishlistIds((prev) => {
      const exists = prev.includes(productId);
      setSnackbarMessage(
        exists ? 'Đã bỏ khỏi danh sách yêu thích.' : 'Đã thêm vào danh sách yêu thích ♥'
      );
      return exists ? prev.filter((id) => id !== productId) : [...prev, productId];
    });
  }, []);

  const handleAddReview = useCallback(
    (productId: string, rating: number, comment: string, authorName: string) => {
      const newRev: ProductReview = {
        id: `rev-${Date.now()}`,
        author: authorName,
        avatarInitial: authorName.trim().charAt(0).toUpperCase() || 'A',
        rating,
        date: 'Vừa xong',
        variantNote: 'Size M • 70% Đá • 50% Đường',
        comment,
        helpfulCount: 0,
        isVerified: true,
      };
      setReviewsByProduct((prev) => ({
        ...prev,
        [productId]: [newRev, ...(prev[productId] || [])],
      }));
      setSnackbarMessage('Cảm ơn bạn đã gửi đánh giá cho DAU!');
    },
    []
  );

  const handleHelpfulReview = useCallback((productId: string, reviewId: string) => {
    setReviewsByProduct((prev) => ({
      ...prev,
      [productId]: (prev[productId] || []).map((r) =>
        r.id === reviewId ? { ...r, helpfulCount: r.helpfulCount + 1 } : r
      ),
    }));
  }, []);

  const handleSaveAddress = useCallback(
    (addrData: Omit<Address, 'id'>, existingId?: string) => {
      setAddresses((prev) => {
        let updated = prev.map((a) =>
          addrData.isDefault ? { ...a, isDefault: false } : a
        );
        if (existingId) {
          updated = updated.map((a) =>
            a.id === existingId ? { ...addrData, id: existingId } : a
          );
        } else {
          updated = [
            ...updated,
            {
              ...addrData,
              id: `addr-${Date.now()}`,
              isDefault: updated.length === 0 ? true : addrData.isDefault,
            },
          ];
        }
        return updated;
      });
      setSnackbarMessage(
        existingId ? 'Đã cập nhật địa chỉ nhận hàng.' : 'Đã thêm địa chỉ nhận hàng mới!'
      );
    },
    []
  );

  const handleDeleteAddress = useCallback((id: string) => {
    setAddresses((prev) => {
      const remaining = prev.filter((a) => a.id !== id);
      if (remaining.length > 0 && !remaining.some((a) => a.isDefault)) {
        remaining[0] = { ...remaining[0], isDefault: true };
      }
      return remaining;
    });
    setSnackbarMessage('Đã xóa địa chỉ khỏi sổ địa chỉ.');
  }, []);

  const handleSetDefaultAddress = useCallback((id: string) => {
    setAddresses((prev) => prev.map((a) => ({ ...a, isDefault: a.id === id })));
    setSnackbarMessage('Đã đổi địa chỉ giao hàng mặc định.');
  }, []);

  const handleAuthSuccess = useCallback(
    (payload: {
      phone: string;
      password?: string;
      name?: string;
      isNewRegistration?: boolean;
      provider?: 'phone' | 'google' | 'facebook';
      serverUser?: ManagedCustomerRecord;
      accountWarning?: string | null;
    }) => {
      const normalized = normalizePhoneDigits(payload.phone);
      const adminCheck = verifyAdminCredentials(normalized, payload.password || '');

      if (adminCheck.isValid) {
        setUser((prev) => ({
          ...prev,
          id: 'adm-01',
          role: 'admin',
          name: ADMIN_CREDENTIALS.name,
          phone: ADMIN_CREDENTIALS.phone,
          email: ADMIN_CREDENTIALS.email,
          tier: 'Quản trị viên DAU',
          isSignedIn: true,
        }));
        setSnackbarMessage('Đăng nhập Quản trị viên thành công — Đang mở Bảng điều khiển DAU.');
        navigate('admin');
        return;
      }

      const existingCustomer = managedCustomers.find(
        (c) => normalizePhoneDigits(c.phone) === normalized
      );
      const serverUser = payload.serverUser;
      const resolvedAccountStatus: AccountStatus =
        serverUser?.accountStatus ?? existingCustomer?.accountStatus ?? 'active';
      const resolvedViolationCount =
        serverUser?.violationCount ?? existingCustomer?.violationCount ?? 0;

      if (
        resolvedAccountStatus === 'suspended' ||
        (existingCustomer && existingCustomer.status === 'locked' && !serverUser)
      ) {
        setSnackbarMessage(
          'Tài khoản của bạn đã bị khóa do vi phạm chính sách nhận hàng nhiều lần. Vui lòng liên hệ hotline để được hỗ trợ.'
        );
        return;
      }

      const isNewUser = Boolean(payload.isNewRegistration && normalized !== '0908123456');

      if (isNewUser) {
        const newUserId = serverUser?.id || `usr-${Date.now()}`;
        const finalName = serverUser?.name || payload.name || 'Thành viên DAU';
        setUser((prev) => ({
          ...prev,
          id: newUserId,
          role: 'customer',
          name: finalName,
          phone: normalized,
          isSignedIn: true,
          points: serverUser?.points ?? 50,
          tier: serverUser?.tier || 'Thành viên DAU Mới',
          tasteMatchPercent: 85,
          tasteTags: serverUser?.tasteTags || [],
          tastePreferences: serverUser?.tastePreferences,
          onboardingCompleted: false,
          violationCount: resolvedViolationCount,
          accountStatus: resolvedAccountStatus,
        }));
        setOrders([]);
        if (!existingCustomer) {
          setManagedCustomers((prev) => [
            serverUser || {
              id: newUserId,
              name: finalName,
              phone: normalized,
              email: 'member@dau.vn',
              tier: 'Thành viên DAU Mới',
              points: 50,
              status: 'active',
              violationCount: 0,
              accountStatus: 'active',
              joinedDate: new Date().toLocaleDateString('vi-VN'),
              favoriteDrink: 'Chưa đặt món',
              tasteTags: [],
            },
            ...prev,
          ]);
        }
        mergeGuestSession(newUserId);
        setShowOnboardingQuiz(true);
        setSnackbarMessage(
          `Đăng ký thành công! Chào mừng ${finalName} gia nhập DAU Club (+50 điểm chào mừng).`
        );
      } else {
        const resolvedUserId =
          serverUser?.id ||
          existingCustomer?.id ||
          (normalized === '0908123456' || payload.provider
            ? 'cus-01'
            : `usr-${normalized || Date.now()}`);
        const finalName =
          payload.name ||
          serverUser?.name ||
          existingCustomer?.name ||
          (normalized === '0908123456' || payload.provider
            ? INITIAL_USER_PROFILE.name
            : 'Thành viên DAU');
        const isDemoCustomer = normalized === '0908123456' || Boolean(payload.provider);
        setUser((prev) => ({
          ...prev,
          id: resolvedUserId,
          role: 'customer',
          name: finalName,
          phone: normalized || serverUser?.phone || INITIAL_USER_PROFILE.phone,
          email:
            serverUser?.email ||
            existingCustomer?.email ||
            (isDemoCustomer ? INITIAL_USER_PROFILE.email : prev.email || 'member@dau.vn'),
          birthday: isDemoCustomer ? INITIAL_USER_PROFILE.birthday : prev.birthday,
          gender: isDemoCustomer ? INITIAL_USER_PROFILE.gender : prev.gender,
          avatar: INITIAL_USER_PROFILE.avatar,
          isSignedIn: true,
          points:
            serverUser?.points ??
            existingCustomer?.points ??
            (isDemoCustomer ? INITIAL_USER_PROFILE.points : prev.points),
          tier:
            serverUser?.tier ??
            existingCustomer?.tier ??
            (isDemoCustomer ? INITIAL_USER_PROFILE.tier : 'Thành viên DAU Mới'),
          tasteTags:
            serverUser?.tasteTags && serverUser.tasteTags.length > 0
              ? serverUser.tasteTags
              : existingCustomer?.tasteTags && existingCustomer.tasteTags.length > 0
              ? existingCustomer.tasteTags
              : isDemoCustomer
              ? INITIAL_USER_PROFILE.tasteTags
              : prev.tasteTags,
          tastePreferences:
            serverUser?.tastePreferences ??
            existingCustomer?.tastePreferences ??
            (resolvedUserId === 'cus-01'
              ? INITIAL_USER_PROFILE.tastePreferences
              : prev.tastePreferences),
          violationCount: resolvedViolationCount,
          accountStatus: resolvedAccountStatus,
        }));
        if (serverUser && !existingCustomer) {
          setManagedCustomers((prev) => [serverUser, ...prev]);
        }
        const ownedFromStore = allStoreOrders.filter((o) => {
          if (o.userId && o.userId === resolvedUserId) return true;
          const ordPhone = normalizePhoneDigits(o.recipientPhone);
          return Boolean(normalized && ordPhone && ordPhone === normalized);
        });
        if (isDemoCustomer) {
          setOrders((prev) => {
            const base = prev.length > 0 ? prev : INITIAL_ORDERS;
            const ids = new Set(base.map((o) => o.id));
            return [...ownedFromStore.filter((o) => !ids.has(o.id)), ...base];
          });
          setAddresses((prev) => (prev.length > 0 ? prev : INITIAL_ADDRESSES));
        } else if (ownedFromStore.length > 0) {
          setOrders(ownedFromStore);
        }
        mergeGuestSession(resolvedUserId);
        setSnackbarMessage(
          payload.accountWarning
            ? `Chào mừng ${finalName}! ${payload.accountWarning}`
            : `Chào mừng ${finalName} quay trở lại DAU Club!`
        );
      }
      navigate('home');
    },
    [allStoreOrders, managedCustomers, mergeGuestSession, navigate]
  );

  const handleStaffAuthSuccess = useCallback(
    (
      staffUser: { id: string; name: string; phone: string; role: 'staff' | 'admin' },
      token: string
    ) => {
      setStaffToken(token);
      try {
        sessionStorage.setItem('dau_staff_session_token', token);
      } catch {
        // ignore storage errors
      }
      const isAdmin = staffUser.role === 'admin';
      setUser((prev) => ({
        ...prev,
        id: staffUser.id,
        role: staffUser.role,
        name: staffUser.name,
        phone: staffUser.phone,
        tier: isAdmin ? 'Quản trị viên DAU' : 'Nhân viên DAU Tea',
        isSignedIn: true,
      }));
      setSnackbarMessage(
        isAdmin
          ? 'Đăng nhập Quản trị viên thành công — Đang mở Bảng điều khiển DAU.'
          : `Xin chào ${staffUser.name} — Đang mở Staff Dashboard.`
      );
      navigate(isAdmin ? 'admin' : 'staff');
    },
    [navigate]
  );

  const handleClearSessionToken = useCallback(() => {
    setStaffToken(null);
    try {
      sessionStorage.removeItem('dau_staff_session_token');
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleSignOut = useCallback(() => {
    handleClearSessionToken();
    try {
      sessionStorage.clear();
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
    setUser(createGuestUserProfile(guestSessionId));
    setOrders([]);
    setAddresses([]);
    setActivityOrderId(null);
    setGuestReceipt(null);
    setPostPurchaseToast(null);
    setWishlistIds([]);
    setSideCartOpen(false);
    setSearchOpen(false);
    setCustomizingProduct(null);
    setNotifications([]);
    setUnreadNotificationCount(0);
    setSnackbarMessage('Đã đăng xuất — đã chuyển về Trang chủ (Chế độ Khách vãng lai).');
    navigate('home');
  }, [guestSessionId, handleClearSessionToken, navigate]);

  const handleMarkNotificationRead = useCallback(
    (notifId: number | string) => {
      let decremented = false;
      setNotifications((prev) =>
        prev.map((n) => {
          if (String(n.id) === String(notifId) && !n.isRead) {
            decremented = true;
            return { ...n, isRead: true };
          }
          return n;
        })
      );
      if (decremented) {
        setUnreadNotificationCount((c) => Math.max(0, c - 1));
      }

      const isBackofficeUser =
        user.isSignedIn && (user.role === 'admin' || user.role === 'staff');
      if (isBackofficeUser && !staffToken) return;
      const targetRole: 'customer' | 'staff' | 'admin' = isBackofficeUser
        ? (user.role as 'staff' | 'admin')
        : 'customer';
      const targetUserId = user.isSignedIn ? user.id : guestSessionId;
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(isBackofficeUser && staffToken ? { Authorization: `Bearer ${staffToken}` } : {}),
      };

      fetch(
        `/api/notifications/${encodeURIComponent(String(notifId))}/read?userId=${encodeURIComponent(
          targetUserId
        )}&role=${encodeURIComponent(targetRole)}`,
        {
          method: 'PATCH',
          headers,
          body: JSON.stringify({ userId: targetUserId, role: targetRole }),
        }
      ).catch(() => undefined);
    },
    [guestSessionId, staffToken, user.id, user.isSignedIn, user.role]
  );

  const handleMarkAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadNotificationCount(0);

    const isBackofficeUser =
      user.isSignedIn && (user.role === 'admin' || user.role === 'staff');
    if (isBackofficeUser && !staffToken) return;
    const targetRole: 'customer' | 'staff' | 'admin' = isBackofficeUser
      ? (user.role as 'staff' | 'admin')
      : 'customer';
    const targetUserId = user.isSignedIn ? user.id : guestSessionId;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(isBackofficeUser && staffToken ? { Authorization: `Bearer ${staffToken}` } : {}),
    };

    fetch(
      `/api/notifications/read-all?userId=${encodeURIComponent(
        targetUserId
      )}&role=${encodeURIComponent(targetRole)}`,
      {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ userId: targetUserId, role: targetRole }),
      }
    ).catch(() => undefined);
  }, [guestSessionId, staffToken, user.id, user.isSignedIn, user.role]);

  const handleNotificationClick = useCallback(
    (notif: AppNotification) => {
      if (notif.orderId) {
        if (user.role === 'staff') {
          navigate('staff');
          return;
        }
        if (user.role === 'admin') {
          navigate('admin');
          return;
        }
        if (user.isSignedIn) {
          handleNavigateActivity(notif.orderId);
          return;
        }
        navigate('menu');
        return;
      }

      if (notif.type === 'alert') {
        if (user.role === 'admin') {
          navigate('admin');
        } else if (user.isSignedIn) {
          navigate('account-profile');
        } else {
          navigate('auth');
        }
        return;
      }

      if (notif.type === 'promo') {
        if (notif.promoCode) {
          setSnackbarMessage(`Gợi ý: Nhập mã ${notif.promoCode} tại Giỏ hàng để nhận ưu đãi!`);
        }
        navigate(cart.length > 0 ? 'cart' : 'menu');
      }
    },
    [cart.length, handleNavigateActivity, navigate, user.isSignedIn, user.role]
  );

  const handleAddProductAdmin = useCallback((newProduct: Product) => {
    setProducts((prev) => [newProduct, ...prev]);
  }, []);

  const handleUpdateProductAdmin = useCallback((updatedProduct: Product) => {
    setProducts((prev) =>
      prev.map((p) => (p.id === updatedProduct.id ? updatedProduct : p))
    );
  }, []);

  const handleDeleteProductAdmin = useCallback((productId: string) => {
    setProducts((prev) => prev.filter((p) => p.id !== productId));
  }, []);

  const handleSyncOrderLocally = useCallback(
    (updatedOrder: Order) => {
      setAllStoreOrders((prev) => {
        const exists = prev.some((o) => o.id === updatedOrder.id);
        if (!exists) return [updatedOrder, ...prev];
        return prev.map((o) => (o.id === updatedOrder.id ? updatedOrder : o));
      });
      setOrders((prev) =>
        prev.map((o) => (o.id === updatedOrder.id ? updatedOrder : o))
      );
      void fetchNotifications(true);
    },
    [fetchNotifications]
  );

  const handleUpdateOrderStatusAdmin = useCallback(
    (orderId: string, status: OrderStatus) => {
      const nextLabel = ORDER_STATUS_META[status]?.label || status;
      setAllStoreOrders((prev) =>
        prev.map((o) =>
          o.id === orderId ? { ...o, status, statusLabel: nextLabel } : o
        )
      );
      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId ? { ...o, status, statusLabel: nextLabel } : o
        )
      );
      void fetchNotifications(true);
    },
    [fetchNotifications]
  );

  const handleUpdateCustomerAdmin = useCallback(
    (updated: ManagedCustomerRecord) => {
      setManagedCustomers((prev) =>
        prev.map((c) => (c.id === updated.id ? updated : c))
      );
    },
    []
  );

  const handleUpdateAlgorithmSettings = useCallback((next: AlgorithmSettings) => {
    setAlgorithmSettings(next);
    fetch('/api/recommend/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(next),
    }).catch(() => undefined);
  }, []);

  const activeProduct =
    products.find((p) => p.id === selectedProductId) || products[0] || PRODUCTS[0];
  const totalCartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const totalCartAmount = cart.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0
  );

  const isAdminWorkspace = route === 'admin' && user.isSignedIn && user.role === 'admin';
  const isStaffWorkspace = route === 'staff';
  const isBackofficeWorkspace = isAdminWorkspace || isStaffWorkspace;

  return (
    <div className="min-h-screen flex flex-col bg-zen-beige text-on-surface">
      {!isBackofficeWorkspace && (
        <Navbar
          currentRoute={route}
          onNavigate={navigate}
          cartCount={totalCartCount}
          user={user}
          onOpenSearch={() => setSearchOpen(true)}
          onOpenAuth={() => navigate('auth')}
          onSignOut={handleSignOut}
          onOpenSideCart={() => {
            setLastAddedProduct(null);
            setLastAddedNote(null);
            setSideCartOpen(true);
          }}
          notifications={notifications}
          unreadNotificationCount={unreadNotificationCount}
          notificationsLoading={notificationsLoading}
          onMarkNotificationRead={handleMarkNotificationRead}
          onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
          onClickNotification={handleNotificationClick}
        />
      )}

      <main className="flex-1">
        {route === 'home' && (
          <HomePage
            products={products}
            user={user}
            guestSessionId={guestSessionId}
            orders={orders}
            allOrders={allStoreOrders}
            algorithmSettings={algorithmSettings}
            disableOrdering={isAccountSuspended}
            onNavigate={navigate}
            onNavigateMenuCategory={handleNavigateMenuCategory}
            onSelectProduct={handleSelectProduct}
            onAddConfiguredProduct={(product, opts) =>
              handleAddToCart(product, opts, false)
            }
            onAddPerfectCombo={handleAddPerfectCombo}
            onQuickAdd={handleQuickAdd}
            onOpenAuth={() => navigate('auth')}
            onTrackInteraction={trackInteraction}
          />
        )}

        {route === 'menu' && (
          <MenuPage
            products={products}
            user={user}
            guestSessionId={guestSessionId}
            orders={orders}
            allOrders={allStoreOrders}
            algorithmSettings={algorithmSettings}
            initialCategory={menuCategory}
            disableOrdering={isAccountSuspended}
            onCategoryChange={setMenuCategory}
            onNavigate={navigate}
            onSelectProduct={handleSelectProduct}
            onOpenProductDetail={handleOpenProductDetailPage}
            onQuickAdd={handleQuickAdd}
            onTrackInteraction={trackInteraction}
          />
        )}

        {route === 'about' && <AboutPage onNavigate={navigate} />}

        {route === 'contact' && (
          <ContactPage onNotify={(msg) => setSnackbarMessage(msg)} />
        )}

        {route === 'for-you' && (
          <ForYouPage
            user={user}
            guestSessionId={guestSessionId}
            disableOrdering={isAccountSuspended}
            onSelectProduct={handleSelectProduct}
            onQuickAdd={handleQuickAdd}
            onUpdateTastePreferences={async (prefs: TastePreferences, silent = false) => {
              const response = await fetch('/api/user/preferences', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  userId: user.isSignedIn ? user.id : guestSessionId,
                  sessionId: guestSessionId,
                  tastePreferences: prefs,
                  tasteTags: user.tasteTags,
                }),
              });
              if (!response.ok) {
                throw new Error('Không thể lưu khẩu vị của bạn.');
              }
              setUser((prev) => ({
                ...prev,
                tastePreferences: prefs,
                onboardingCompleted: true,
              }));
              setManagedCustomers((prev) =>
                prev.map((c) =>
                  c.id === user.id ? { ...c, tastePreferences: prefs } : c
                )
              );
              if (!silent) {
                setSnackbarMessage('Đã lưu Gu của tôi & đồng bộ thuật toán gợi ý!');
              }
            }}
            onNavigate={navigate}
            onOpenAuth={() => navigate('auth')}
            onTrackInteraction={trackInteraction}
          />
        )}

        {route === 'swipe' && (
          <SwipeCardsPage
            user={user}
            guestSessionId={guestSessionId}
            onNavigate={navigate}
            onSwipeRecorded={(productId, action) => {
              const actorId = user.isSignedIn ? user.id : guestSessionId;
              const event: InteractionEvent = {
                id: `int-swipe-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
                user_id: actorId,
                product_id: productId,
                action,
                source: 'swipe',
                is_recommended: true,
                timestamp: new Date().toISOString(),
              };
              setInteractions((prev) => [event, ...prev].slice(0, 1200));
            }}
            onApplyTasteProfile={(inferredTags, inferredPrefs) => {
              const nextTags =
                inferredTags.length > 0 ? inferredTags : user.tasteTags;
              const nextPrefs = inferredPrefs || user.tastePreferences;
              setUser((prev) => ({
                ...prev,
                tasteTags: nextTags,
                tastePreferences: nextPrefs,
                onboardingCompleted: true,
              }));
              if (user.isSignedIn && user.id) {
                setManagedCustomers((prev) =>
                  prev.map((c) =>
                    c.id === user.id
                      ? {
                          ...c,
                          tasteTags: nextTags,
                          tastePreferences: nextPrefs,
                        }
                      : c
                  )
                );
                fetch('/api/user/preferences', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    userId: user.id,
                    tasteTags: nextTags,
                    tastePreferences: nextPrefs,
                  }),
                }).catch(() => undefined);
              }
              setSnackbarMessage('Đã ghi nhận gu của bạn! Hãy xem gợi ý mới.');
            }}
          />
        )}

        {route === 'product' && (
          <ProductDetailPage
            productId={selectedProductId}
            product={activeProduct}
            products={products}
            cartProductIds={cart.map((item) => item.productId)}
            allOrders={allStoreOrders}
            algorithmSettings={algorithmSettings}
            wishlistIds={wishlistIds}
            reviews={reviewsByProduct[activeProduct.id] || []}
            disableOrdering={isAccountSuspended}
            onToggleWishlist={handleToggleWishlist}
            onAddToCart={handleAddToCart}
            onAddCrossSellBundle={handleAddCrossSellBundle}
            onSelectProduct={handleSelectProduct}
            onQuickAdd={handleQuickAdd}
            onNavigate={navigate}
            onAddReview={handleAddReview}
            onHelpfulReview={handleHelpfulReview}
            onTrackInteraction={trackInteraction}
            userName={user.name}
          />
        )}

        {route === 'cart' && (
          <CartPage
            user={user}
            cart={cart}
            addresses={addresses}
            disableOrdering={isAccountSuspended}
            guestReceipt={guestReceipt}
            onDismissGuestReceipt={() => setGuestReceipt(null)}
            onUpdateQty={handleUpdateQty}
            onRemoveItem={handleRemoveCartItem}
            onClearCart={handleClearCart}
            onSilentClearCart={() => setCart([])}
            onQuickAdd={handleQuickAdd}
            onSelectProduct={handleSelectProduct}
            onNavigate={navigate}
            onOpenActivity={handleNavigateActivity}
            onOpenTrackOrder={handleNavigateTrackOrder}
            onNavigateUrl={handleNavigateUrl}
            onCheckoutMember={handleCheckoutMember}
            onCheckoutGuestCreateMember={handleCheckoutGuestCreateMember}
            onCheckoutGuestOnly={handleCheckoutGuestOnly}
          />
        )}

        {route === 'vnpay-sandbox' && (
          <VnPaySandboxPage
            key={urlKey}
            onNavigateReturn={handleNavigateUrl}
            onNavigate={navigate}
          />
        )}

        {route === 'vnpay-return' && (
          <VnPayResultPage
            key={urlKey}
            user={user}
            onSyncOrder={handleSyncOrderLocally}
            onOpenActivity={handleNavigateActivity}
            onOpenTrackOrder={handleNavigateTrackOrder}
            onNavigate={navigate}
          />
        )}

        {(route === 'activity' || route === 'track-order') && (
          <OrderActivityPage
            user={user}
            orderId={
              route === 'track-order'
                ? activityOrderId
                : user.isSignedIn
                ? activityOrderId
                : null
            }
            trackingMode={route === 'track-order' ? 'guest' : 'member'}
            trackingToken={route === 'track-order' ? trackingToken : null}
            fallbackOrders={
              route === 'track-order'
                ? allStoreOrders
                : user.isSignedIn
                ? orders
                : []
            }
            onSelectOrderId={handleNavigateActivity}
            onSyncOrder={handleSyncOrderLocally}
            onNavigate={navigate}
          />
        )}

        {isStaffWorkspace && (
          <StaffDashboard
            user={user}
            staffToken={staffToken}
            onStaffAuthenticated={handleStaffAuthSuccess}
            onClearStaffToken={() => setStaffToken(null)}
            onOrderUpdated={handleSyncOrderLocally}
            onNavigate={navigate}
            onSignOut={handleSignOut}
            onNotify={(msg) => setSnackbarMessage(msg)}
            appNotifications={notifications}
            unreadNotificationCount={unreadNotificationCount}
            notificationsLoading={notificationsLoading}
            onMarkNotificationRead={handleMarkNotificationRead}
            onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
            onClickNotification={handleNotificationClick}
          />
        )}

        {isAdminWorkspace && (
          <AdminPage
            user={user}
            adminToken={staffToken}
            onAdminAuthenticated={handleStaffAuthSuccess}
            onClearAdminToken={handleClearSessionToken}
            products={products}
            allOrders={allStoreOrders}
            customers={managedCustomers}
            algorithmSettings={algorithmSettings}
            interactions={interactions}
            onUpdateAlgorithmSettings={handleUpdateAlgorithmSettings}
            onAddProduct={handleAddProductAdmin}
            onUpdateProduct={handleUpdateProductAdmin}
            onDeleteProduct={handleDeleteProductAdmin}
            onUpdateOrderStatus={handleUpdateOrderStatusAdmin}
            onUpdateCustomer={handleUpdateCustomerAdmin}
            onNavigate={navigate}
            onSignOut={handleSignOut}
            onNotify={(msg) => setSnackbarMessage(msg)}
            notifications={notifications}
            unreadNotificationCount={unreadNotificationCount}
            notificationsLoading={notificationsLoading}
            onMarkNotificationRead={handleMarkNotificationRead}
            onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
            onClickNotification={handleNotificationClick}
          />
        )}

        {(route === 'auth' ||
          (route === 'admin' && !isAdminWorkspace) ||
          (!user.isSignedIn &&
            (route === 'account-profile' ||
              route === 'account-orders' ||
              route === 'account-addresses'))) && (
          <AuthPage
            onLoginSuccess={handleAuthSuccess}
            onStaffAuthSuccess={handleStaffAuthSuccess}
            onNavigate={navigate}
          />
        )}

        {user.isSignedIn &&
          (route === 'account-profile' ||
            route === 'account-orders' ||
            route === 'account-addresses') && (
            <AccountPortalPage
              activeTab={
                route === 'account-profile'
                  ? 'profile'
                  : route === 'account-orders'
                  ? 'orders'
                  : 'addresses'
              }
              user={user}
              orders={orders}
              addresses={addresses}
              disableOrdering={isAccountSuspended}
              onNavigate={navigate}
              onUpdateProfile={(updates) =>
                setUser((prev) => ({ ...prev, ...updates }))
              }
              onReorder={handleReorder}
              onDownloadReceipt={handleDownloadReceipt}
              onSaveAddress={handleSaveAddress}
              onDeleteAddress={handleDeleteAddress}
              onSetDefaultAddress={handleSetDefaultAddress}
              onSelectProduct={handleSelectProduct}
              onQuickAdd={handleQuickAdd}
              onOpenActivity={handleNavigateActivity}
              onNotify={(msg) => setSnackbarMessage(msg)}
            />
          )}
      </main>

      {!isBackofficeWorkspace && (
        <Footer
          onNavigate={navigate}
          onNavigateMenuCategory={handleNavigateMenuCategory}
          onNotify={(msg) => setSnackbarMessage(msg)}
        />
      )}

      <FloatingCartBar
        visible={!isBackofficeWorkspace && route !== 'cart' && route !== 'auth' && route !== 'activity'}
        totalCount={totalCartCount}
        totalAmount={totalCartAmount}
        onOpenCart={() => navigate('cart')}
      />

      {!isBackofficeWorkspace && (
        <MobileBottomNav
          currentRoute={route}
          onNavigate={navigate}
          cartCount={totalCartCount}
        />
      )}

      <SearchModal
        open={searchOpen}
        products={products}
        onClose={() => setSearchOpen(false)}
        onSelectProduct={handleSelectProduct}
      />

      <GrabFoodItemModal
        product={customizingProduct}
        products={products}
        cartProductIds={cart.map((item) => item.productId)}
        disableOrdering={isAccountSuspended}
        onClose={() => setCustomizingProduct(null)}
        onAddToCart={handleAddFromGrabFoodModal}
        onShare={(p) =>
          setSnackbarMessage(`Đã sao chép liên kết chia sẻ "${p.name}"!`)
        }
        onOpenDetailPage={handleOpenProductDetailPage}
      />

      <SideCartDrawer
        open={sideCartOpen}
        products={products}
        cart={cart}
        lastAddedProduct={lastAddedProduct}
        lastAddedNote={lastAddedNote}
        disableOrdering={isAccountSuspended}
        onClose={() => setSideCartOpen(false)}
        onUpdateQty={handleUpdateQty}
        onRemoveItem={handleRemoveCartItem}
        onQuickAddCrossSell={handleQuickAddInsideSideCart}
        onSelectProduct={handleSelectProduct}
        onViewCart={() => navigate('cart')}
        onCheckoutNow={() => {
          navigate('cart');
          setTimeout(() => {
            const el = document.getElementById('checkout-panel');
            if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }, 120);
        }}
      />

      <OnboardingQuizModal
        open={showOnboardingQuiz}
        userName={user.name}
        initialPreferences={user.tastePreferences}
        initialTags={user.tasteTags}
        onFlushSwipeBatch={handleFlushSwipeBatch}
        onSavePreferences={(prefs, tags) => {
          setUser((prev) => ({
            ...prev,
            tastePreferences: prefs,
            tasteTags: tags,
            onboardingCompleted: true,
            tasteMatchPercent: 92,
          }));
          setManagedCustomers((prev) =>
            prev.map((c) =>
              c.id === user.id
                ? { ...c, tastePreferences: prefs, tasteTags: tags }
                : c
            )
          );
          fetch('/api/user/preferences', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              userId: user.id,
              tastePreferences: prefs,
              tasteTags: tags,
            }),
          }).catch(() => undefined);
          setShowOnboardingQuiz(false);
          setSnackbarMessage('Đã lưu Gu thưởng thức của bạn — gợi ý trang chủ đã cập nhật!');
        }}
        onSkip={() => {
          setUser((prev) => ({
            ...prev,
            tasteTags: [],
            tastePreferences: undefined,
            onboardingCompleted: true,
          }));
          setManagedCustomers((prev) =>
            prev.map((c) =>
              c.id === user.id
                ? { ...c, tasteTags: [], tastePreferences: undefined }
                : c
            )
          );
          setShowOnboardingQuiz(false);
          setSnackbarMessage('Đã bỏ qua khảo sát — hiển thị Best-seller, Món mới & gợi ý theo khung giờ!');
        }}
      />

      <MicroMomentsToasts
        crossSellToast={null}
        onDismissCrossSell={() => {}}
        onAcceptCrossSell={() => {}}
        postPurchaseToast={postPurchaseToast}
        onDismissPostPurchase={() =>
          setPostPurchaseToast((prev) =>
            prev ? { ...prev, visible: false } : null
          )
        }
        onExploreForYou={() => navigate('for-you')}
        snackbarMessage={snackbarMessage}
        onDismissSnackbar={() => setSnackbarMessage(null)}
      />
    </div>
  );
}
