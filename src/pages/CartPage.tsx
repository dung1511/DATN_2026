import React, { useState, useEffect, useMemo } from 'react';
import { Address, CartItem, Product, ScreenRoute, UserProfile } from '../types';
import {
  formatVnd,
  FREESHIP_THRESHOLD,
  PRODUCTS,
  STANDARD_SHIPPING_FEE,
  VOUCHERS,
} from '../data/dauData';
import { SafeImage } from '../components/SafeImage';
import {
  resolveTimeSlotFromDate,
  TIME_SLOT_CONFIGS,
  TimeSlotKey,
} from '../utils/crossSell';

export interface GuestCheckoutReceipt {
  orderCode: string;
  recipientName: string;
  phone: string;
  email?: string | null;
  addressText: string;
  paymentMethod: string;
  total: number;
  itemCount: number;
}

type DeliveryOptionId = 'priority' | 'fast' | 'saver' | 'scheduled';
type PaymentMethodOption =
  | 'Tiền mặt khi nhận hàng'
  | 'VNPay';

interface CartCrossSellItem {
  product: Product;
  reason: string;
  timeBadge?: string;
}

export interface CheckoutActionResult {
  ok: boolean;
  orderId?: string;
  trackingToken?: string | null;
  error?: string;
  accountWarning?: string | null;
}

interface CartPageProps {
  user: UserProfile;
  cart: CartItem[];
  addresses: Address[];
  disableOrdering?: boolean;
  guestReceipt: GuestCheckoutReceipt | null;
  onDismissGuestReceipt: () => void;
  onUpdateQty: (cartKey: string, delta: number) => void;
  onRemoveItem: (cartKey: string) => void;
  onClearCart: () => void;
  onSilentClearCart?: () => void;
  onQuickAdd: (product: Product) => void;
  onSelectProduct: (productId: string) => void;
  onNavigate: (route: ScreenRoute) => void;
  onOpenActivity?: (orderId: string) => void;
  onOpenTrackOrder?: (orderId: string, trackingToken?: string | null) => void;
  onNavigateUrl?: (url: string) => void;
  onCheckoutMember: (payload: {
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
  }) => Promise<CheckoutActionResult> | CheckoutActionResult | string | void;
  onCheckoutGuestCreateMember: (payload: {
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
  }) => Promise<CheckoutActionResult> | CheckoutActionResult | string | void;
  onCheckoutGuestOnly: (payload: {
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
  }) => Promise<CheckoutActionResult> | CheckoutActionResult | string | void;
}

function isValidVnPhone(raw: string): boolean {
  return /^0\d{9}$/.test(raw.replace(/[\s.-]/g, ''));
}

function isValidEmail(raw: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw.trim());
}

function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatViDateLabel(isoDate: string): string {
  if (!isoDate) return '';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

const SCHEDULE_TIME_SLOTS = [
  '08:00 - 08:30',
  '09:00 - 09:30',
  '10:00 - 10:30',
  '11:30 - 12:00',
  '13:30 - 14:00',
  '15:00 - 15:30',
  '17:00 - 17:30',
  '19:00 - 19:30',
  '20:30 - 21:00',
];

export const CartPage: React.FC<CartPageProps> = ({
  user,
  cart,
  addresses,
  disableOrdering = false,
  guestReceipt,
  onDismissGuestReceipt,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onSilentClearCart,
  onQuickAdd,
  onSelectProduct,
  onNavigate,
  onOpenActivity,
  onOpenTrackOrder,
  onNavigateUrl,
  onCheckoutMember,
  onCheckoutGuestCreateMember,
  onCheckoutGuestOnly,
}) => {
  const defaultAddr = addresses.find((a) => a.isDefault) || addresses[0];
  const [selectedAddressId, setSelectedAddressId] = useState(defaultAddr?.id || '');
  const [driverNote, setDriverNote] = useState('');
  const [needUtensils, setNeedUtensils] = useState(false);

  // Tùy chọn giao hàng (mặc định tắt Tiết kiệm nếu khung giờ thực tế >= 21:30, kèm công tắc thử trạng thái đóng cửa)
  const [isNearClosing, setIsNearClosing] = useState<boolean>(() => {
    const now = new Date();
    return now.getHours() > 21 || (now.getHours() === 21 && now.getMinutes() >= 30);
  });
  const [deliveryOption, setDeliveryOption] = useState<DeliveryOptionId>('fast');
  const [scheduledDate, setScheduledDate] = useState<string>(() => getTodayIsoDate());
  const [scheduledTime, setScheduledTime] = useState<string>('15:00 - 15:30');

  // Thanh toán, Ưu đãi & Điểm thưởng
  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethodOption>('Tiền mặt khi nhận hàng');
  const [voucherInput, setVoucherInput] = useState('');
  const [appliedVoucher, setAppliedVoucher] = useState<string | null>(null);
  const [voucherError, setVoucherError] = useState('');
  const [useDauPoints, setUseDauPoints] = useState(false);

  // Thông tin Khách vãng lai & Email hóa đơn VNPay
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [guestAddress, setGuestAddress] = useState('');
  const [invoiceEmail, setInvoiceEmail] = useState(() =>
    user.isSignedIn && user.email && user.email !== 'khachhang@dau.vn' ? user.email : ''
  );
  const [guestCreateMemberOptIn, setGuestCreateMemberOptIn] = useState(false);
  const [guestErrors, setGuestErrors] = useState<{
    name?: string;
    phone?: string;
    address?: string;
    email?: string;
  }>({});
  const [simulatedAlertOpen, setSimulatedAlertOpen] = useState(false);
  const [createdOrderId, setCreatedOrderId] = useState<string | null>(null);
  const [createdTrackingToken, setCreatedTrackingToken] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
  const [selectedSuggestionSlot, setSelectedSuggestionSlot] = useState<TimeSlotKey>(() =>
    resolveTimeSlotFromDate()
  );
  const [cartSuggestions, setCartSuggestions] = useState<CartCrossSellItem[]>([]);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [suggestionsError, setSuggestionsError] = useState<string | null>(null);
  const [suggestionsRefreshKey, setSuggestionsRefreshKey] = useState(0);

  const isAccountSuspended = Boolean(
    disableOrdering || (user.isSignedIn && user.accountStatus === 'suspended')
  );
  const violationCount = user.violationCount ?? 0;
  const isAccountWarning = Boolean(
    !isAccountSuspended &&
      user.isSignedIn &&
      (user.accountStatus === 'warning' || violationCount >= 1)
  );

  useEffect(() => {
    setCheckoutError(null);
  }, [cart.length, user.accountStatus, guestPhone, paymentMethod, invoiceEmail]);

  useEffect(() => {
    if (user.isSignedIn && user.email && user.email !== 'khachhang@dau.vn' && !invoiceEmail) {
      setInvoiceEmail(user.email);
    }
  }, [invoiceEmail, user.email, user.isSignedIn]);

  useEffect(() => {
    if (user.isSignedIn && addresses.length === 0) {
      if (!guestName && user.name && user.name !== 'Khách vãng lai') {
        setGuestName(user.name);
      }
      if (!guestPhone && user.phone) {
        setGuestPhone(user.phone);
      }
    }
  }, [addresses.length, guestName, guestPhone, user.isSignedIn, user.name, user.phone]);

  useEffect(() => {
    if (!simulatedAlertOpen || !createdOrderId) return;
    const timer = window.setTimeout(() => {
      setSimulatedAlertOpen(false);
      if (user.isSignedIn && onOpenActivity) {
        onOpenActivity(createdOrderId);
      } else if (!user.isSignedIn && onOpenTrackOrder) {
        onOpenTrackOrder(createdOrderId, createdTrackingToken);
      }
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [
    createdOrderId,
    createdTrackingToken,
    onOpenActivity,
    onOpenTrackOrder,
    simulatedAlertOpen,
    user.isSignedIn,
  ]);

  useEffect(() => {
    if (defaultAddr && !addresses.some((a) => a.id === selectedAddressId)) {
      setSelectedAddressId(defaultAddr.id);
    }
  }, [addresses, defaultAddr, selectedAddressId]);

  useEffect(() => {
    if (isNearClosing && deliveryOption === 'saver') {
      setDeliveryOption('fast');
    }
  }, [isNearClosing, deliveryOption]);

  const cartProductIds = useMemo(
    () => Array.from(new Set(cart.map((item) => item.productId))),
    [cart]
  );

  useEffect(() => {
    if (cartProductIds.length === 0) {
      setCartSuggestions([]);
      setSuggestionsError(null);
      setSuggestionsLoading(false);
      return;
    }

    let cancelled = false;
    setSuggestionsLoading(true);
    setSuggestionsError(null);
    const params = new URLSearchParams({
      productIds: cartProductIds.join(','),
      timeSlot: selectedSuggestionSlot,
      limit: '4',
    });

    fetch(`/api/recommend/cart-cross-sell?${params}`)
      .then(async (res) => {
        if (!res.ok) {
          const data = await res.json().catch(() => null);
          throw new Error(data?.error || 'Không thể tải gợi ý mua kèm.');
        }
        return res.json();
      })
      .then((data) => {
        if (!cancelled) {
          setCartSuggestions(Array.isArray(data.items) ? data.items : []);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setCartSuggestions([]);
        setSuggestionsError(
          err instanceof Error ? err.message : 'Đã xảy ra lỗi khi tải gợi ý mua kèm.'
        );
      })
      .finally(() => {
        if (!cancelled) setSuggestionsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [cartProductIds, selectedSuggestionSlot, suggestionsRefreshKey]);

  const subtotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),
    [cart]
  );

  const qualifiesFreeShip = subtotal >= FREESHIP_THRESHOLD;
  const remainingForFreeShip = Math.max(0, FREESHIP_THRESHOLD - subtotal);
  const progressPct = Math.min(100, Math.round((subtotal / FREESHIP_THRESHOLD) * 100));

  const hasFreeshipBenefit =
    qualifiesFreeShip ||
    (appliedVoucher ? VOUCHERS[appliedVoucher]?.discountType === 'freeship' : false);

  // Tính phí giao hàng theo 4 gói
  const deliveryFeeMap: Record<DeliveryOptionId, { base: number; final: number; label: string }> = {
    priority: {
      base: 32000,
      final: hasFreeshipBenefit ? 12000 : 20000,
      label: 'Ưu tiên · 16 phút (Cam kết đúng hẹn)',
    },
    fast: {
      base: 22000,
      final: hasFreeshipBenefit ? 0 : STANDARD_SHIPPING_FEE,
      label: 'Nhanh · 24 phút',
    },
    saver: {
      base: 15000,
      final: hasFreeshipBenefit ? 0 : 8000,
      label: 'Tiết kiệm · 40 phút',
    },
    scheduled: {
      base: 22000,
      final: hasFreeshipBenefit ? 0 : STANDARD_SHIPPING_FEE,
      label: `Đặt giao sau (${formatViDateLabel(scheduledDate)} · ${scheduledTime})`,
    },
  };

  let discount = 0;
  if (appliedVoucher && VOUCHERS[appliedVoucher]) {
    const v = VOUCHERS[appliedVoucher];
    if (v.discountType === 'percent') {
      discount = Math.round((subtotal * v.value) / 100);
    } else if (v.discountType === 'fixed') {
      discount = v.value;
    }
  }

  const canRedeemPoints = user.isSignedIn && user.points >= 50;
  const pointsDiscount = canRedeemPoints && useDauPoints ? 10000 : 0;
  const pointsUsed = pointsDiscount > 0 ? 50 : 0;

  const shippingFee = cart.length === 0 ? 0 : deliveryFeeMap[deliveryOption].final;
  const originalShippingFee = cart.length === 0 ? 0 : deliveryFeeMap[deliveryOption].base;
  const totalDiscount = discount + pointsDiscount;
  const total = Math.max(0, subtotal + shippingFee - totalDiscount);
  const totalSaved = Math.max(0, originalShippingFee - shippingFee) + totalDiscount;

  const earnedPoints = Math.max(10, Math.round(total / 2000));
  const selectedAddress =
    addresses.find((a) => a.id === selectedAddressId) || addresses[0];
  const totalItemCount = cart.reduce((s, i) => s + i.quantity, 0);

  const composedDeliveryNote = [
    deliveryFeeMap[deliveryOption].label,
    needUtensils ? 'Có lấy dụng cụ ăn uống' : 'Không lấy dụng cụ ăn uống',
    driverNote.trim() ? `Lưu ý tài xế: ${driverNote.trim()}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const handleApplyVoucher = (codeToApply?: string) => {
    const code = (codeToApply ?? voucherInput).trim().toUpperCase();
    if (!code) return;
    if (VOUCHERS[code]) {
      setAppliedVoucher(code);
      setVoucherInput(code);
      setVoucherError('');
    } else {
      setVoucherError('Mã ưu đãi không hợp lệ. Thử: FREESHIP, DAUCLUB10 hoặc DAUXANH15.');
    }
  };

  const handleGuestPayClick = async () => {
    if (isSubmittingOrder) return;
    setCheckoutError(null);

    const nextErr: {
      name?: string;
      phone?: string;
      address?: string;
      email?: string;
    } = {};

    if (guestName.trim().length < 2) {
      nextErr.name = 'Vui lòng nhập họ và tên người nhận.';
    }
    if (!isValidVnPhone(guestPhone)) {
      nextErr.phone = 'Số điện thoại phải gồm đúng 10 chữ số (VD: 0908123456).';
    }
    if (guestAddress.trim().length < 6) {
      nextErr.address = 'Vui lòng nhập địa chỉ giao hàng chi tiết.';
    }
    if (paymentMethod === 'VNPay' && !isValidEmail(invoiceEmail)) {
      nextErr.email = 'Vui lòng nhập Email hợp lệ để nhận hóa đơn VNPay.';
    }

    if (Object.keys(nextErr).length > 0) {
      setGuestErrors(nextErr);
      setCheckoutError(
        nextErr.name || nextErr.phone || nextErr.address || nextErr.email || 'Vui lòng kiểm tra lại thông tin giao hàng.'
      );
      if (nextErr.name || nextErr.phone || nextErr.address) {
        document.getElementById('guest-delivery-section')?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      } else if (nextErr.email) {
        const emailEl = document.getElementById('vnpay-email-input');
        emailEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        emailEl?.focus();
      }
      return;
    }

    setGuestErrors({});
    setIsSubmittingOrder(true);
    const normalizedPhone = guestPhone.replace(/[\s.-]/g, '');
    const trimmedEmail = paymentMethod === 'VNPay' ? invoiceEmail.trim() : undefined;
    const isVnPay = paymentMethod === 'VNPay';

    try {
      const res = guestCreateMemberOptIn
        ? await onCheckoutGuestCreateMember({
            guestName: guestName.trim(),
            guestPhone: normalizedPhone,
            guestStreet: guestAddress.trim(),
            guestEmail: trimmedEmail,
            paymentMethod,
            voucherCode: appliedVoucher || '',
            discount: totalDiscount,
            shippingFee,
            subtotal,
            total,
            earnedPoints,
            deliverySpeedNote: composedDeliveryNote,
            deferCartClear: isVnPay,
          })
        : await onCheckoutGuestOnly({
            guestName: guestName.trim(),
            guestPhone: normalizedPhone,
            guestStreet: guestAddress.trim(),
            guestEmail: trimmedEmail,
            paymentMethod,
            voucherCode: appliedVoucher || '',
            discount: totalDiscount,
            shippingFee,
            subtotal,
            total,
            itemCount: totalItemCount,
            deliverySpeedNote: composedDeliveryNote,
            deferCartClear: isVnPay,
          });
      await applyCheckoutResult(res, normalizedPhone);
    } finally {
      setIsSubmittingOrder(false);
    }
  };

  const applyCheckoutResult = async (
    res: CheckoutActionResult | string | void,
    phoneOverride?: string
  ) => {
    if (typeof res === 'string') {
      setCreatedOrderId(res);
      setSimulatedAlertOpen(true);
      return;
    }
    if (!res) {
      setSimulatedAlertOpen(true);
      return;
    }
    if (!res.ok) {
      setCheckoutError(
        res.error ||
          'Không thể tạo đơn hàng. Vui lòng kiểm tra lại thông tin và thử lại.'
      );
      window.setTimeout(() => {
        document.getElementById('checkout-error-banner')?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      }, 40);
      return;
    }
    if (res.orderId) setCreatedOrderId(res.orderId);
    setCreatedTrackingToken(res.trackingToken ?? null);

    if (paymentMethod === 'VNPay' && res.orderId) {
      try {
        const payRes = await fetch('/api/payment/create_payment_url', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orderId: res.orderId,
            token: res.trackingToken || undefined,
            userId: user.isSignedIn ? user.id : undefined,
            phone: phoneOverride || (user.isSignedIn ? user.phone : guestPhone.replace(/[\s.-]/g, '')),
            inIframe: typeof window !== 'undefined' && window.self !== window.top,
          }),
        });
        const payData = await payRes.json().catch(() => ({}));
        if (!payRes.ok || !payData?.paymentUrl) {
          setCheckoutError(
            payData?.error || 'Không thể khởi tạo cổng thanh toán VNPay. Vui lòng thử lại.'
          );
          window.setTimeout(() => {
            document.getElementById('checkout-error-banner')?.scrollIntoView({
              behavior: 'smooth',
              block: 'center',
            });
          }, 40);
          return;
        }
        onSilentClearCart?.();
        const targetUrl = String(payData.paymentUrl);
        if (targetUrl.startsWith('/') && onNavigateUrl) {
          onNavigateUrl(targetUrl);
        } else {
          window.location.assign(targetUrl);
        }
        return;
      } catch {
        setCheckoutError('Không thể kết nối máy chủ thanh toán VNPay. Vui lòng thử lại.');
        window.setTimeout(() => {
          document.getElementById('checkout-error-banner')?.scrollIntoView({
            behavior: 'smooth',
            block: 'center',
          });
        }, 40);
        return;
      }
    }

    setSimulatedAlertOpen(true);
  };

  const activeSuggestionConfig = TIME_SLOT_CONFIGS[selectedSuggestionSlot];
  const suggestionAnchor = cart.length
    ? PRODUCTS.find((product) => product.id === cart[cart.length - 1].productId)
    : undefined;

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-24 md:py-10 space-y-8 relative">
      {isAccountSuspended && (
        <div
          role="alert"
          className="rounded-3xl border border-[#F5B5B0] bg-[#FDECEC] p-5 sm:p-6 flex items-start gap-3.5 text-[#912018]"
        >
          <span className="material-symbols-outlined text-[24px] text-[#C93B32] shrink-0 mt-0.5">
            block
          </span>
          <div className="space-y-1 text-xs sm:text-sm leading-relaxed">
            <p className="font-bold text-sm sm:text-base">
              Tài khoản của bạn đang bị khóa đặt hàng
            </p>
            <p>
              Tài khoản của bạn đã bị khóa do vi phạm chính sách nhận hàng nhiều lần. Vui lòng liên hệ hotline{' '}
              <strong className="font-mono-num">1900 6868</strong> để được hỗ trợ mở khóa.
            </p>
          </div>
        </div>
      )}
      {/* Guest Order Completed Receipt Notice */}
      {guestReceipt && cart.length === 0 && (
        <div className="bg-zen-beige rounded-3xl p-7 sm:p-9 border border-pastel-sage/50 shadow-zen space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-pastel-sage/20 text-primary flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[26px]">check_circle</span>
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-primary">
                  Đặt hàng thành công (Khách vãng lai)
                </p>
                <h2 className="font-display text-2xl font-bold text-espresso">
                  Đơn hàng {guestReceipt.orderCode} đang được pha chế
                </h2>
              </div>
            </div>
            <button
              type="button"
              onClick={onDismissGuestReceipt}
              className="text-outline hover:text-espresso cursor-pointer"
              aria-label="Đóng thông báo"
            >
              <span className="material-symbols-outlined text-[20px]">close</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 text-xs sm:text-sm">
            <div className="p-3.5 rounded-2xl bg-surface-container-lowest border border-outline-variant/35">
              <p className="text-on-surface-variant text-xs">Người nhận</p>
              <p className="font-semibold text-espresso mt-0.5">
                {guestReceipt.recipientName} · {guestReceipt.phone}
              </p>
              {guestReceipt.email && (
                <p className="text-xs text-[#2c4c35] mt-1 truncate">
                  Hóa đơn gửi tới: {guestReceipt.email}
                </p>
              )}
            </div>
            <div className="p-3.5 rounded-2xl bg-surface-container-lowest border border-outline-variant/35">
              <p className="text-on-surface-variant text-xs">Giao đến</p>
              <p className="font-semibold text-espresso mt-0.5 truncate">
                {guestReceipt.addressText}
              </p>
            </div>
            <div className="p-3.5 rounded-2xl bg-surface-container-lowest border border-outline-variant/35">
              <p className="text-on-surface-variant text-xs">
                Thanh toán ({guestReceipt.paymentMethod})
              </p>
              <p className="font-mono-num font-bold text-primary mt-0.5">
                {formatVnd(guestReceipt.total)} ({guestReceipt.itemCount} món)
              </p>
            </div>
          </div>
          {onOpenTrackOrder && (
            <div className="pt-1 flex justify-end">
              <button
                type="button"
                onClick={() => onOpenTrackOrder(guestReceipt.orderCode, createdTrackingToken)}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-[#00b14f] hover:bg-[#009944] text-white text-xs sm:text-sm font-bold cursor-pointer inline-flex items-center gap-1.5"
              >
                <span>Theo dõi đơn realtime</span>
                <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Header + Freeship Progress Banner */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <button
              type="button"
              onClick={() => onNavigate('menu')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-on-surface-variant hover:text-espresso mb-1.5 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]">arrow_back</span>
              <span>Quay lại Thực đơn DAU</span>
            </button>
            <h1 className="font-display text-2xl sm:text-4xl font-bold text-espresso">
              Giỏ hàng &amp; Thanh toán ({totalItemCount} món)
            </h1>
            <p className="text-xs sm:text-sm text-on-surface-variant mt-1">
              DAU Artisan Tea · 120–126 Xuân Thủy, Thảo Điền · Cách bạn 1.1 km
            </p>
          </div>
          {cart.length > 0 && (
            <button
              type="button"
              onClick={onClearCart}
              className="text-xs font-semibold text-error hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]">delete_sweep</span>
              <span>Xóa tất cả</span>
            </button>
          )}
        </div>

        <div className="bg-surface-container-low rounded-2xl px-5 py-3.5 border border-outline-variant/45 space-y-2">
          <div className="flex items-center justify-between gap-3 text-xs sm:text-sm">
            <div className="flex items-center gap-2 font-semibold text-espresso">
              <span className="material-symbols-outlined text-[19px] text-[#00b14f]">eco</span>
              {qualifiesFreeShip ? (
                <span>Tuyệt vời! Bạn đã đạt ưu đãi Freeship Xanh cho đơn hàng này.</span>
              ) : (
                <span>
                  Mua thêm{' '}
                  <strong className="font-mono-num text-terracotta">
                    {formatVnd(remainingForFreeShip)}
                  </strong>{' '}
                  để được <strong>Freeship Xanh 0đ</strong> (gói Nhanh / Tiết kiệm)!
                </span>
              )}
            </div>
            <span className="font-mono-num font-bold text-primary">{progressPct}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-surface-container-lowest overflow-hidden">
            <div
              className="h-full rounded-full bg-[#00b14f] transition-all duration-500"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Main Content */}
      {cart.length === 0 ? (
        <div className="bg-surface-container-lowest rounded-3xl p-12 text-center shadow-zen border border-outline-variant/40 space-y-5">
          <div className="w-20 h-20 rounded-full bg-zen-beige text-amber flex items-center justify-center mx-auto">
            <span className="material-symbols-outlined text-4xl">shopping_bag</span>
          </div>
          <h2 className="font-display text-2xl font-bold text-espresso">
            Giỏ hàng của bạn đang trống
          </h2>
          <p className="text-sm text-on-surface-variant max-w-md mx-auto">
            Hãy chọn một tách trà thanh mát hoặc chiếc bánh ngọt thủ công để bắt đầu khoảng
            thời gian thư giãn của bạn nhé.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('menu')}
              className="px-7 py-3 rounded-2xl bg-[#00b14f] hover:bg-[#009944] text-white font-bold text-sm transition-colors cursor-pointer"
            >
              Khám phá Menu DAU
            </button>
            <button
              type="button"
              onClick={() => onNavigate('for-you')}
              className="px-6 py-3 rounded-2xl border border-outline-variant text-espresso font-semibold text-sm hover:bg-zen-beige transition-colors cursor-pointer"
            >
              Gợi ý theo gu
            </button>
          </div>
        </div>
      ) : (
        /* LAYOUT NGANG TOÀN MÀN HÌNH DESKTOP: 2 CỘT RỘNG RÃI */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
          {/* =====================================================================
           * CỘT TRÁI (7/12): Tóm tắt đơn -> Thường được đặt cùng -> Dụng cụ ăn uống -> Địa chỉ & Tùy chọn giao hàng
           * ===================================================================== */}
          <div className="lg:col-span-7 space-y-6">
            {/* 1. TÓM TẮT ĐƠN HÀNG (Trái: "Tóm tắt đơn hàng" | Phải: chữ thuần "Thêm món") */}
            <section className="bg-surface-container-lowest rounded-3xl shadow-zen border border-outline-variant/40 overflow-hidden">
              <div className="px-6 py-4 border-b border-outline-variant/35 flex items-center justify-between gap-4 bg-[#FBF9F5]">
                <h2 className="font-display text-lg sm:text-xl font-bold text-espresso">
                  Tóm tắt đơn hàng
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('menu')}
                  className="text-sm font-bold text-[#00b14f] hover:text-[#008f3f] hover:underline transition-colors cursor-pointer bg-transparent p-0 border-0"
                >
                  Thêm món
                </button>
              </div>

              <div className="divide-y divide-outline-variant/35">
                {cart.map((item) => (
                  <div
                    key={item.cartKey}
                    className="p-4 sm:p-5 flex items-start gap-4 hover:bg-zen-beige/45 transition-colors"
                  >
                    <div
                      onClick={() => onSelectProduct(item.productId)}
                      className="w-20 h-20 rounded-2xl overflow-hidden bg-surface-container-low shrink-0 cursor-pointer"
                    >
                      <SafeImage
                        src={item.image}
                        alt={item.name}
                        className="w-full h-full object-cover"
                      />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <h3
                          onClick={() => onSelectProduct(item.productId)}
                          className="font-display font-bold text-base sm:text-lg text-espresso hover:text-primary cursor-pointer truncate"
                        >
                          {item.name}
                        </h3>
                        <button
                          type="button"
                          onClick={() => onRemoveItem(item.cartKey)}
                          className="text-outline hover:text-error p-1 cursor-pointer shrink-0"
                          title="Xóa món"
                          aria-label={`Xóa ${item.name}`}
                        >
                          <span className="material-symbols-outlined text-[19px]">delete</span>
                        </button>
                      </div>

                      <div className="mt-1 space-y-0.5">
                        {(item.size || item.ice || item.sugar) && (
                          <p className="text-xs text-secondary font-medium">
                            {[item.size, item.ice, item.sugar].filter(Boolean).join(' · ')}
                          </p>
                        )}
                        {item.toppings && item.toppings.length > 0 && (
                          <p className="text-xs text-primary font-medium">
                            Topping: {item.toppings.join(', ')}
                          </p>
                        )}
                        {item.addons && item.addons.length > 0 && (
                          <p className="text-xs text-on-surface-variant">
                            Tùy chọn thêm: {item.addons.join(', ')}
                          </p>
                        )}
                        {item.note && (
                          <p className="text-xs italic text-terracotta">
                            Lưu ý cho quán: &ldquo;{item.note}&rdquo;
                          </p>
                        )}
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-3">
                        <div className="inline-flex items-center rounded-xl border border-outline-variant/60 bg-zen-beige p-0.5">
                          <button
                            type="button"
                            onClick={() => onUpdateQty(item.cartKey, -1)}
                            className="w-7 h-7 rounded-lg hover:bg-surface-container-lowest flex items-center justify-center cursor-pointer"
                            aria-label="Giảm số lượng"
                          >
                            <span className="material-symbols-outlined text-[16px]">remove</span>
                          </button>
                          <span className="font-mono-num w-8 text-center text-xs font-bold">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => onUpdateQty(item.cartKey, 1)}
                            className="w-7 h-7 rounded-lg hover:bg-surface-container-lowest flex items-center justify-center cursor-pointer"
                            aria-label="Tăng số lượng"
                          >
                            <span className="material-symbols-outlined text-[16px]">add</span>
                          </button>
                        </div>

                        <span className="font-mono-num font-bold text-espresso text-base">
                          {formatVnd(item.unitPrice * item.quantity)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* 2. GỢI Ý MUA KÈM THEO KHUNG GIỜ */}
            <section className="bg-surface-container-lowest rounded-3xl p-5 sm:p-6 shadow-zen border border-outline-variant/40 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-bold text-espresso flex items-center gap-2">
                    <span className="material-symbols-outlined text-[20px] text-[#00b14f]">
                      auto_awesome
                    </span>
                    <span>{activeSuggestionConfig.headline}</span>
                  </h2>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    {activeSuggestionConfig.subtitle}
                    {suggestionAnchor ? ` · Cá nhân hóa theo ${suggestionAnchor.name} trong giỏ` : ''}
                  </p>
                </div>
                <span className="text-[11px] font-semibold text-[#2c4c35] bg-[#FBF9F5] border border-[#7FA882]/40 px-3 py-1 rounded-full">
                  {activeSuggestionConfig.timeRangeLabel}
                </span>
              </div>

              <div
                className="flex gap-2 overflow-x-auto no-scrollbar pb-1"
                role="tablist"
                aria-label="Khung giờ gợi ý"
              >
                {(Object.keys(TIME_SLOT_CONFIGS) as TimeSlotKey[]).map((slot) => {
                  const config = TIME_SLOT_CONFIGS[slot];
                  const isSelected = selectedSuggestionSlot === slot;
                  return (
                    <button
                      key={slot}
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      onClick={() => setSelectedSuggestionSlot(slot)}
                      className={`shrink-0 rounded-full px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#2c4c35] text-white'
                          : 'bg-[#FBF9F5] text-espresso border border-outline-variant/50 hover:border-[#2c4c35]/50'
                      }`}
                    >
                      {config.label}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setSuggestionsRefreshKey((key) => key + 1)}
                  className="ml-auto shrink-0 rounded-full px-3 py-2 text-xs font-semibold text-[#2c4c35] hover:bg-[#7FA882]/15 cursor-pointer"
                  aria-label="Tải lại gợi ý"
                  title="Tải lại gợi ý"
                >
                  <span className="material-symbols-outlined text-[17px] align-middle">refresh</span>
                </button>
              </div>

              {suggestionsError && (
                <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-xs text-red-700">
                  {suggestionsError}
                </p>
              )}

              {suggestionsLoading ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5" aria-busy="true">
                  {[0, 1, 2, 3].map((item) => (
                    <div
                      key={item}
                      className="h-[88px] rounded-2xl border border-outline-variant/30 bg-[#FBF9F5] animate-pulse"
                    />
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {cartSuggestions.length === 0 ? (
                    <p className="col-span-full rounded-xl bg-[#FBF9F5] px-4 py-5 text-center text-xs text-on-surface-variant">
                      Chưa tìm thấy món phù hợp cho khung giờ này.
                    </p>
                  ) : (
                    cartSuggestions.map(({ product: p, reason, timeBadge }) => (
                      <div
                      key={p.id}
                      className="rounded-2xl border border-outline-variant/40 bg-[#FBF9F5]/75 hover:bg-[#FBF9F5] hover:border-[#00b14f]/55 p-3 flex items-center gap-3 transition-all"
                      >
                      <button
                        type="button"
                        onClick={() => onSelectProduct(p.id)}
                        className="w-16 h-16 rounded-xl overflow-hidden bg-surface-container shrink-0 cursor-pointer"
                      >
                        <SafeImage
                          src={p.image}
                          alt={p.name}
                          className="w-full h-full object-cover"
                        />
                      </button>

                      <div className="flex-1 min-w-0">
                        <button
                          type="button"
                          onClick={() => onSelectProduct(p.id)}
                          className="text-left font-display text-sm font-bold text-espresso hover:text-[#00b14f] truncate block w-full cursor-pointer"
                        >
                          {p.name}
                        </button>
                        <p className="text-[11px] text-on-surface-variant truncate mt-0.5">
                          {p.shortDesc}
                        </p>
                        <p className="text-[10px] text-[#2c4c35] truncate mt-0.5">
                          {timeBadge ? `${timeBadge} · ` : ''}
                          {reason}
                        </p>
                        <p className="font-mono-num text-xs font-bold text-espresso mt-1">
                          {formatVnd(p.basePrice)}
                        </p>
                      </div>

                      {!isAccountSuspended && (
                        <button
                          type="button"
                          onClick={() => onQuickAdd(p)}
                          className="h-9 shrink-0 rounded-full bg-white px-2.5 text-[#00b14f] border border-[#00b14f] hover:bg-[#00b14f] hover:text-white flex items-center justify-center gap-0.5 transition-colors cursor-pointer shadow-xs"
                          aria-label={`Thêm nhanh ${p.name}`}
                          title={`Thêm nhanh ${p.name}`}
                        >
                          <span className="material-symbols-outlined text-[19px]">add</span>
                          <span className="hidden sm:inline text-[10px] font-semibold">Thêm nhanh</span>
                        </button>
                      )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </section>

            {/* 3. DỤNG CỤ ĂN UỐNG (Checkbox như GrabFood) */}
            <section className="bg-surface-container-lowest rounded-3xl px-5 sm:px-6 py-4 shadow-zen border border-outline-variant/40">
              <label className="flex items-center justify-between gap-4 cursor-pointer select-none">
                <div className="flex items-center gap-3.5">
                  <div className="w-10 h-10 rounded-2xl bg-zen-beige text-[#2c4c35] flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-[21px]">restaurant</span>
                  </div>
                  <div>
                    <h3 className="font-display text-base font-bold text-espresso">
                      Dụng cụ ăn uống
                    </h3>
                    <p className="text-xs text-on-surface-variant">
                      Chỉ yêu cầu khi thật sự cần.
                    </p>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={needUtensils}
                  onChange={(e) => setNeedUtensils(e.target.checked)}
                  className="w-5 h-5 rounded accent-[#00b14f] cursor-pointer shrink-0"
                />
              </label>
            </section>

            {/* 4. ĐỊA CHỈ GIAO HÀNG & HỖ TRỢ TÀI XẾ */}
            <section
              id="guest-delivery-section"
              className="bg-surface-container-lowest rounded-3xl p-5 sm:p-6 shadow-zen border border-outline-variant/40 space-y-4 scroll-mt-24"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-espresso flex items-center gap-2">
                  <span className="material-symbols-outlined text-[20px] text-[#e5484d]">
                    location_on
                  </span>
                  <span>Thông tin giao hàng</span>
                </h2>
                {user.isSignedIn ? (
                  <button
                    type="button"
                    onClick={() => onNavigate('account-addresses')}
                    className="text-xs font-bold text-[#00b14f] hover:underline cursor-pointer"
                  >
                    Quản lý sổ địa chỉ
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setGuestName('Nguyễn Minh Anh');
                        setGuestPhone('0908123456');
                        setGuestAddress('24 Xuân Thủy, P. Thảo Điền, TP. Thủ Đức, TP.HCM');
                        if (!invoiceEmail) setInvoiceEmail('minhanh@example.com');
                        setGuestErrors({});
                      }}
                      className="text-xs font-semibold text-terracotta hover:underline cursor-pointer"
                    >
                      Điền mẫu
                    </button>
                    <span className="text-outline">·</span>
                    <button
                      type="button"
                      onClick={() => onNavigate('auth')}
                      className="text-xs font-semibold text-[#00b14f] hover:underline cursor-pointer"
                    >
                      Đăng nhập
                    </button>
                  </div>
                )}
              </div>

              {(!user.isSignedIn || addresses.length === 0) && (
                <p className="text-xs text-on-surface-variant bg-[#FBF9F5] border border-outline-variant/40 rounded-xl px-3.5 py-2.5">
                  {user.isSignedIn
                    ? 'Tài khoản của bạn chưa có địa chỉ đã lưu — vui lòng nhập thông tin nhận hàng bên dưới để hoàn tất đơn.'
                    : 'Đặt hàng nhanh không cần đăng nhập — vui lòng điền đầy đủ thông tin nhận hàng bên dưới.'}
                </p>
              )}

              {user.isSignedIn && addresses.length > 0 ? (
                <div className="space-y-3">
                  <select
                    value={selectedAddress?.id || ''}
                    onChange={(e) => setSelectedAddressId(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-2xl bg-zen-beige border border-outline-variant/50 text-sm font-semibold text-espresso focus:outline-none focus:border-[#00b14f] cursor-pointer"
                  >
                    {addresses.map((addr) => (
                      <option key={addr.id} value={addr.id}>
                        {addr.label} — {addr.street}, {addr.wardDistrictCity}
                      </option>
                    ))}
                  </select>

                  {selectedAddress && (
                    <div className="px-4 py-3 rounded-2xl bg-[#FBF9F5] border border-outline-variant/35 text-xs sm:text-sm space-y-0.5">
                      <p className="font-bold text-espresso">
                        {selectedAddress.recipientName} ·{' '}
                        <span className="font-mono-num">{selectedAddress.phone}</span>
                      </p>
                      <p className="text-on-surface-variant">
                        {selectedAddress.street}, {selectedAddress.wardDistrictCity}
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1">
                    <label
                      htmlFor="guest-name-input"
                      className="block text-xs font-semibold text-espresso"
                    >
                      Họ và tên người nhận *
                    </label>
                    <input
                      id="guest-name-input"
                      type="text"
                      required
                      value={guestName}
                      onChange={(e) => {
                        setGuestName(e.target.value);
                        if (guestErrors.name) setGuestErrors((p) => ({ ...p, name: undefined }));
                      }}
                      placeholder="Nguyễn Văn A"
                      className={`w-full px-3.5 py-2.5 rounded-xl bg-zen-beige border text-sm focus:outline-none ${
                        guestErrors.name
                          ? 'border-error'
                          : 'border-outline-variant/60 focus:border-[#00b14f]'
                      }`}
                    />
                    {guestErrors.name && (
                      <p className="text-[11px] text-error font-medium">{guestErrors.name}</p>
                    )}
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="guest-phone-input"
                      className="block text-xs font-semibold text-espresso"
                    >
                      Số điện thoại (10 số) *
                    </label>
                    <input
                      id="guest-phone-input"
                      type="tel"
                      inputMode="numeric"
                      maxLength={12}
                      required
                      value={guestPhone}
                      onChange={(e) => {
                        setGuestPhone(e.target.value);
                        if (guestErrors.phone) setGuestErrors((p) => ({ ...p, phone: undefined }));
                      }}
                      placeholder="0901234567"
                      className={`w-full px-3.5 py-2.5 rounded-xl bg-zen-beige border text-sm font-mono-num focus:outline-none ${
                        guestErrors.phone
                          ? 'border-error'
                          : 'border-outline-variant/60 focus:border-[#00b14f]'
                      }`}
                    />
                    {guestErrors.phone && (
                      <p className="text-[11px] text-error font-medium">{guestErrors.phone}</p>
                    )}
                  </div>

                  <div className="space-y-1 sm:col-span-2">
                    <label
                      htmlFor="guest-address-input"
                      className="block text-xs font-semibold text-espresso"
                    >
                      Địa chỉ giao hàng *
                    </label>
                    <input
                      id="guest-address-input"
                      type="text"
                      required
                      value={guestAddress}
                      onChange={(e) => {
                        setGuestAddress(e.target.value);
                        if (guestErrors.address)
                          setGuestErrors((p) => ({ ...p, address: undefined }));
                      }}
                      placeholder="Số nhà, tên đường, phường/xã, quận..."
                      className={`w-full px-3.5 py-2.5 rounded-xl bg-zen-beige border text-sm focus:outline-none ${
                        guestErrors.address
                          ? 'border-error'
                          : 'border-outline-variant/60 focus:border-[#00b14f]'
                      }`}
                    />
                    {guestErrors.address && (
                      <p className="text-[11px] text-error font-medium">{guestErrors.address}</p>
                    )}
                  </div>
                </div>
              )}

              {/* Số tầng / căn hộ - Hỗ trợ tài xế giao hàng */}
              <div className="pt-1 flex flex-col sm:flex-row sm:items-center gap-2.5">
                <div className="flex items-center gap-2 shrink-0">
                  <span className="material-symbols-outlined text-[18px] text-primary">
                    description
                  </span>
                  <span className="text-xs font-semibold text-espresso">
                    Số tầng / căn hộ
                  </span>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#e6f3fe] text-[#0969da]">
                    Hỗ trợ tài xế giao hàng
                  </span>
                </div>
                <input
                  type="text"
                  value={driverNote}
                  onChange={(e) => setDriverNote(e.target.value)}
                  placeholder="VD: Tầng 4 - Bàn lễ tân, gọi khi tới cổng..."
                  className="flex-1 px-3.5 py-2 rounded-xl bg-[#FBF9F5] border border-outline-variant/45 text-xs sm:text-sm focus:outline-none focus:border-[#00b14f]"
                />
              </div>
            </section>

            {/* 5. TÙY CHỌN GIAO HÀNG (4 lựa chọn giống ảnh + làm mờ Tiết kiệm khi sắp đóng cửa + chọn ngày/giờ cho Đặt giao sau) */}
            <section className="bg-surface-container-lowest rounded-3xl p-5 sm:p-6 shadow-zen border border-outline-variant/40 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-lg font-bold text-espresso flex items-center gap-2">
                  <span className="material-symbols-outlined text-[20px] text-[#00b14f]">
                    local_shipping
                  </span>
                  <span>Tùy chọn giao hàng</span>
                </h2>

                {/* Công tắc mô phỏng giờ sắp đóng cửa để kiểm tra trạng thái Tiết kiệm */}
                <button
                  type="button"
                  onClick={() => setIsNearClosing((prev) => !prev)}
                  className={`text-xs font-semibold px-3 py-1.5 rounded-full border transition-colors cursor-pointer flex items-center gap-1.5 ${
                    isNearClosing
                      ? 'bg-amber/15 border-amber text-espresso'
                      : 'bg-[#FBF9F5] border-outline-variant/60 text-on-surface-variant hover:border-espresso/40'
                  }`}
                  title="Bấm để chuyển đổi trạng thái Giờ thường / Sắp đóng cửa (21:45)"
                >
                  <span className="material-symbols-outlined text-[15px]">schedule</span>
                  <span>
                    {isNearClosing
                      ? 'Đang giả lập: Sắp đóng cửa (21:45)'
                      : 'Giờ mở cửa (07:00 – 22:00) · Thử sắp đóng cửa'}
                  </span>
                </button>
              </div>

              <div className="space-y-2.5">
                {/* 5.1 Ưu tiên */}
                <label
                  className={`flex items-center justify-between gap-4 p-4 rounded-2xl border transition-all cursor-pointer ${
                    deliveryOption === 'priority'
                      ? 'bg-[#f1fbf5] border-[#00b14f] ring-1 ring-[#00b14f]/25'
                      : 'bg-white border-outline-variant/50 hover:border-outline'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <input
                      type="radio"
                      name="dau-delivery-option"
                      checked={deliveryOption === 'priority'}
                      onChange={() => setDeliveryOption('priority')}
                      className="mt-1 w-4 h-4 accent-[#00b14f] cursor-pointer shrink-0"
                    />
                    <div>
                      <div className="flex items-center gap-1.5 text-sm font-bold text-espresso">
                        <span>Ưu tiên</span>
                        <span className="material-symbols-outlined text-[16px] text-[#00b14f]">
                          bolt
                        </span>
                        <span>· 16 phút</span>
                      </div>
                      <p className="text-xs font-medium text-[#0969da] mt-0.5">
                        Cam kết giao hàng đúng hẹn
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-mono-num text-sm font-bold text-espresso">
                      {formatVnd(deliveryFeeMap.priority.final)}
                    </span>
                    <span className="font-mono-num text-xs text-outline line-through ml-1.5">
                      {formatVnd(deliveryFeeMap.priority.base)}
                    </span>
                  </div>
                </label>

                {/* 5.2 Nhanh */}
                <label
                  className={`flex items-center justify-between gap-4 p-4 rounded-2xl border transition-all cursor-pointer ${
                    deliveryOption === 'fast'
                      ? 'bg-[#f1fbf5] border-[#00b14f] ring-1 ring-[#00b14f]/25'
                      : 'bg-white border-outline-variant/50 hover:border-outline'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <input
                      type="radio"
                      name="dau-delivery-option"
                      checked={deliveryOption === 'fast'}
                      onChange={() => setDeliveryOption('fast')}
                      className="w-4 h-4 accent-[#00b14f] cursor-pointer shrink-0"
                    />
                    <div>
                      <div className="text-sm font-bold text-espresso">
                        Nhanh · 24 phút
                      </div>
                      <p className="text-xs text-on-surface-variant">
                        Giao trực tiếp từ quầy pha chế DAU
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-mono-num text-sm font-bold text-espresso">
                      {deliveryFeeMap.fast.final === 0
                        ? '0đ'
                        : formatVnd(deliveryFeeMap.fast.final)}
                    </span>
                    <span className="font-mono-num text-xs text-outline line-through ml-1.5">
                      {formatVnd(deliveryFeeMap.fast.base)}
                    </span>
                  </div>
                </label>

                {/* 5.3 Tiết kiệm (Làm mờ và không cho chọn khi sắp đến giờ đóng cửa) */}
                <label
                  className={`flex items-center justify-between gap-4 p-4 rounded-2xl border transition-all ${
                    isNearClosing
                      ? 'bg-gray-100/80 border-gray-200 opacity-55 cursor-not-allowed select-none'
                      : deliveryOption === 'saver'
                      ? 'bg-[#f1fbf5] border-[#00b14f] ring-1 ring-[#00b14f]/25 cursor-pointer'
                      : 'bg-white border-outline-variant/50 hover:border-outline cursor-pointer'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <input
                      type="radio"
                      name="dau-delivery-option"
                      disabled={isNearClosing}
                      checked={!isNearClosing && deliveryOption === 'saver'}
                      onChange={() => {
                        if (!isNearClosing) setDeliveryOption('saver');
                      }}
                      className="mt-1 w-4 h-4 accent-[#00b14f] cursor-pointer disabled:cursor-not-allowed shrink-0"
                    />
                    <div>
                      <div className="text-sm font-bold text-espresso">
                        Tiết kiệm {isNearClosing ? '' : '· 40 phút'}
                      </div>
                      {isNearClosing ? (
                        <p className="text-xs text-gray-600 mt-0.5 leading-relaxed">
                          Không khả dụng vì quán có thể đóng cửa trước khi tài xế đến.
                        </p>
                      ) : (
                        <p className="text-xs text-on-surface-variant mt-0.5">
                          Ghép tuyến giao hàng thân thiện môi trường, cước phí thấp hơn
                        </p>
                      )}
                    </div>
                  </div>

                  {!isNearClosing && (
                    <div className="text-right shrink-0">
                      <span className="font-mono-num text-sm font-bold text-espresso">
                        {deliveryFeeMap.saver.final === 0
                          ? '0đ'
                          : formatVnd(deliveryFeeMap.saver.final)}
                      </span>
                      <span className="font-mono-num text-xs text-outline line-through ml-1.5">
                        {formatVnd(deliveryFeeMap.saver.base)}
                      </span>
                    </div>
                  )}
                </label>

                {/* 5.4 Đặt giao sau (Có chọn ngày & thời gian giao) */}
                <div
                  className={`rounded-2xl border transition-all ${
                    deliveryOption === 'scheduled'
                      ? 'bg-[#f1fbf5] border-[#00b14f] ring-1 ring-[#00b14f]/25'
                      : 'bg-white border-outline-variant/50 hover:border-outline'
                  }`}
                >
                  <label className="flex items-center justify-between gap-4 p-4 cursor-pointer">
                    <div className="flex items-center gap-3">
                      <input
                        type="radio"
                        name="dau-delivery-option"
                        checked={deliveryOption === 'scheduled'}
                        onChange={() => setDeliveryOption('scheduled')}
                        className="w-4 h-4 accent-[#00b14f] cursor-pointer shrink-0"
                      />
                      <div>
                        <div className="text-sm font-bold text-espresso">
                          Đặt giao sau
                        </div>
                        <p className="text-xs text-on-surface-variant">
                          Hẹn ngày và khung giờ bạn muốn nhận đồ uống
                        </p>
                      </div>
                    </div>
                    <span className="font-mono-num text-sm font-bold text-espresso shrink-0">
                      {deliveryFeeMap.scheduled.final === 0
                        ? '0đ'
                        : formatVnd(deliveryFeeMap.scheduled.final)}
                    </span>
                  </label>

                  {deliveryOption === 'scheduled' && (
                    <div className="px-4 pb-4 pt-2 border-t border-[#00b14f]/20 grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label
                          htmlFor="dau-schedule-date"
                          className="block text-xs font-semibold text-espresso"
                        >
                          Chọn ngày nhận
                        </label>
                        <input
                          id="dau-schedule-date"
                          type="date"
                          min={getTodayIsoDate()}
                          value={scheduledDate}
                          onChange={(e) => setScheduledDate(e.target.value)}
                          className="w-full px-3.5 py-2 rounded-xl bg-white border border-outline-variant/60 text-sm font-medium text-espresso focus:outline-none focus:border-[#00b14f]"
                        />
                      </div>

                      <div className="space-y-1">
                        <label
                          htmlFor="dau-schedule-time"
                          className="block text-xs font-semibold text-espresso"
                        >
                          Chọn khung giờ nhận
                        </label>
                        <select
                          id="dau-schedule-time"
                          value={scheduledTime}
                          onChange={(e) => setScheduledTime(e.target.value)}
                          className="w-full px-3.5 py-2 rounded-xl bg-white border border-outline-variant/60 text-sm font-medium text-espresso focus:outline-none focus:border-[#00b14f] cursor-pointer"
                        >
                          {SCHEDULE_TIME_SLOTS.map((slot) => (
                            <option key={slot} value={slot}>
                              {slot}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </section>
          </div>

          {/* =====================================================================
           * CỘT PHẢI (5/12): Thông tin thanh toán, Ưu đãi & Điểm, Tổng cộng & Nút Xác nhận đặt hàng
           * ===================================================================== */}
          <aside
            id="checkout-panel"
            className="lg:col-span-5 space-y-5 lg:sticky lg:top-24 scroll-mt-24"
          >
            {/* Card Thanh toán + Ưu đãi + Tổng cộng */}
            <div className="bg-surface-container-lowest rounded-3xl p-6 sm:p-7 shadow-zen border border-outline-variant/45 space-y-5">
              {/* 1. Thông tin thanh toán (2 Radio buttons) */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-lg font-bold text-espresso">
                    Thông tin thanh toán
                  </h2>
                  <span className="text-xs font-semibold text-primary">
                    {user.isSignedIn
                      ? `Thành viên · ${user.name.split(' ').slice(-2).join(' ')}`
                      : 'Khách vãng lai'}
                  </span>
                </div>

                <div className="space-y-2">
                  {(
                    [
                      {
                        id: 'Tiền mặt khi nhận hàng',
                        label: 'Tiền mặt khi nhận hàng (COD)',
                        desc: 'Thanh toán trực tiếp bằng tiền mặt khi shipper giao tới.',
                        icon: 'payments',
                      },
                      {
                        id: 'VNPay',
                        label: 'Thanh toán qua VNPay',
                        desc: 'Thanh toán trực tuyến qua cổng VNPay Sandbox (QR, ATM nội địa, Visa/Master) — gửi hóa đơn qua Email.',
                        icon: 'qr_code_2',
                      },
                    ] as const
                  ).map((method) => {
                    const selected = paymentMethod === method.id;
                    return (
                      <label
                        key={method.id}
                        className={`flex items-start gap-3 p-3.5 rounded-2xl border transition-all cursor-pointer ${
                          selected
                            ? 'bg-[#f1fbf5] border-[#00b14f] ring-1 ring-[#00b14f]/25'
                            : 'bg-zen-beige/55 border-outline-variant/50 hover:border-outline'
                        }`}
                      >
                        <input
                          type="radio"
                          name="dau-payment-method"
                          checked={selected}
                          onChange={() => {
                            setPaymentMethod(method.id);
                            if (method.id !== 'VNPay' && guestErrors.email) {
                              setGuestErrors((prev) => ({ ...prev, email: undefined }));
                            }
                          }}
                          className="mt-0.5 w-4 h-4 accent-[#00b14f] cursor-pointer shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-espresso">
                            <span className="material-symbols-outlined text-[17px] text-[#00b14f]">
                              {method.icon}
                            </span>
                            <span>{method.label}</span>
                          </div>
                          <p className="text-[11px] text-on-surface-variant mt-0.5">
                            {method.desc}
                          </p>
                        </div>
                      </label>
                    );
                  })}
                </div>

                {paymentMethod === 'VNPay' && (
                  <div className="p-3.5 rounded-2xl bg-[#FBF9F5] border border-[#00b14f]/45 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="vnpay-email-input"
                        className="block text-xs font-bold text-espresso"
                      >
                        Email nhận hóa đơn VNPay *
                      </label>
                      <span className="text-[11px] font-semibold text-[#0066cc]">
                        Bắt buộc khi chọn VNPay
                      </span>
                    </div>
                    <input
                      id="vnpay-email-input"
                      type="email"
                      required
                      value={invoiceEmail}
                      onChange={(e) => {
                        setInvoiceEmail(e.target.value);
                        if (guestErrors.email) {
                          setGuestErrors((prev) => ({ ...prev, email: undefined }));
                        }
                      }}
                      onBlur={() => {
                        if (paymentMethod === 'VNPay' && !isValidEmail(invoiceEmail)) {
                          setGuestErrors((prev) => ({
                            ...prev,
                            email: 'Vui lòng nhập Email hợp lệ để nhận hóa đơn VNPay.',
                          }));
                        }
                      }}
                      placeholder="name@example.com"
                      className={`w-full px-3.5 py-2.5 rounded-xl bg-white border text-sm focus:outline-none ${
                        guestErrors.email
                          ? 'border-red-500 ring-1 ring-red-500/20'
                          : 'border-outline-variant/60 focus:border-[#00b14f]'
                      }`}
                    />
                    {guestErrors.email && (
                      <p role="alert" className="text-xs text-red-600 font-medium">
                        {guestErrors.email}
                      </p>
                    )}
                    <p className="text-[11px] text-on-surface-variant leading-relaxed">
                      Hóa đơn điện tử và mã giao dịch sẽ gửi đến email này sau khi thanh toán thành công qua cổng <strong>VNPay Sandbox</strong> (môi trường thử nghiệm có xác thực chữ ký số, không trừ tiền thật).
                    </p>
                  </div>
                )}
              </div>

              {/* 2. Áp dụng ưu đãi và giảm giá (Mã ưu đãi + DAU Points) */}
              <div className="pt-4 border-t border-outline-variant/35 space-y-3">
                <h3 className="font-display text-sm font-bold text-espresso">
                  Áp dụng ưu đãi và giảm giá
                </h3>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={voucherInput}
                    onChange={(e) => setVoucherInput(e.target.value)}
                    placeholder="Nhập mã (VD: DAUCLUB10)"
                    className="flex-1 px-3.5 py-2.5 rounded-xl bg-zen-beige border border-outline-variant/50 text-sm focus:outline-none focus:border-[#00b14f] uppercase"
                  />
                  <button
                    type="button"
                    onClick={() => handleApplyVoucher()}
                    className="px-4 py-2.5 rounded-xl bg-espresso text-[#faf4ea] text-xs font-bold hover:bg-primary transition-colors cursor-pointer"
                  >
                    Áp dụng
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {Object.keys(VOUCHERS).map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => handleApplyVoucher(code)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors ${
                        appliedVoucher === code
                          ? 'bg-[#00b14f] text-white border-[#00b14f]'
                          : 'border-dashed border-amber text-espresso hover:bg-amber/15'
                      }`}
                    >
                      {code}
                    </button>
                  ))}
                </div>
                {voucherError && <p className="text-xs text-error">{voucherError}</p>}
                {appliedVoucher && VOUCHERS[appliedVoucher] && (
                  <div className="flex items-center justify-between text-xs text-[#2c4c35] font-medium bg-[#f1fbf5] border border-[#00b14f]/30 px-3 py-2 rounded-xl">
                    <span>✓ {VOUCHERS[appliedVoucher].label}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setAppliedVoucher(null);
                        setVoucherInput('');
                      }}
                      className="underline cursor-pointer font-semibold"
                    >
                      Gỡ
                    </button>
                  </div>
                )}

                {/* Đổi DAU Points giảm giá trực tiếp */}
                {user.isSignedIn && (
                  <label
                    className={`flex items-center justify-between gap-3 p-3 rounded-2xl border transition-colors ${
                      canRedeemPoints
                        ? 'bg-[#FBF9F5] border-outline-variant/50 cursor-pointer'
                        : 'bg-gray-50 border-gray-200 opacity-60 cursor-not-allowed'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="w-7 h-7 rounded-full bg-amber/25 text-[#9a6700] font-bold text-xs flex items-center justify-center shrink-0">
                        D
                      </span>
                      <div className="text-xs">
                        <p className="font-bold text-espresso">
                          Dùng 50 DAU Points (giảm 10.000đ)
                        </p>
                        <p className="text-[11px] text-on-surface-variant">
                          Hiện có: <span className="font-mono-num font-semibold">{user.points}</span> điểm
                        </p>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      disabled={!canRedeemPoints}
                      checked={useDauPoints}
                      onChange={(e) => setUseDauPoints(e.target.checked)}
                      className="w-5 h-5 rounded accent-[#00b14f] cursor-pointer disabled:cursor-not-allowed"
                    />
                  </label>
                )}
              </div>

              {/* 3. Nhận sau khi đơn hàng hoàn tất */}
              <div className="pt-3 border-t border-outline-variant/35 flex items-center justify-between text-xs">
                <span className="text-on-surface-variant">Nhận sau khi đơn hàng hoàn tất</span>
                <span className="font-mono-num font-bold text-[#9a6700] bg-amber/15 px-2.5 py-1 rounded-full">
                  +{earnedPoints} DAU Points
                </span>
              </div>

              {/* 4. Chi tiết tổng cộng */}
              <div className="pt-3 border-t border-outline-variant/35 space-y-2 text-sm">
                <div className="flex justify-between text-on-surface-variant">
                  <span>Tạm tính ({totalItemCount} món)</span>
                  <span className="font-mono-num font-medium">{formatVnd(subtotal)}</span>
                </div>
                <div className="flex justify-between text-on-surface-variant gap-2">
                  <span className="truncate">
                    Phí giao hàng ({deliveryOption === 'priority' ? 'Ưu tiên' : deliveryOption === 'fast' ? 'Nhanh' : deliveryOption === 'saver' ? 'Tiết kiệm' : 'Giao sau'})
                  </span>
                  <span className="font-mono-num font-semibold text-primary shrink-0">
                    {shippingFee === 0 ? 'Miễn phí (0đ)' : formatVnd(shippingFee)}
                  </span>
                </div>
                {discount > 0 && (
                  <div className="flex justify-between text-terracotta font-medium">
                    <span>Mã ưu đãi ({appliedVoucher})</span>
                    <span className="font-mono-num">-{formatVnd(discount)}</span>
                  </div>
                )}
                {pointsDiscount > 0 && (
                  <div className="flex justify-between text-terracotta font-medium">
                    <span>Đổi 50 DAU Points</span>
                    <span className="font-mono-num">-{formatVnd(pointsDiscount)}</span>
                  </div>
                )}

                <div className="pt-3 border-t border-outline-variant/35 flex justify-between items-baseline">
                  <div>
                    <span className="font-display font-bold text-lg text-espresso block">
                      Tổng cộng
                    </span>
                    {totalSaved > 0 && (
                      <span className="text-[11px] font-semibold text-[#00b14f]">
                        Bạn tiết kiệm được {formatVnd(totalSaved)}!
                      </span>
                    )}
                  </div>
                  <div className="text-right">
                    <span className="font-mono-num font-bold text-2xl text-espresso">
                      {formatVnd(total)}
                    </span>
                    {totalSaved > 0 && (
                      <span className="block font-mono-num text-xs text-outline line-through">
                        {formatVnd(subtotal + originalShippingFee)}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {isAccountWarning && (
                <div
                  role="status"
                  className="rounded-2xl border border-[#F5C57B] bg-[#FFF8EB] p-3.5 text-xs text-[#7A4A0B] flex items-start gap-2.5 leading-relaxed"
                >
                  <span className="material-symbols-outlined text-[18px] text-[#B76E00] shrink-0 mt-0.5">
                    warning
                  </span>
                  <span>
                    <strong>Lưu ý tín nhiệm:</strong> Bạn đã có{' '}
                    <span className="font-mono-num font-bold">{violationCount || 1}</span> lần vi phạm chính sách nhận hàng. Tài khoản sẽ bị khóa nếu vi phạm lần thứ 3 — vui lòng giữ điện thoại và nhận hàng đúng hẹn.
                  </span>
                </div>
              )}

              {checkoutError && (
                <div
                  id="checkout-error-banner"
                  role="alert"
                  className="rounded-2xl border border-[#F5B5B0] bg-[#FDECEC] p-3.5 text-xs text-[#912018] flex items-start gap-2.5 leading-relaxed font-medium scroll-mt-24"
                >
                  <span className="material-symbols-outlined text-[18px] text-[#C93B32] shrink-0 mt-0.5">
                    block
                  </span>
                  <span>{checkoutError}</span>
                </div>
              )}

              {!user.isSignedIn && !isAccountSuspended && (
                <label className="flex items-start gap-2.5 p-3 rounded-2xl bg-[#FBF9F5] border border-outline-variant/45 text-xs cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={guestCreateMemberOptIn}
                    onChange={(e) => setGuestCreateMemberOptIn(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded accent-[#00b14f] cursor-pointer shrink-0"
                  />
                  <span className="text-on-surface-variant leading-relaxed">
                    <strong className="text-espresso">Tùy chọn:</strong> Tạo tài khoản thành viên DAU miễn phí bằng SĐT này để tích{' '}
                    <span className="font-mono-num font-bold text-primary">+{earnedPoints} DAU Points</span>
                  </span>
                </label>
              )}

              {/* 5. Nút Đặt hàng (#00b14f) — cho phép cả Thành viên và Khách vãng lai đặt trực tiếp */}
              {isAccountSuspended ? (
                <div className="rounded-2xl border border-[#F5B5B0] bg-[#FDECEC] px-4 py-3.5 text-center text-xs font-semibold text-[#912018]">
                  Chức năng đặt hàng đang tạm khóa. Vui lòng liên hệ hotline 1900 6868.
                </div>
              ) : user.isSignedIn ? (
                <button
                  type="button"
                  disabled={isSubmittingOrder}
                  onClick={async () => {
                    if (isSubmittingOrder) return;
                    setCheckoutError(null);

                    let resolvedAddress: Address | undefined = selectedAddress;
                    if (!resolvedAddress) {
                      const nextErr: {
                        name?: string;
                        phone?: string;
                        address?: string;
                        email?: string;
                      } = {};
                      if (guestName.trim().length < 2) {
                        nextErr.name = 'Vui lòng nhập họ và tên người nhận.';
                      }
                      if (!isValidVnPhone(guestPhone)) {
                        nextErr.phone = 'Số điện thoại phải gồm đúng 10 chữ số (VD: 0908123456).';
                      }
                      if (guestAddress.trim().length < 6) {
                        nextErr.address = 'Vui lòng nhập địa chỉ giao hàng chi tiết.';
                      }
                      if (paymentMethod === 'VNPay' && !isValidEmail(invoiceEmail)) {
                        nextErr.email = 'Vui lòng nhập Email hợp lệ để nhận hóa đơn VNPay.';
                      }
                      if (Object.keys(nextErr).length > 0) {
                        setGuestErrors(nextErr);
                        setCheckoutError(
                          nextErr.name ||
                            nextErr.phone ||
                            nextErr.address ||
                            nextErr.email ||
                            'Vui lòng điền đầy đủ thông tin nhận hàng.'
                        );
                        if (nextErr.name || nextErr.phone || nextErr.address) {
                          document.getElementById('guest-delivery-section')?.scrollIntoView({
                            behavior: 'smooth',
                            block: 'center',
                          });
                        } else if (nextErr.email) {
                          const emailEl = document.getElementById('vnpay-email-input');
                          emailEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                          emailEl?.focus();
                        }
                        return;
                      }
                      resolvedAddress = {
                        id: `addr-${Date.now()}`,
                        label: 'Địa chỉ giao hàng',
                        icon: 'home',
                        recipientName: guestName.trim(),
                        phone: guestPhone.replace(/[\s.-]/g, ''),
                        street: guestAddress.trim(),
                        wardDistrictCity: '',
                        isDefault: true,
                      };
                    } else if (!isValidVnPhone(resolvedAddress.phone)) {
                      setCheckoutError(
                        'Số điện thoại ở địa chỉ đã chọn chưa đủ 10 số. Vui lòng cập nhật trong Sổ địa chỉ.'
                      );
                      return;
                    }

                    if (paymentMethod === 'VNPay' && !isValidEmail(invoiceEmail)) {
                      const msg = 'Vui lòng nhập Email hợp lệ để nhận hóa đơn VNPay.';
                      setGuestErrors((prev) => ({ ...prev, email: msg }));
                      setCheckoutError(msg);
                      const emailEl = document.getElementById('vnpay-email-input');
                      emailEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                      emailEl?.focus();
                      return;
                    }

                    setGuestErrors({});
                    setIsSubmittingOrder(true);
                    const isVnPay = paymentMethod === 'VNPay';
                    try {
                      const res = await onCheckoutMember({
                        address: resolvedAddress,
                        paymentMethod,
                        recipientEmail: isVnPay ? invoiceEmail.trim() : undefined,
                        voucherCode: appliedVoucher || '',
                        discount: totalDiscount,
                        shippingFee,
                        subtotal,
                        total,
                        earnedPoints,
                        deliverySpeedNote: composedDeliveryNote,
                        pointsUsed,
                        deferCartClear: isVnPay,
                      });
                      await applyCheckoutResult(
                        res,
                        resolvedAddress.phone.replace(/[\s.-]/g, '')
                      );
                    } finally {
                      setIsSubmittingOrder(false);
                    }
                  }}
                  className="w-full py-4 rounded-2xl bg-[#00b14f] hover:bg-[#009944] text-white font-bold text-sm sm:text-base transition-all shadow-zen flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <span>
                    {isSubmittingOrder
                      ? paymentMethod === 'VNPay'
                        ? 'Đang chuyển sang VNPay...'
                        : 'Đang gửi đơn...'
                      : paymentMethod === 'VNPay'
                      ? 'Thanh toán qua VNPay'
                      : 'Đặt hàng'}
                  </span>
                  <span className="material-symbols-outlined text-[20px]">check_circle</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isSubmittingOrder}
                  onClick={() => void handleGuestPayClick()}
                  className="w-full py-4 rounded-2xl bg-[#00b14f] hover:bg-[#009944] text-white font-bold text-sm sm:text-base transition-all shadow-zen flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <span>
                    {isSubmittingOrder
                      ? paymentMethod === 'VNPay'
                        ? 'Đang chuyển sang VNPay...'
                        : 'Đang gửi đơn...'
                      : paymentMethod === 'VNPay'
                      ? 'Thanh toán qua VNPay'
                      : 'Đặt hàng'}
                  </span>
                  <span className="material-symbols-outlined text-[20px]">check_circle</span>
                </button>
              )}

              <p className="text-[11px] text-center text-on-surface-variant leading-relaxed">
                Bằng việc đặt đơn này, bạn đồng ý với Điều khoản Sử dụng &amp; Chính sách Giao hàng Xanh của DAU.
              </p>
            </div>
          </aside>
        </div>
      )}

      {/* =====================================================================
       * ALERT DIALOG XÁC NHẬN ĐẶT HÀNG & CHUYỂN TRANG THEO DÕI REALTIME
       * ===================================================================== */}
      {simulatedAlertOpen && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="simulated-order-alert-title"
          className="fixed inset-0 z-50 bg-on-surface/55 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-white rounded-3xl shadow-zen-lg border border-[#00b14f]/30 p-7 sm:p-8 text-center space-y-5 animate-slide-in-up">
            <div className="w-16 h-16 rounded-full bg-[#00b14f]/15 text-[#00b14f] flex items-center justify-center mx-auto">
              <span className="material-symbols-outlined text-[36px]">check_circle</span>
            </div>

            <div className="space-y-2">
              <h3
                id="simulated-order-alert-title"
                className="font-display text-xl sm:text-2xl font-bold text-espresso leading-snug"
              >
                Đơn hàng của bạn đã được gửi đến quán. Nhân viên sẽ xác nhận trong giây lát.
              </h3>
              <p className="text-xs sm:text-sm text-on-surface-variant leading-relaxed">
                {createdOrderId ? (
                  <>
                    Mã đơn <strong className="font-mono-num text-espresso">{createdOrderId}</strong>{' '}
                    ({composedDeliveryNote}). Đang chuyển sang trang Theo dõi đơn realtime...
                  </>
                ) : (
                  <>Quán đang tiếp nhận đơn ({composedDeliveryNote}).</>
                )}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setSimulatedAlertOpen(false);
                  if (user.isSignedIn && createdOrderId && onOpenActivity) {
                    onOpenActivity(createdOrderId);
                  } else if (!user.isSignedIn && createdOrderId && onOpenTrackOrder) {
                    onOpenTrackOrder(createdOrderId, createdTrackingToken);
                  } else if (user.isSignedIn) {
                    onNavigate('activity');
                  }
                }}
                className="flex-1 py-3 px-5 rounded-2xl bg-[#00b14f] hover:bg-[#009944] text-white font-bold text-sm transition-colors cursor-pointer"
              >
                Theo dõi đơn realtime →
              </button>
              <button
                type="button"
                onClick={() => setSimulatedAlertOpen(false)}
                className="py-3 px-5 rounded-2xl border border-outline-variant text-espresso hover:bg-zen-beige font-semibold text-sm transition-colors cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
