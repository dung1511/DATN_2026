import { useState, useEffect, useCallback } from 'react';
import {
  Address,
  AlgorithmSettings,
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
import { CartPage, GuestCheckoutReceipt } from './pages/CartPage';
import { AccountPortalPage } from './pages/AccountPortalPage';
import { AboutPage, ContactPage } from './pages/AboutAndContactPages';
import { AuthPage } from './pages/AuthPage';
import { AdminPage } from './pages/AdminPage';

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

export default function App() {
  const [route, setRoute] = useState<ScreenRoute>('home');
  const [menuCategory, setMenuCategory] = useState<'all' | ProductCategory>('all');
  const [selectedProductId, setSelectedProductId] = useState<string>('tra-dao-cam-sa');

  const [guestSessionId] = useState<string>(() => getOrCreateGuestSessionId());
  const [showOnboardingQuiz, setShowOnboardingQuiz] = useState(false);

  const [user, setUser] = useState<UserProfile>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.user) {
          const u = parsed.user as Partial<UserProfile>;
          return {
            ...INITIAL_USER_PROFILE,
            ...u,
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
    return INITIAL_USER_PROFILE;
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
        if (Array.isArray(parsed.orders)) return parsed.orders;
      }
    } catch {
      // ignore
    }
    return INITIAL_ORDERS;
  });

  const [addresses, setAddresses] = useState<Address[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed.addresses)) return parsed.addresses;
      }
    } catch {
      // ignore
    }
    return INITIAL_ADDRESSES;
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

  const [wishlistIds, setWishlistIds] = useState<string[]>(['tra-dao-cam-sa', 'matcha-latte-yen-mach']);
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

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ user, cart, orders, addresses })
      );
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

  const navigate = useCallback((nextRoute: ScreenRoute) => {
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleNavigateMenuCategory = useCallback((cat: 'all' | ProductCategory) => {
    setMenuCategory(cat);
    setRoute('menu');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleSelectProduct = useCallback(
    (productId: string) => {
      const found = products.find((p) => p.id === productId);
      if (found) {
        setCustomizingProduct(found);
      } else {
        setSelectedProductId(productId);
        setRoute('product');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [products]
  );

  const handleOpenProductDetailPage = useCallback((productId: string) => {
    setCustomizingProduct(null);
    setSelectedProductId(productId);
    setRoute('product');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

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
    [navigate, openSideCartForProduct, trackInteraction]
  );

  const handleAddFromGrabFoodModal = useCallback(
    (product: Product, options: GrabFoodItemOptionsPayload) => {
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
      setSideCartOpen(false);
      trackInteraction(product.id, 'add_to_cart', 'menu', false);
      if (options.pairedProducts && options.pairedProducts.length > 0) {
        options.pairedProducts.forEach((paired) => {
          trackInteraction(paired.id, 'add_to_cart', 'side_cart', true);
        });
      }
      const pairedCount = options.pairedProducts?.length || 0;
      setSnackbarMessage(
        pairedCount > 0
          ? `Đã thêm ${product.name} và ${pairedCount} món kèm vào giỏ hàng!`
          : `Đã thêm ${product.name} vào giỏ hàng!`
      );
    },
    [trackInteraction]
  );

  const handleQuickAdd = useCallback((product: Product) => {
    setCustomizingProduct(product);
  }, []);

  const handleQuickAddInsideSideCart = useCallback(
    (product: Product) => {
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
    [trackInteraction]
  );

  const handleAddCombo = useCallback(() => {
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
  }, [openSideCartForProduct]);

  const handleAddPerfectCombo = useCallback(
    (drink: Product, pastry: Product, bundlePrice: number) => {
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
    [openSideCartForProduct]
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
    (newOrder: Order, pointsEarned = 0, pointsSpent = 0) => {
      setAllStoreOrders((prev) => [newOrder, ...prev]);
      fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newOrder),
      }).catch(() => undefined);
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
            email: 'khachhang@dau.vn',
            tier: 'Thành viên DAU Mới',
            points: pointsEarned,
            status: 'active',
            joinedDate: newOrder.date.split(' - ')[1] || 'Hôm nay',
            favoriteDrink: newOrder.items[0]?.name || 'Trà Đào Cam Sả',
            tasteTags: ['#ÍtĐường', '#TràTráiCây'],
          },
          ...prev,
        ];
      });
    },
    [trackInteraction]
  );

  const handleCheckoutMember = useCallback(
    (payload: {
      address: Address;
      paymentMethod: string;
      voucherCode: string;
      discount: number;
      shippingFee: number;
      subtotal: number;
      total: number;
      earnedPoints: number;
      deliverySpeedNote?: string;
      pointsUsed?: number;
    }) => {
      if (cart.length === 0) return;

      const orderNumber = Math.floor(1025 + orders.length);
      const newOrderId = `#DAU${orderNumber}`;

      const newOrder: Order = {
        id: newOrderId,
        userId: user.id,
        date: buildOrderDate(),
        status: 'delivered',
        statusLabel: 'Đã xác nhận & Đang pha chế',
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
        total: payload.total,
        paymentMethod: payload.paymentMethod,
        recipientName: payload.address.recipientName,
        recipientPhone: payload.address.phone,
        deliveryAddress: `${payload.address.street}, ${payload.address.wardDistrictCity}`,
        deliverySpeedNote:
          payload.deliverySpeedNote || 'Dự kiến giao trong 25–35 phút (Đóng gói Xanh)',
      };

      setOrders((prev) => [newOrder, ...prev]);
      recordOrderForAdmin(newOrder, payload.earnedPoints, payload.pointsUsed || 0);
      setCart([]);
      setGuestReceipt(null);
      setUser((prev) => ({
        ...prev,
        points: Math.max(0, prev.points - (payload.pointsUsed || 0)) + payload.earnedPoints,
        tasteMatchPercent: Math.min(99, prev.tasteMatchPercent + 2),
      }));

      setSnackbarMessage(
        `Đặt đơn ${newOrderId} thành công! +${payload.earnedPoints} điểm DAU Points.`
      );
      setPostPurchaseToast({
        visible: true,
        orderId: newOrderId,
        keyId: Date.now(),
      });
    },
    [cart, orders.length, recordOrderForAdmin, user.id]
  );

  const handleCheckoutGuestCreateMember = useCallback(
    (payload: {
      guestName: string;
      guestPhone: string;
      guestStreet: string;
      paymentMethod: string;
      voucherCode: string;
      discount: number;
      shippingFee: number;
      subtotal: number;
      total: number;
      earnedPoints: number;
      deliverySpeedNote?: string;
    }) => {
      if (cart.length === 0) return;

      const isDemoReturningPhone = payload.guestPhone === '0908123456';
      const createdUserId = isDemoReturningPhone ? 'cus-01' : `usr-${Date.now()}`;
      const baseOrders = isDemoReturningPhone ? orders : [];
      const orderNumber = Math.floor(1025 + baseOrders.length);
      const newOrderId = `#DAU${orderNumber}`;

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
        date: buildOrderDate(),
        status: 'delivered',
        statusLabel: 'Đã xác nhận & Đang pha chế',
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
        total: payload.total,
        paymentMethod: payload.paymentMethod,
        recipientName: payload.guestName,
        recipientPhone: payload.guestPhone,
        deliveryAddress: payload.guestStreet,
        deliverySpeedNote:
          payload.deliverySpeedNote || 'Dự kiến giao trong 25–35 phút (Đóng gói Xanh)',
      };

      setAddresses((prev) => [newAddress, ...prev.map((a) => ({ ...a, isDefault: false }))]);
      setOrders([newOrder, ...baseOrders]);
      mergeGuestSession(createdUserId);
      recordOrderForAdmin(newOrder, payload.earnedPoints, 0);
      setCart([]);
      setGuestReceipt(null);
      setUser((prev) => ({
        ...prev,
        id: createdUserId,
        role: 'customer',
        name: payload.guestName,
        phone: payload.guestPhone,
        isSignedIn: true,
        points: isDemoReturningPhone ? prev.points + payload.earnedPoints : payload.earnedPoints,
        tier: isDemoReturningPhone ? prev.tier : 'Thành viên DAU Mới',
        tasteMatchPercent: isDemoReturningPhone ? Math.min(99, prev.tasteMatchPercent + 2) : 88,
      }));

      setSnackbarMessage(
        `Đã tạo tài khoản ${payload.guestName} & hoàn tất đơn ${newOrderId}! Tích lũy ngay +${payload.earnedPoints} điểm.`
      );
      setPostPurchaseToast({
        visible: true,
        orderId: newOrderId,
        keyId: Date.now(),
      });
    },
    [cart, mergeGuestSession, orders, recordOrderForAdmin]
  );

  const handleCheckoutGuestOnly = useCallback(
    (payload: {
      guestName: string;
      guestPhone: string;
      guestStreet: string;
      paymentMethod: string;
      total: number;
      itemCount: number;
    }) => {
      if (cart.length === 0) return;
      const guestOrderCode = `#GUEST${Math.floor(1000 + Math.random() * 8999)}`;
      const guestSubtotal = cart.reduce((s, i) => s + i.unitPrice * i.quantity, 0);
      const guestOrder: Order = {
        id: guestOrderCode,
        date: buildOrderDate(),
        status: 'delivered',
        statusLabel: 'Đã xác nhận (Khách vãng lai)',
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
        subtotal: guestSubtotal,
        shippingFee: Math.max(0, payload.total - guestSubtotal),
        discount: 0,
        total: payload.total,
        paymentMethod: payload.paymentMethod,
        recipientName: payload.guestName,
        recipientPhone: payload.guestPhone,
        deliveryAddress: payload.guestStreet,
      };
      recordOrderForAdmin(guestOrder, 0, 0);
      setCart([]);
      setGuestReceipt({
        orderCode: guestOrderCode,
        recipientName: payload.guestName,
        phone: payload.guestPhone,
        addressText: payload.guestStreet,
        paymentMethod: payload.paymentMethod,
        total: payload.total,
        itemCount: payload.itemCount,
      });
      setSnackbarMessage(
        `Đặt đơn ${guestOrderCode} thành công (Khách vãng lai). DAU sẽ gọi xác nhận sớm!`
      );
    },
    [cart, recordOrderForAdmin]
  );

  const handleReorder = useCallback(
    (order: Order) => {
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
    [navigate]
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
      if (existingCustomer && existingCustomer.status === 'locked') {
        setSnackbarMessage('Tài khoản này đang tạm khóa. Vui lòng liên hệ quản trị viên DAU.');
        return;
      }

      const isNewUser = Boolean(payload.isNewRegistration && normalized !== '0908123456');

      if (isNewUser) {
        const newUserId = `usr-${Date.now()}`;
        const finalName = payload.name || 'Thành viên DAU';
        setUser((prev) => ({
          ...prev,
          id: newUserId,
          role: 'customer',
          name: finalName,
          phone: normalized,
          isSignedIn: true,
          points: 50,
          tier: 'Thành viên DAU Mới',
          tasteMatchPercent: 85,
          tasteTags: [],
          tastePreferences: undefined,
          onboardingCompleted: false,
        }));
        setOrders([]);
        if (!existingCustomer) {
          setManagedCustomers((prev) => [
            {
              id: newUserId,
              name: finalName,
              phone: normalized,
              email: 'member@dau.vn',
              tier: 'Thành viên DAU Mới',
              points: 50,
              status: 'active',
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
          existingCustomer?.id ||
          (normalized === '0908123456' || payload.provider
            ? 'cus-01'
            : `usr-${normalized || Date.now()}`);
        const finalName =
          payload.name ||
          existingCustomer?.name ||
          (normalized === '0908123456' || payload.provider
            ? INITIAL_USER_PROFILE.name
            : user.name);
        setUser((prev) => ({
          ...prev,
          id: resolvedUserId,
          role: 'customer',
          name: finalName,
          phone: normalized || prev.phone,
          isSignedIn: true,
          points:
            existingCustomer?.points ??
            (normalized === '0908123456' && prev.points < INITIAL_USER_PROFILE.points
              ? INITIAL_USER_PROFILE.points
              : prev.points),
          tier:
            existingCustomer?.tier ??
            (normalized === '0908123456' ? INITIAL_USER_PROFILE.tier : prev.tier),
          tasteTags:
            existingCustomer?.tasteTags && existingCustomer.tasteTags.length > 0
              ? existingCustomer.tasteTags
              : prev.tasteTags,
          tastePreferences:
            existingCustomer?.tastePreferences ??
            (resolvedUserId === 'cus-01'
              ? INITIAL_USER_PROFILE.tastePreferences
              : prev.tastePreferences),
        }));
        if ((normalized === '0908123456' || payload.provider) && orders.length === 0) {
          setOrders(INITIAL_ORDERS);
        }
        mergeGuestSession(resolvedUserId);
        setSnackbarMessage(`Chào mừng ${finalName} quay trở lại DAU Club!`);
      }
      navigate('home');
    },
    [managedCustomers, mergeGuestSession, navigate, orders.length, user.name]
  );

  const handleSignOut = useCallback(() => {
    setUser((prev) => ({
      ...prev,
      role: 'customer',
      isSignedIn: false,
      name: INITIAL_USER_PROFILE.name,
      tier: INITIAL_USER_PROFILE.tier,
      phone: INITIAL_USER_PROFILE.phone,
      email: INITIAL_USER_PROFILE.email,
    }));
    setSnackbarMessage('Đã đăng xuất — đang hiển thị giao diện Khách vãng lai.');
    if (
      route === 'admin' ||
      route === 'account-profile' ||
      route === 'account-orders' ||
      route === 'account-addresses'
    ) {
      navigate('home');
    }
  }, [navigate, route]);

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

  const handleUpdateOrderStatusAdmin = useCallback(
    (orderId: string, status: OrderStatus) => {
      const statusLabelMap: Record<OrderStatus, string> = {
        delivered: 'Đã giao thành công',
        processing: 'Đang pha chế & Giao hàng',
        cancelled: 'Đã hủy bởi quản trị',
      };
      const nextLabel = statusLabelMap[status];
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
    },
    []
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

  return (
    <div className="min-h-screen flex flex-col bg-zen-beige text-on-surface">
      {!isAdminWorkspace && (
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
          onTriggerCrossSellPreview={() => {
            setLastAddedProduct(products[0] || PRODUCTS[0]);
            setLastAddedNote('Gợi ý món kèm chuẩn gu');
            setSideCartOpen(true);
          }}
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
            orders={orders}
            allOrders={allStoreOrders}
            algorithmSettings={algorithmSettings}
            initialCategory={menuCategory}
            onCategoryChange={setMenuCategory}
            onSelectProduct={handleSelectProduct}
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
            cart={cart}
            orders={orders}
            onSelectProduct={handleSelectProduct}
            onQuickAdd={handleQuickAdd}
            onAddConfiguredProduct={(product, opts) =>
              handleAddToCart(product, opts, false)
            }
            onAddCombo={handleAddCombo}
            onUpdateTasteTags={(tags) => {
              setUser((prev) => ({ ...prev, tasteTags: tags }));
              setManagedCustomers((prev) =>
                prev.map((c) => (c.id === user.id ? { ...c, tasteTags: tags } : c))
              );
              setSnackbarMessage('Đã cập nhật từ khóa vị giác cá nhân!');
            }}
            onUpdateTastePreferences={async (prefs: TastePreferences, silent = false) => {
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
              await fetch('/api/user/preferences', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  userId: user.id,
                  tastePreferences: prefs,
                  tasteTags: user.tasteTags,
                }),
              }).catch(() => undefined);
              if (!silent) {
                setSnackbarMessage('Đã lưu Gu của tôi & đồng bộ thuật toán gợi ý!');
              }
            }}
            onNavigate={navigate}
            onDemoCrossSellToast={() => {
              setLastAddedProduct(products[0] || PRODUCTS[0]);
              setLastAddedNote('Gợi ý kèm từ AI DAU');
              setSideCartOpen(true);
            }}
            onDemoPostPurchaseToast={() =>
              setPostPurchaseToast({
                visible: true,
                orderId: orders[0]?.id || '#DAU1024',
                keyId: Date.now(),
              })
            }
          />
        )}

        {route === 'product' && (
          <ProductDetailPage
            product={activeProduct}
            products={products}
            allOrders={allStoreOrders}
            algorithmSettings={algorithmSettings}
            wishlistIds={wishlistIds}
            reviews={reviewsByProduct[activeProduct.id] || []}
            onToggleWishlist={handleToggleWishlist}
            onAddToCart={handleAddToCart}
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
            guestReceipt={guestReceipt}
            onDismissGuestReceipt={() => setGuestReceipt(null)}
            onUpdateQty={handleUpdateQty}
            onRemoveItem={handleRemoveCartItem}
            onClearCart={handleClearCart}
            onQuickAdd={handleQuickAdd}
            onSelectProduct={handleSelectProduct}
            onNavigate={navigate}
            onCheckoutMember={handleCheckoutMember}
            onCheckoutGuestCreateMember={handleCheckoutGuestCreateMember}
            onCheckoutGuestOnly={handleCheckoutGuestOnly}
          />
        )}

        {isAdminWorkspace && (
          <AdminPage
            user={user}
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
          />
        )}

        {(route === 'auth' ||
          (route === 'admin' && !isAdminWorkspace) ||
          (!user.isSignedIn &&
            (route === 'account-profile' ||
              route === 'account-orders' ||
              route === 'account-addresses'))) && (
          <AuthPage onLoginSuccess={handleAuthSuccess} onNavigate={navigate} />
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
              onNotify={(msg) => setSnackbarMessage(msg)}
            />
          )}
      </main>

      {!isAdminWorkspace && (
        <Footer
          onNavigate={navigate}
          onNavigateMenuCategory={handleNavigateMenuCategory}
          onNotify={(msg) => setSnackbarMessage(msg)}
        />
      )}

      <FloatingCartBar
        visible={!isAdminWorkspace && route !== 'cart' && route !== 'auth'}
        totalCount={totalCartCount}
        totalAmount={totalCartAmount}
        onOpenCart={() => navigate('cart')}
      />

      {!isAdminWorkspace && (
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
