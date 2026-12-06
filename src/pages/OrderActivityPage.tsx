import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Order, ScreenRoute, UserProfile } from '../types';
import { formatVnd } from '../data/dauData';
import { SafeImage } from '../components/SafeImage';
import { StatusTimeline } from '../components/StatusTimeline';
import { isTerminalOrderStatus, ORDER_STATUS_META } from '../utils/orderStatus';

interface OrderActivityPageProps {
  user: UserProfile | null;
  orderId: string | null;
  fallbackOrders: Order[];
  onSelectOrderId: (id: string) => void;
  onSyncOrder?: (updatedOrder: Order) => void;
  onNavigate: (route: ScreenRoute) => void;
}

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

export const OrderActivityPage: React.FC<OrderActivityPageProps> = ({
  user,
  orderId,
  fallbackOrders,
  onSelectOrderId,
  onSyncOrder,
  onNavigate,
}) => {
  const isAuthenticated = Boolean(user && user.isSignedIn);

  const authorizedFallbackOrders = useMemo(
    () => (isAuthenticated ? fallbackOrders.filter((o) => isOrderOwnedByUser(o, user)) : []),
    [fallbackOrders, isAuthenticated, user]
  );

  const [order, setOrder] = useState<Order | null>(() => {
    if (!isAuthenticated) return null;
    if (!orderId) return authorizedFallbackOrders[0] || null;
    const norm = orderId.replace(/^#/, '').toLowerCase();
    return (
      authorizedFallbackOrders.find(
        (o) =>
          o.id.toLowerCase() === orderId.toLowerCase() ||
          o.id.replace(/^#/, '').toLowerCase() === norm
      ) || null
    );
  });
  const [recentOrders, setRecentOrders] = useState<Order[]>(authorizedFallbackOrders);
  const [loading, setLoading] = useState(Boolean(isAuthenticated && orderId));
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [clockNow, setClockNow] = useState(() => Date.now());
  const [countdownRefetched, setCountdownRefetched] = useState<string | null>(null);
  const [redirectCountdown, setRedirectCountdown] = useState(3);

  const activeOrderId = isAuthenticated
    ? orderId || order?.id || recentOrders[0]?.id || null
    : null;

  // Chốt chặn bảo vệ: xóa sạch state nhạy cảm & tự động chuyển hướng nếu chưa đăng nhập
  useEffect(() => {
    if (isAuthenticated) {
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
  }, [isAuthenticated, onNavigate]);

  const fetchOrderDetail = useCallback(
    async (targetId: string, silent = false) => {
      if (!isAuthenticated) return;
      if (!silent) setLoading(true);
      try {
        const res = await fetch(
          `/api/orders/${encodeURIComponent(targetId)}`
        );
        if (!res.ok) {
          if (res.status === 404) {
            setErrorMessage(
              `Không tìm thấy đơn hàng ${targetId} trên hệ thống.`
            );
          }
          return;
        }
        const data = await res.json();
        if (data.order) {
          const freshOrder = data.order as Order;
          const isFallbackOwned = authorizedFallbackOrders.some((f) => f.id === freshOrder.id);
          if (!isOrderOwnedByUser(freshOrder, user) && !isFallbackOwned) {
            setOrder(null);
            setErrorMessage('Bạn không có quyền xem chi tiết đơn hàng này.');
            return;
          }
          setOrder(freshOrder);
          setErrorMessage(null);
          onSyncOrder?.(freshOrder);
        }
      } catch {
        // giữ nguyên dữ liệu local fallback nếu mạng chập chờn
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [authorizedFallbackOrders, isAuthenticated, onSyncOrder, user]
  );

  // Tải danh sách đơn gần đây thuộc về tài khoản đang đăng nhập
  useEffect(() => {
    if (!isAuthenticated) return;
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
              onSelectOrderId(ownedOrders[0].id);
            }
          }
        }
      })
      .catch(() => undefined);
  }, [isAuthenticated, onSelectOrderId, order, orderId, user]);

  // Fetch ngay khi activeOrderId thay đổi (chỉ khi đã đăng nhập)
  useEffect(() => {
    if (!isAuthenticated || !activeOrderId) {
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
    }
    void fetchOrderDetail(activeOrderId, false);
  }, [activeOrderId, authorizedFallbackOrders, fetchOrderDetail, isAuthenticated]);

  // Polling realtime mỗi 3 giây khi đơn chưa kết thúc
  useEffect(() => {
    if (!isAuthenticated || !activeOrderId) return;
    if (order && isTerminalOrderStatus(order.status)) return;

    const timer = window.setInterval(() => {
      void fetchOrderDetail(activeOrderId, true);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [activeOrderId, fetchOrderDetail, isAuthenticated, order]);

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
    if (!isAuthenticated) return [];
    const map = new Map<string, Order>();
    for (const o of [...recentOrders, ...authorizedFallbackOrders]) {
      if (!map.has(o.id)) map.set(o.id, o);
    }
    return Array.from(map.values()).slice(0, 6);
  }, [authorizedFallbackOrders, isAuthenticated, recentOrders]);

  if (!isAuthenticated) {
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
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-8">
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
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-espresso">
            Hoạt động &amp; Theo dõi đơn hàng
          </h1>
          <p className="text-xs sm:text-sm text-on-surface-variant">
            Cập nhật từng bước từ lúc nhân viên nhận đơn, pha chế cho tới khi giao tận tay bạn.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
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
          <button
            type="button"
            onClick={() => onNavigate('account-orders')}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-[#2C4C35] hover:bg-[#1b2f21] text-[#FAF6EE] text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            Lịch sử đơn hàng
          </button>
        </div>
      </div>

      {/* Bộ chọn nhanh các đơn gần đây */}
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

      {loading && !order ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 animate-pulse">
          <div className="lg:col-span-7 bg-white border border-[#E4DDD0] rounded-3xl p-6 sm:p-8 space-y-5">
            <div className="h-7 w-48 bg-[#EFE9DD] rounded" />
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="flex items-center gap-4">
                <div className="w-9 h-9 rounded-full bg-[#EFE9DD]" />
                <div className="h-5 flex-1 bg-[#FAF7F2] rounded" />
              </div>
            ))}
          </div>
          <div className="lg:col-span-5 bg-white border border-[#E4DDD0] rounded-3xl p-6 sm:p-8 space-y-4">
            <div className="h-6 w-40 bg-[#EFE9DD] rounded" />
            <div className="h-24 bg-[#FAF7F2] rounded-2xl" />
            <div className="h-24 bg-[#FAF7F2] rounded-2xl" />
          </div>
        </div>
      ) : !order ? (
        <div className="bg-white border border-[#E4DDD0] rounded-3xl p-12 text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-[#FAF7F2] border border-[#E4DDD0] text-[#2C4C35] flex items-center justify-center mx-auto">
            <span className="material-symbols-outlined text-[32px]">receipt_long</span>
          </div>
          <h2 className="font-display text-xl font-bold text-espresso">
            {errorMessage || 'Bạn chưa có đơn hàng nào để theo dõi'}
          </h2>
          <p className="text-sm text-on-surface-variant max-w-md mx-auto">
            Hãy chọn món yêu thích từ thực đơn DAU Tea và đặt đơn để theo dõi tiến trình pha chế, giao hàng từng bước tại đây.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('menu')}
            className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#2C4C35] hover:bg-[#1b2f21] text-[#FAF6EE] text-sm font-bold cursor-pointer"
          >
            Khám phá Thực đơn ngay
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Cột trái: Timeline 7 bước realtime */}
          <section className="lg:col-span-7 bg-white border border-[#E4DDD0] rounded-3xl p-6 sm:p-8 space-y-6">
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
              <div className="rounded-2xl border border-[#F5C57B] bg-[#FFF8EC] px-4 py-3 text-sm text-[#8A5600] flex items-center gap-2">
                <span className="material-symbols-outlined text-[19px]">timer</span>
                <span className="font-semibold">
                  Quán sẽ tự động hủy sau{' '}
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
              <div className="rounded-2xl border border-[#F5B5B0] bg-[#FDECEC] px-4 py-3 text-sm text-[#9E2A2B]" role="alert">
                <p className="font-bold">Rất tiếc, đơn hàng đã bị tự động hủy do quán không thể xử lý kịp thời.</p>
                <p className="mt-1">Lý do: {timeoutCancellationMessage}</p>
              </div>
            )}

            <StatusTimeline order={order} />
          </section>

          {/* Cột phải: Thông tin nhận hàng & Chi tiết món */}
          <aside className="lg:col-span-5 bg-white border border-[#E4DDD0] rounded-3xl p-6 sm:p-8 space-y-5">
            <h3 className="font-display text-lg font-bold text-espresso border-b border-[#EFE9DD] pb-3">
              Chi tiết đơn hàng
            </h3>

            <div className="p-4 rounded-2xl bg-[#FAF7F2] border border-[#EFE9DD] space-y-1.5 text-xs">
              <p className="font-bold text-espresso text-sm">
                {order.recipientName} ·{' '}
                <span className="font-mono-num text-primary">
                  {order.recipientPhone}
                </span>
              </p>
              <p className="text-on-surface-variant leading-relaxed">
                Giao tới: {order.deliveryAddress}
              </p>
              {order.deliverySpeedNote && (
                <p className="text-[#9A5B00] font-medium">
                  {order.deliverySpeedNote}
                </p>
              )}
              {order.staffName && (
                <p className="text-[#2C4C35] font-semibold">
                  Nhân viên phụ trách: {order.staffName}
                </p>
              )}
              <p className="font-mono-num text-on-surface-variant">
                Đặt lúc: {order.date} · {order.paymentMethod}
              </p>
            </div>

            <div className="space-y-3">
              {order.items.map((item, idx) => (
                <div
                  key={`${order.id}-item-${idx}`}
                  className="flex items-center gap-3 pb-3 border-b border-[#F4EEE3] last:border-b-0 last:pb-0"
                >
                  <div className="w-12 h-12 rounded-xl overflow-hidden bg-[#FAF7F2] shrink-0">
                    <SafeImage
                      src={item.image}
                      alt={item.name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-espresso truncate">
                      {item.name}
                    </p>
                    <p className="text-xs text-on-surface-variant">
                      {item.optionsSummary} ·{' '}
                      <span className="font-mono-num font-semibold">
                        ×{item.quantity}
                      </span>
                    </p>
                  </div>
                  <span className="font-mono-num text-sm font-bold text-espresso shrink-0">
                    {formatVnd(item.unitPrice * item.quantity)}
                  </span>
                </div>
              ))}
            </div>

            <div className="pt-3 border-t border-[#EFE9DD] space-y-2 text-xs">
              <div className="flex justify-between text-on-surface-variant">
                <span>Tạm tính</span>
                <span className="font-mono-num font-medium">
                  {formatVnd(order.subtotal)}
                </span>
              </div>
              <div className="flex justify-between text-on-surface-variant">
                <span>Phí giao hàng</span>
                <span className="font-mono-num font-medium">
                  {order.shippingFee === 0 ? 'Miễn phí' : formatVnd(order.shippingFee)}
                </span>
              </div>
              {order.discount > 0 && (
                <div className="flex justify-between text-terracotta font-medium">
                  <span>Giảm giá</span>
                  <span className="font-mono-num">
                    -{formatVnd(order.discount)}
                  </span>
                </div>
              )}
              <div className="pt-2 border-t border-[#EFE9DD] flex justify-between items-baseline text-sm">
                <span className="font-display font-bold text-base text-espresso">
                  Tổng thanh toán
                </span>
                <span className="font-mono-num font-bold text-lg text-[#2C4C35]">
                  {formatVnd(order.total)}
                </span>
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};
