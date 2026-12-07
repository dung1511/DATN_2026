import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Order, OrderStatus, ScreenRoute, UserProfile } from '../types';
import { OrderTimeline } from '../components/OrderTimeline';
import { OrderInfoCard } from '../components/OrderInfoCard';
import { OrderItemsList } from '../components/OrderItemsList';
import {
  isTerminalOrderStatus,
  ORDER_STATUS_META,
  ORDER_WORKFLOW_STEPS,
} from '../utils/orderStatus';

interface OrderActivityPageProps {
  user: UserProfile | null;
  orderId: string | null;
  trackingMode?: 'member' | 'guest';
  trackingToken?: string | null;
  fallbackOrders: Order[];
  onSelectOrderId: (id: string) => void;
  onSyncOrder?: (updatedOrder: Order) => void;
  onNavigate: (route: ScreenRoute) => void;
}

const GUEST_TOKENS_SESSION_KEY = 'dau_guest_tracking_tokens';

function normalizePhone(phone?: string): string {
  return String(phone || '').replace(/[\s.-]/g, '').trim();
}

function isOrderOwnedByUser(order: Order, user: UserProfile | null): boolean {
  if (!user || !user.isSignedIn) return false;
  if (user.role === 'admin' || user.role === 'staff') return true;
  if (order.userId && user.id && order.userId === user.id) return true;
  const userPhone = normalizePhone(user.phone);
  const orderPhone = normalizePhone(order.recipientPhone);
  return Boolean(userPhone && orderPhone && userPhone === orderPhone);
}

function readStoredGuestToken(orderId: string | null): string | null {
  if (!orderId) return null;
  try {
    const raw = sessionStorage.getItem(GUEST_TOKENS_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, string>;
    const normalizedKey = orderId.replace(/^#/, '').toLowerCase();
    return parsed[orderId] || parsed[normalizedKey] || null;
  } catch {
    return null;
  }
}

function saveStoredGuestToken(orderId: string | null, token: string | null): void {
  if (!orderId || !token) return;
  try {
    const raw = sessionStorage.getItem(GUEST_TOKENS_SESSION_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    const normalizedKey = orderId.replace(/^#/, '').toLowerCase();
    parsed[orderId] = token;
    parsed[normalizedKey] = token;
    sessionStorage.setItem(GUEST_TOKENS_SESSION_KEY, JSON.stringify(parsed));
  } catch {
    // ignore storage errors
  }
}

export const OrderActivityPage: React.FC<OrderActivityPageProps> = ({
  user,
  orderId,
  trackingMode = 'member',
  trackingToken = null,
  fallbackOrders,
  onSelectOrderId,
  onSyncOrder,
  onNavigate,
}) => {
  const isGuestMode = trackingMode === 'guest';
  const isAuthenticated = Boolean(user && user.isSignedIn);
  const canAccessPage = isGuestMode || isAuthenticated;

  const effectiveToken = useMemo(() => {
    if (trackingToken && trackingToken.trim()) return trackingToken.trim();
    if (typeof window !== 'undefined') {
      const urlToken = new URLSearchParams(window.location.search).get('token');
      if (urlToken && urlToken.trim()) return urlToken.trim();
    }
    return readStoredGuestToken(orderId);
  }, [orderId, trackingToken]);

  useEffect(() => {
    if (orderId && effectiveToken) {
      saveStoredGuestToken(orderId, effectiveToken);
    }
  }, [effectiveToken, orderId]);

  const authorizedFallbackOrders = useMemo(() => {
    if (isGuestMode) {
      if (!orderId) return [];
      const norm = orderId.replace(/^#/, '').toLowerCase();
      return fallbackOrders.filter(
        (o) =>
          o.id.toLowerCase() === orderId.toLowerCase() ||
          o.id.replace(/^#/, '').toLowerCase() === norm
      );
    }
    return isAuthenticated
      ? fallbackOrders.filter((o) => isOrderOwnedByUser(o, user))
      : [];
  }, [fallbackOrders, isAuthenticated, isGuestMode, orderId, user]);

  const [order, setOrder] = useState<Order | null>(() => {
    if (!canAccessPage) return null;
    if (!orderId) return isGuestMode ? null : authorizedFallbackOrders[0] || null;
    const norm = orderId.replace(/^#/, '').toLowerCase();
    return (
      authorizedFallbackOrders.find(
        (o) =>
          o.id.toLowerCase() === orderId.toLowerCase() ||
          o.id.replace(/^#/, '').toLowerCase() === norm
      ) || null
    );
  });
  const [recentOrders, setRecentOrders] = useState<Order[]>(
    isGuestMode ? [] : authorizedFallbackOrders
  );
  const [loading, setLoading] = useState(Boolean(canAccessPage && orderId));
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [clockNow, setClockNow] = useState(() => Date.now());
  const [countdownRefetched, setCountdownRefetched] = useState<string | null>(null);
  const [redirectCountdown, setRedirectCountdown] = useState(3);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  // Toast thông báo nổi ở góc màn hình khi trạng thái đơn thay đổi qua Polling
  const prevStatusRef = useRef<{ orderId: string; status: OrderStatus } | null>(null);
  const [statusToast, setStatusToast] = useState<{
    keyId: number;
    title: string;
    subtitle: string;
    emoji: string;
    isCancelled?: boolean;
  } | null>(null);

  const activeOrderId = !canAccessPage
    ? null
    : isGuestMode
    ? orderId || order?.id || null
    : orderId || order?.id || recentOrders[0]?.id || null;

  const triggerStatusChangeToast = useCallback(
    (nextOrder: Order, forceLabel?: string) => {
      const meta = ORDER_STATUS_META[nextOrder.status] || ORDER_STATUS_META.pending;
      const stepDef = ORDER_WORKFLOW_STEPS.find((s) => s.status === nextOrder.status);
      const emoji =
        nextOrder.status === 'cancelled'
          ? '⚠️'
          : stepDef?.emoji || (nextOrder.status === 'delivered' ? '🎉' : '🍵');
      const latestMsg =
        nextOrder.timeline?.[nextOrder.timeline.length - 1]?.message || '';
      setStatusToast({
        keyId: Date.now(),
        title: forceLabel || `Đơn ${nextOrder.id}: ${meta.label}`,
        subtitle: latestMsg || 'Trạng thái đơn hàng vừa được cập nhật theo thời gian thực.',
        emoji,
        isCancelled: nextOrder.status === 'cancelled',
      });
    },
    []
  );

  useEffect(() => {
    if (!statusToast) return;
    const timer = window.setTimeout(() => {
      setStatusToast(null);
    }, 4800);
    return () => window.clearTimeout(timer);
  }, [statusToast]);

  // Chốt chặn bảo vệ chỉ áp dụng cho chế độ Thành viên (/activity), KHÔNG khóa Khách vãng lai (/track-order)
  useEffect(() => {
    if (canAccessPage) {
      setRedirectCountdown(3);
      return;
    }
    setOrder(null);
    setRecentOrders([]);
    setErrorMessage(null);
    setLoading(false);

    const interval = window.setInterval(() => {
      setRedirectCountdown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    const redirectTimer = window.setTimeout(() => {
      onNavigate('auth');
    }, 3000);

    return () => {
      window.clearInterval(interval);
      window.clearTimeout(redirectTimer);
    };
  }, [canAccessPage, onNavigate]);

  const fetchOrderDetail = useCallback(
    async (targetId: string, silent = false) => {
      if (!canAccessPage) return;
      if (!silent) setLoading(true);
      try {
        const params = new URLSearchParams();
        if (effectiveToken) {
          params.set('token', effectiveToken);
        }
        if (isAuthenticated && user) {
          if (user.id) params.set('userId', user.id);
          if (user.phone) params.set('phone', user.phone);
        }
        const queryString = params.toString();
        const url = `/api/orders/${encodeURIComponent(targetId)}${
          queryString ? `?${queryString}` : ''
        }`;

        const res = await fetch(url);
        if (!res.ok) {
          if (res.status === 404) {
            setErrorMessage(`Không tìm thấy đơn hàng ${targetId} trên hệ thống.`);
            setOrder(null);
          } else if (res.status === 403) {
            const errBody = await res.json().catch(() => ({}));
            setErrorMessage(
              errBody?.error ||
                'Liên kết theo dõi không hợp lệ hoặc bạn không có quyền xem đơn hàng này.'
            );
            setOrder(null);
          }
          return;
        }
        const data = await res.json();
        if (data.order) {
          const freshOrder = data.order as Order;
          if (!isGuestMode && !effectiveToken) {
            const isFallbackOwned = authorizedFallbackOrders.some(
              (f) => f.id === freshOrder.id
            );
            if (!isOrderOwnedByUser(freshOrder, user) && !isFallbackOwned) {
              setOrder(null);
              setErrorMessage('Bạn không có quyền xem chi tiết đơn hàng này.');
              return;
            }
          }

          if (
            prevStatusRef.current &&
            prevStatusRef.current.orderId === freshOrder.id &&
            prevStatusRef.current.status !== freshOrder.status
          ) {
            triggerStatusChangeToast(freshOrder);
          }
          prevStatusRef.current = {
            orderId: freshOrder.id,
            status: freshOrder.status,
          };

          setOrder(freshOrder);
          setErrorMessage(null);
          setCancelError(null);
          onSyncOrder?.(freshOrder);
        }
      } catch {
        // giữ nguyên dữ liệu local fallback nếu mạng chập chờn
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [
      authorizedFallbackOrders,
      canAccessPage,
      effectiveToken,
      isAuthenticated,
      isGuestMode,
      onSyncOrder,
      triggerStatusChangeToast,
      user,
    ]
  );

  // Tải danh sách đơn gần đây cho Thành viên đã đăng nhập
  useEffect(() => {
    if (isGuestMode || !isAuthenticated) return;
    fetch('/api/orders')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.orders)) {
          const ownedOrders = (data.orders as Order[]).filter((o) =>
            isOrderOwnedByUser(o, user)
          );
          if (ownedOrders.length > 0) {
            setRecentOrders(ownedOrders);
            if (!orderId && !order) {
              setOrder(ownedOrders[0]);
              prevStatusRef.current = {
                orderId: ownedOrders[0].id,
                status: ownedOrders[0].status,
              };
              onSelectOrderId(ownedOrders[0].id);
            }
          }
        }
      })
      .catch(() => undefined);
  }, [isAuthenticated, isGuestMode, onSelectOrderId, order, orderId, user]);

  // Fetch ngay khi activeOrderId thay đổi
  useEffect(() => {
    if (!canAccessPage || !activeOrderId) {
      setLoading(false);
      return;
    }
    const norm = activeOrderId.replace(/^#/, '').toLowerCase();
    const localMatch = authorizedFallbackOrders.find(
      (o) =>
        o.id.toLowerCase() === activeOrderId.toLowerCase() ||
        o.id.replace(/^#/, '').toLowerCase() === norm
    );
    if (localMatch && (!order || order.id !== localMatch.id)) {
      setOrder(localMatch);
      prevStatusRef.current = {
        orderId: localMatch.id,
        status: localMatch.status,
      };
    }
    void fetchOrderDetail(activeOrderId, false);
  }, [activeOrderId, authorizedFallbackOrders, canAccessPage, fetchOrderDetail]);

  // Polling realtime mỗi 3 giây khi đơn chưa kết thúc
  useEffect(() => {
    if (!canAccessPage || !activeOrderId) return;
    if (order && isTerminalOrderStatus(order.status)) return;

    const timer = window.setInterval(() => {
      void fetchOrderDetail(activeOrderId, true);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [activeOrderId, canAccessPage, fetchOrderDetail, order]);

  useEffect(() => {
    if (order?.status !== 'pending') return;
    const timer = window.setInterval(() => setClockNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [order?.status]);

  const pendingDeadlineSeconds = useMemo(() => {
    if (!order || order.status !== 'pending') return null;
    const pendingEntry = order.timeline?.find((entry) => entry.status === 'pending');
    const createdAt = order.createdAt || pendingEntry?.time;
    const createdAtMs = createdAt ? Date.parse(createdAt) : Number.NaN;
    if (!Number.isFinite(createdAtMs)) return null;
    const timeoutMinutes = order.pendingTimeoutMinutes ?? 10;
    const deadlineMs = createdAtMs + timeoutMinutes * 60 * 1000;
    return Math.max(0, Math.ceil((deadlineMs - clockNow) / 1000));
  }, [clockNow, order]);

  useEffect(() => {
    if (
      !activeOrderId ||
      order?.status !== 'pending' ||
      pendingDeadlineSeconds !== 0 ||
      countdownRefetched === activeOrderId
    ) {
      return;
    }
    setCountdownRefetched(activeOrderId);
    void fetchOrderDetail(activeOrderId, true);
  }, [activeOrderId, countdownRefetched, fetchOrderDetail, order?.status, pendingDeadlineSeconds]);

  const handleCancelOrder = useCallback(
    async (reason: string) => {
      if (!order || cancelling) return;
      setCancelling(true);
      setCancelError(null);
      try {
        const res = await fetch(`/api/orders/${encodeURIComponent(order.id)}/cancel`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            reason,
            token: effectiveToken || undefined,
            userId: isAuthenticated && user?.id ? user.id : undefined,
            phone: isAuthenticated && user?.phone ? user.phone : undefined,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setCancelError(
            data?.error || 'Không thể hủy đơn hàng lúc này. Vui lòng thử lại hoặc gọi quán.'
          );
          if (res.status === 409) {
            void fetchOrderDetail(order.id, true);
          }
          return;
        }
        if (data.order) {
          const updated = data.order as Order;
          prevStatusRef.current = { orderId: updated.id, status: updated.status };
          setOrder(updated);
          setRecentOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
          onSyncOrder?.(updated);
          triggerStatusChangeToast(updated, `Đã hủy đơn ${updated.id} thành công`);
        }
      } catch {
        setCancelError('Không thể kết nối máy chủ để hủy đơn. Vui lòng thử lại.');
      } finally {
        setCancelling(false);
      }
    },
    [cancelling, effectiveToken, fetchOrderDetail, isAuthenticated, onSyncOrder, order, triggerStatusChangeToast, user?.id, user?.phone]
  );

  const statusMeta = useMemo(
    () =>
      order
        ? ORDER_STATUS_META[order.status] || ORDER_STATUS_META.pending
        : ORDER_STATUS_META.pending,
    [order]
  );
  const delayedOrderMessage =
    order?.isDelayed && order.status === 'preparing'
      ? 'Quán đang chuẩn bị món hơi lâu. Admin đã được thông báo.'
      : order?.isDelayed && order.status === 'delivering'
      ? 'Shipper đang giao hơi lâu. Admin đã được thông báo.'
      : order?.isDelayed && order.status === 'arrived'
      ? 'Shipper đang chờ bạn nhận hàng.'
      : undefined;
  const timeoutCancellationMessage =
    order?.cancelReason ||
    order?.timeline?.find((entry) =>
      entry.message.toLowerCase().includes('tự động hủy')
    )?.message;
  const wasCancelledByTimeout =
    order?.status === 'cancelled' &&
    Boolean(timeoutCancellationMessage?.toLowerCase().includes('tự động hủy'));

  const switchableOrders = useMemo(() => {
    if (isGuestMode || !isAuthenticated) return [];
    const map = new Map<string, Order>();
    for (const o of [...recentOrders, ...authorizedFallbackOrders]) {
      if (!map.has(o.id)) map.set(o.id, o);
    }
    return Array.from(map.values()).slice(0, 6);
  }, [authorizedFallbackOrders, isAuthenticated, isGuestMode, recentOrders]);

  const trackingShareUrl = useMemo(() => {
    if (!isGuestMode || !order || typeof window === 'undefined') return null;
    const base = `${window.location.origin}/track-order/${encodeURIComponent(order.id)}`;
    return effectiveToken ? `${base}?token=${encodeURIComponent(effectiveToken)}` : base;
  }, [effectiveToken, isGuestMode, order]);

  if (!canAccessPage) {
    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-16 sm:py-20">
        <div
          className="bg-white border border-[#E4DDD0] rounded-3xl p-8 sm:p-10 text-center space-y-5 shadow-sm"
          role="alert"
        >
          <div className="w-16 h-16 rounded-2xl bg-[#FAF7F2] border border-[#E4DDD0] text-[#2C4C35] flex items-center justify-center mx-auto">
            <span className="material-symbols-outlined text-[32px]">lock</span>
          </div>
          <div className="space-y-2">
            <h1 className="font-display text-xl sm:text-2xl font-bold text-espresso">
              Vui lòng đăng nhập để xem chi tiết đơn hàng
            </h1>
            <p className="text-sm text-on-surface-variant max-w-md mx-auto">
              Thông tin đơn hàng và tiến trình giao nhận được bảo vệ riêng tư cho từng tài khoản DAU Tea. Hệ thống sẽ tự động chuyển về trang Đăng nhập sau{' '}
              <span className="font-mono-num font-bold text-espresso">{redirectCountdown}s</span>.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onNavigate('auth')}
              className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#2C4C35] hover:bg-[#1b2f21] text-[#FAF6EE] text-sm font-bold cursor-pointer"
            >
              Đăng nhập
            </button>
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="min-h-[44px] px-5 py-2.5 rounded-xl border border-[#DFD7C8] bg-white hover:bg-[#FAF7F2] text-sm font-semibold text-espresso cursor-pointer"
            >
              Về trang chủ
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-8 relative">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-outline-variant/40 pb-5">
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() => onNavigate('menu')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px]">arrow_back</span>
            <span>Quay lại Thực đơn DAU Tea</span>
          </button>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-espresso">
              {isGuestMode ? 'Theo dõi đơn hàng của bạn' : 'Hoạt động & Theo dõi đơn hàng'}
            </h1>
            {isGuestMode && (
              <span className="px-2.5 py-1 rounded-lg bg-[#E8EFE5] text-[#2C4C35] text-xs font-bold">
                Khách vãng lai
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-on-surface-variant">
            Cập nhật từng bước từ lúc nhân viên nhận đơn, pha chế cho tới khi giao tận tay bạn.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {activeOrderId && (
            <button
              type="button"
              onClick={() => void fetchOrderDetail(activeOrderId, false)}
              className="min-h-[40px] px-4 py-2 rounded-xl border border-[#DFD7C8] bg-white hover:bg-[#FAF7F2] text-xs font-semibold text-espresso flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[17px]">refresh</span>
              <span>Làm mới ngay</span>
            </button>
          )}
          {isGuestMode ? (
            <>
              <button
                type="button"
                onClick={() => onNavigate('menu')}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#2C4C35] hover:bg-[#1b2f21] text-[#FAF6EE] text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                Tiếp tục mua sắm
              </button>
              <button
                type="button"
                onClick={() => onNavigate('home')}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-[#DFD7C8] bg-white hover:bg-[#FAF7F2] text-xs font-semibold text-espresso cursor-pointer whitespace-nowrap"
              >
                Quay lại Trang chủ
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('account-orders')}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#2C4C35] hover:bg-[#1b2f21] text-[#FAF6EE] text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              Lịch sử đơn hàng
            </button>
          )}
        </div>
      </div>

      {/* Bộ chọn nhanh các đơn gần đây (chỉ hiển thị cho Member) */}
      {switchableOrders.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          <span className="text-xs font-semibold text-on-surface-variant whitespace-nowrap mr-1">
            Đơn gần đây:
          </span>
          {switchableOrders.map((item) => {
            const isActive = order?.id === item.id;
            const meta = ORDER_STATUS_META[item.status] || ORDER_STATUS_META.pending;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectOrderId(item.id)}
                className={`px-3.5 py-2 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer flex items-center gap-2 ${
                  isActive
                    ? 'bg-[#2C4C35] border-[#2C4C35] text-[#FAF6EE]'
                    : 'bg-white border-[#E4DDD0] text-espresso hover:bg-[#FAF7F2]'
                }`}
              >
                <span className="font-mono-num">{item.id}</span>
                <span
                  className={`text-[11px] ${
                    isActive ? 'text-[#E6C69F]' : 'text-on-surface-variant'
                  }`}
                >
                  · {meta.label}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Loading Skeleton khi tải API */}
      {loading && !order ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 animate-pulse">
          <div className="lg:col-span-7 bg-white border border-[#E4DDD0] rounded-3xl p-6 sm:p-8 space-y-5">
            <div className="flex justify-between items-center pb-4 border-b border-[#EFE9DD]">
              <div className="space-y-2">
                <div className="h-3 w-24 bg-[#EFE9DD] rounded" />
                <div className="h-7 w-44 bg-[#E6DEC9] rounded" />
              </div>
              <div className="h-8 w-32 bg-[#EFE9DD] rounded-xl" />
            </div>
            <div className="h-14 bg-[#FAF7F2] rounded-2xl" />
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="flex items-center gap-4">
                <div className="w-9 h-9 rounded-full bg-[#EFE9DD] shrink-0" />
                <div className="flex-1 space-y-1.5">
                  <div className="h-4 w-48 bg-[#EFE9DD] rounded" />
                  <div className="h-3 w-64 bg-[#FAF7F2] rounded" />
                </div>
              </div>
            ))}
          </div>
          <div className="lg:col-span-5 bg-white border border-[#E4DDD0] rounded-3xl p-6 sm:p-8 space-y-4">
            <div className="h-6 w-40 bg-[#EFE9DD] rounded" />
            <div className="h-32 bg-[#FAF7F2] rounded-2xl" />
            <div className="h-20 bg-[#FAF7F2] rounded-2xl" />
            <div className="h-20 bg-[#FAF7F2] rounded-2xl" />
            <div className="h-16 bg-[#E8EFE5]/60 rounded-2xl" />
          </div>
        </div>
      ) : !order ? (
        <div className="bg-white border border-[#E4DDD0] rounded-3xl p-8 sm:p-12 text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-[#FAF7F2] border border-[#E4DDD0] text-[#2C4C35] flex items-center justify-center mx-auto">
            <span className="material-symbols-outlined text-[32px]">receipt_long</span>
          </div>
          <h2 className="font-display text-xl font-bold text-espresso">
            {errorMessage || 'Bạn chưa có đơn hàng nào để theo dõi'}
          </h2>
          <p className="text-sm text-on-surface-variant max-w-md mx-auto">
            {isGuestMode
              ? 'Vui lòng kiểm tra lại liên kết theo dõi đơn hàng hoặc quay về Thực đơn DAU Tea để đặt món mới.'
              : 'Hãy chọn món yêu thích từ thực đơn DAU Tea và đặt đơn để theo dõi tiến trình pha chế, giao hàng từng bước tại đây.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onNavigate('menu')}
              className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#2C4C35] hover:bg-[#1b2f21] text-[#FAF6EE] text-sm font-bold cursor-pointer"
            >
              Tiếp tục mua sắm
            </button>
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="min-h-[44px] px-5 py-2.5 rounded-xl border border-[#DFD7C8] bg-white hover:bg-[#FAF7F2] text-sm font-semibold text-espresso cursor-pointer"
            >
              Quay lại Trang chủ
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Cột trái: Timeline 7 bước realtime */}
          <section className="lg:col-span-7 bg-white border border-[#E4DDD0] rounded-3xl p-5 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#EFE9DD]">
              <div>
                <p className="text-xs text-on-surface-variant">Mã đơn hàng</p>
                <h2 className="font-mono-num text-xl sm:text-2xl font-bold text-espresso">
                  {order.id}
                </h2>
              </div>
              <span
                className={`px-3.5 py-1.5 rounded-xl border text-xs font-bold ${statusMeta.badgeClass}`}
              >
                {statusMeta.label}
              </span>
            </div>

            {order.status === 'pending' && pendingDeadlineSeconds !== null && (
              <div className="rounded-2xl border border-[#F5C57B] bg-[#FFF8EC] px-4 py-3 text-xs sm:text-sm text-[#8A5600] flex items-center gap-2">
                <span className="material-symbols-outlined text-[19px]">timer</span>
                <span className="font-semibold">
                  Quán sẽ tự động hủy nếu chưa xác nhận sau{' '}
                  <span className="font-mono-num">
                    {String(Math.floor(pendingDeadlineSeconds / 60)).padStart(2, '0')}:
                    {String(pendingDeadlineSeconds % 60).padStart(2, '0')}
                  </span>
                </span>
              </div>
            )}

            {delayedOrderMessage && (
              <div
                className={`rounded-2xl border px-4 py-3 text-sm font-semibold ${
                  order.status === 'preparing'
                    ? 'border-[#F5C57B] bg-[#FFF8EC] text-[#8A5600]'
                    : 'border-[#F5B5B0] bg-[#FDECEC] text-[#9E2A2B]'
                }`}
                role="alert"
              >
                {delayedOrderMessage}
              </div>
            )}

            {wasCancelledByTimeout && (
              <div
                className="rounded-2xl border border-[#F5B5B0] bg-[#FDECEC] px-4 py-3 text-sm text-[#9E2A2B]"
                role="alert"
              >
                <p className="font-bold">
                  Rất tiếc, đơn hàng đã bị tự động hủy do quán không thể xử lý kịp thời.
                </p>
                <p className="mt-1">Lý do: {timeoutCancellationMessage}</p>
              </div>
            )}

            <OrderTimeline order={order} />
          </section>

          {/* Cột phải: Thông tin người nhận + Chi tiết món + Thanh toán + Hủy đơn/Liên hệ */}
          <aside className="lg:col-span-5 bg-white border border-[#E4DDD0] rounded-3xl p-5 sm:p-8 space-y-5">
            <h3 className="font-display text-lg font-bold text-espresso border-b border-[#EFE9DD] pb-3">
              Chi tiết đơn hàng
            </h3>

            <OrderInfoCard
              order={order}
              isGuestView={isGuestMode}
              trackingShareUrl={trackingShareUrl}
            />

            <OrderItemsList
              order={order}
              canCancel={order.status === 'pending'}
              cancelling={cancelling}
              cancelError={cancelError}
              onCancelOrder={handleCancelOrder}
            />

            {isGuestMode && (
              <div className="pt-2 border-t border-[#EFE9DD] flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  onClick={() => onNavigate('menu')}
                  className="flex-1 min-h-[42px] px-4 py-2 rounded-xl bg-[#2C4C35] hover:bg-[#1b2f21] text-[#FAF6EE] text-xs font-bold cursor-pointer"
                >
                  Tiếp tục mua sắm
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('home')}
                  className="flex-1 min-h-[42px] px-4 py-2 rounded-xl border border-[#DFD7C8] bg-white hover:bg-[#FAF7F2] text-xs font-semibold text-espresso cursor-pointer"
                >
                  Quay lại Trang chủ
                </button>
              </div>
            )}
          </aside>
        </div>
      )}

      {/* Toast thông báo nổi góc màn hình khi trạng thái đơn thay đổi */}
      <AnimatePresence>
        {statusToast && (
          <motion.div
            key={statusToast.keyId}
            initial={{ opacity: 0, y: 24, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.96 }}
            transition={{ duration: 0.25 }}
            role="status"
            aria-live="polite"
            className={`fixed bottom-5 right-4 sm:right-6 z-50 max-w-sm w-[calc(100vw-2rem)] rounded-2xl shadow-zen-lg border p-4 flex items-start gap-3 ${
              statusToast.isCancelled
                ? 'bg-[#FFF5F5] border-[#F5B5B0] text-[#8C1D18]'
                : 'bg-[#1b2f21] border-[#2C4C35] text-[#FAF6EE]'
            }`}
          >
            <span className="text-xl leading-none shrink-0 mt-0.5" aria-hidden="true">
              {statusToast.emoji}
            </span>
            <div className="flex-1 min-w-0 space-y-0.5">
              <p className="text-xs sm:text-sm font-bold leading-snug">
                {statusToast.title}
              </p>
              <p
                className={`text-xs leading-relaxed ${
                  statusToast.isCancelled ? 'text-[#9E2A2B]' : 'text-[#DCE8DD]'
                }`}
              >
                {statusToast.subtitle}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setStatusToast(null)}
              aria-label="Đóng thông báo"
              className="opacity-70 hover:opacity-100 cursor-pointer shrink-0"
            >
              <span className="material-symbols-outlined text-[18px]">close</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
