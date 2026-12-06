import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppNotification, Order, OrderStatus, ScreenRoute, UserProfile } from '../types';
import { DAU_LOGO_URL } from '../data/dauData';
import { SafeImage } from '../components/SafeImage';
import { StaffOrderCard } from '../components/StaffOrderCard';
import { ReportViolationModal } from '../components/ReportViolationModal';
import { NotificationCenter } from '../components/NotificationCenter';

interface StaffNotificationsState {
  pending: number;
  ready: number;
  total: number;
  baristaCount: number;
  deliveryCount: number;
  cancelledCount?: number;
}

interface StaffDashboardProps {
  user: UserProfile;
  staffToken: string | null;
  onStaffAuthenticated: (
    staffUser: { id: string; name: string; phone: string; role: 'staff' | 'admin' },
    token: string
  ) => void;
  onClearStaffToken: () => void;
  onOrderUpdated?: (updatedOrder: Order) => void;
  onNavigate: (route: ScreenRoute) => void;
  onSignOut: () => void;
  onNotify: (msg: string) => void;
  appNotifications?: AppNotification[];
  unreadNotificationCount?: number;
  notificationsLoading?: boolean;
  onMarkNotificationRead?: (id: number | string) => void;
  onMarkAllNotificationsRead?: () => void;
  onClickNotification?: (notif: AppNotification) => void;
}

const CANCEL_QUICK_REASONS = [
  'Khách hàng yêu cầu hủy đơn',
  'Món tạm hết nguyên liệu tại quầy',
  'Không liên lạc được với người nhận',
  'Quán tạm quá tải, hẹn phục vụ đơn sau',
];

function playFallbackBellChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1174.66, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.18, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.56);
    setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 700);
  } catch {
    // ignore Web Audio restrictions
  }
}

function playDingSound() {
  try {
    const audio = new Audio('/sounds/ding.mp3');
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        playFallbackBellChime();
      });
    }
  } catch {
    playFallbackBellChime();
  }
}

export const StaffDashboard: React.FC<StaffDashboardProps> = ({
  user,
  staffToken,
  onStaffAuthenticated,
  onClearStaffToken,
  onOrderUpdated,
  onNavigate,
  onSignOut,
  onNotify,
  appNotifications = [],
  unreadNotificationCount = 0,
  notificationsLoading = false,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onClickNotification,
}) => {
  const [activeTab, setActiveTab] = useState<'barista' | 'delivery' | 'cancelled'>('barista');
  const [orders, setOrders] = useState<Array<Order & { violationReported?: boolean }>>([]);
  const [notifications, setNotifications] = useState<StaffNotificationsState>({
    pending: 0,
    ready: 0,
    total: 0,
    baristaCount: 0,
    deliveryCount: 0,
    cancelledCount: 0,
  });
  const [loading, setLoading] = useState(false);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [notifPopoverOpen, setNotifPopoverOpen] = useState(false);
  const [orderClock, setOrderClock] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setOrderClock(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  // Modal hủy đơn an toàn cho iframe (thay window.prompt)
  const [cancelTargetOrder, setCancelTargetOrder] = useState<Order | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [violationTargetOrder, setViolationTargetOrder] = useState<
    (Order & { violationReported?: boolean }) | null
  >(null);

  // State đăng nhập / thiết lập mật khẩu Staff khi chưa có staffToken trong bộ nhớ
  const [staffPhone, setStaffPhone] = useState('0909999999');
  const [staffPassword, setStaffPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [needsFirstSetup, setNeedsFirstSetup] = useState(false);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const hasLoadedInitialRef = useRef(false);
  const prevPendingCountRef = useRef(0);

  useEffect(() => {
    if (staffToken) return;
    fetch('/api/auth/staff-status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && data.configured === false) {
          setNeedsFirstSetup(true);
        }
      })
      .catch(() => undefined);
  }, [staffToken]);

  const fetchStaffData = useCallback(
    async (tabToFetch: 'barista' | 'delivery' | 'cancelled', silent = false) => {
      if (!staffToken) return;
      if (!silent) setLoading(true);
      try {
        const headers = { Authorization: `Bearer ${staffToken}` };
        const [ordersRes, notifRes] = await Promise.all([
          fetch(`/api/staff/orders?tab=${tabToFetch}`, { headers }),
          fetch('/api/staff/notifications', { headers }),
        ]);

        if (ordersRes.status === 401 || notifRes.status === 401) {
          onClearStaffToken();
          onNotify('Phiên nhân viên đã hết hạn. Vui lòng đăng nhập lại.');
          return;
        }

        if (ordersRes.ok) {
          const ordersData = await ordersRes.json();
          if (Array.isArray(ordersData.orders)) {
            setOrders(ordersData.orders);
          }
          if (ordersData.counts) {
            setNotifications((prev) => ({
              ...prev,
              baristaCount: Number(ordersData.counts.barista ?? prev.baristaCount),
              deliveryCount: Number(ordersData.counts.delivery ?? prev.deliveryCount),
              cancelledCount: Number(ordersData.counts.cancelled ?? prev.cancelledCount ?? 0),
            }));
          }
        }

        if (notifRes.ok) {
          const notifData = (await notifRes.json()) as StaffNotificationsState;
          setNotifications((prev) => ({
            ...prev,
            pending: Number(notifData.pending || 0),
            ready: Number(notifData.ready || 0),
            total: Number(notifData.total || 0),
            baristaCount: Number(notifData.baristaCount || 0),
            deliveryCount: Number(notifData.deliveryCount || 0),
          }));

          if (
            hasLoadedInitialRef.current &&
            Number(notifData.pending || 0) > prevPendingCountRef.current
          ) {
            playDingSound();
            onNotify(
              `🔔 Có ${notifData.pending} đơn hàng mới đang chờ xác nhận!`
            );
          }
          prevPendingCountRef.current = Number(notifData.pending || 0);
          hasLoadedInitialRef.current = true;
        }
      } catch {
        // giữ nguyên danh sách hiện tại nếu tạm mất kết nối
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [onClearStaffToken, onNotify, staffToken]
  );

  // Tải ngay khi có token hoặc đổi tab
  useEffect(() => {
    if (!staffToken) {
      hasLoadedInitialRef.current = false;
      prevPendingCountRef.current = 0;
      return;
    }
    void fetchStaffData(activeTab, false);
  }, [activeTab, fetchStaffData, staffToken]);

  // Polling mỗi 5 giây
  useEffect(() => {
    if (!staffToken) return;
    const timer = window.setInterval(() => {
      void fetchStaffData(activeTab, true);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [activeTab, fetchStaffData, staffToken]);

  const handleAdvanceStatus = async (
    orderId: string,
    nextStatus: OrderStatus,
    note?: string
  ) => {
    if (!staffToken) return;
    setUpdatingOrderId(orderId);
    try {
      const res = await fetch(
        `/api/staff/orders/${encodeURIComponent(orderId)}/status`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${staffToken}`,
          },
          body: JSON.stringify({
            status: nextStatus,
            staffId: user.id || 'staff-001',
            staffName: user.name || 'Nguyễn Văn Nhân Viên',
            note,
          }),
        }
      );

      if (res.status === 401) {
        onClearStaffToken();
        onNotify('Phiên đăng nhập nhân viên đã hết hạn.');
        return;
      }

      const data = await res.json();
      if (!res.ok || !data.order) {
        onNotify(data.error || 'Không thể cập nhật trạng thái đơn hàng.');
        return;
      }

      onOrderUpdated?.(data.order as Order);
      await fetchStaffData(activeTab, true);

      if (nextStatus === 'ready') {
        onNotify(
          `Đơn ${orderId} đã sẵn sàng — đã chuyển sang tab 🛵 Giao hàng.`
        );
      } else if (nextStatus === 'cancelled') {
        onNotify(`Đã hủy đơn ${orderId}.`);
      } else {
        onNotify(
          `Đã cập nhật đơn ${orderId}: ${data.order.statusLabel || nextStatus}.`
        );
      }
    } catch {
      onNotify('Lỗi kết nối máy chủ khi cập nhật đơn hàng.');
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const handleConfirmCancelOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTargetOrder) return;
    const targetId = cancelTargetOrder.id;
    const finalReason = cancelReason.trim() || 'Đơn hàng được nhân viên hủy theo yêu cầu';
    setCancelTargetOrder(null);
    setCancelReason('');
    await handleAdvanceStatus(targetId, 'cancelled', finalReason);
  };

  const handleStaffGateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const cleanPhone = staffPhone.replace(/[\s.-]/g, '').trim();
    if (cleanPhone.length < 10 || staffPassword.length < 6) {
      setAuthError('Vui lòng nhập số điện thoại nhân viên và mật khẩu tối thiểu 6 ký tự.');
      return;
    }

    setAuthSubmitting(true);
    try {
      const endpoint = needsFirstSetup
        ? '/api/auth/staff-setup'
        : '/api/auth/staff-login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: cleanPhone,
          password: staffPassword,
        }),
      });
      const data = await res.json();

      if (res.status === 428 && data.needsSetup) {
        setNeedsFirstSetup(true);
        setAuthError(
          'Môi trường chạy thử chưa có mật khẩu nhân viên. Hãy đặt mật khẩu (tối thiểu 6 ký tự) để kích hoạt tài khoản 0909999999.'
        );
        return;
      }

      if (!res.ok || !data.token || !data.user) {
        setAuthError(data.error || 'Thông tin đăng nhập nhân viên chưa chính xác.');
        return;
      }

      setNeedsFirstSetup(false);
      setStaffPassword('');
      onStaffAuthenticated(data.user, data.token);
      onNotify(`Xin chào ${data.user.name} — Đã sẵn sàng nhận đơn.`);
    } catch {
      setAuthError('Không thể kết nối máy chủ xác thực.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  // Màn hình đăng nhập bảo mật nếu chưa có staffToken trong phiên làm việc
  if (!staffToken) {
    return (
      <div className="min-h-screen bg-[#FAF6EE] flex flex-col items-center justify-center px-4 py-12">
        <div className="w-full max-w-md space-y-5">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-on-surface-variant hover:text-primary cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">arrow_back</span>
            <span>Quay lại cửa hàng DAU Tea</span>
          </button>

          <div className="bg-white border border-[#E4DDD0] rounded-3xl shadow-zen p-7 sm:p-8 space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-[#E8EFE5] flex items-center justify-center shrink-0">
                <SafeImage
                  src={DAU_LOGO_URL}
                  alt="DAU Tea"
                  className="w-7 h-7 object-contain rounded-full"
                  fallbackLabel="DAU"
                />
              </div>
              <div>
                <h1 className="font-display text-xl font-bold text-espresso">
                  DAU Tea - Staff Dashboard
                </h1>
                <p className="text-xs text-on-surface-variant">
                  {needsFirstSetup
                    ? 'Thiết lập mật khẩu lần đầu cho quầy nhân viên (0909999999)'
                    : 'Xác thực nhân viên pha chế & giao hàng'}
                </p>
              </div>
            </div>

            <form onSubmit={handleStaffGateSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-espresso">
                  Số điện thoại nhân viên
                </label>
                <input
                  type="tel"
                  value={staffPhone}
                  onChange={(e) => setStaffPhone(e.target.value)}
                  placeholder="0909999999"
                  className="w-full px-4 py-3 rounded-xl bg-[#FAF7F2] border border-[#DFD7C8] text-sm font-mono-num text-espresso focus:outline-none focus:border-[#2C4C35]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-espresso">
                  {needsFirstSetup
                    ? 'Tạo mật khẩu quầy nhân viên (tối thiểu 6 ký tự)'
                    : 'Mật khẩu nhân viên'}
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={staffPassword}
                    onChange={(e) => setStaffPassword(e.target.value)}
                    placeholder="••••••"
                    className="w-full pl-4 pr-11 py-3 rounded-xl bg-[#FAF7F2] border border-[#DFD7C8] text-sm text-espresso focus:outline-none focus:border-[#2C4C35]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-outline hover:text-espresso cursor-pointer"
                    aria-label="Hiện/ẩn mật khẩu"
                  >
                    <span className="material-symbols-outlined text-[19px]">
                      {showPassword ? 'visibility_off' : 'visibility'}
                    </span>
                  </button>
                </div>
              </div>

              {authError && (
                <p className="text-xs font-medium text-error bg-[#FDECEC] border border-[#F5B5B0] px-3.5 py-2.5 rounded-xl">
                  {authError}
                </p>
              )}

              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full min-h-[44px] py-3 rounded-xl bg-[#2C4C35] hover:bg-[#1b2f21] text-[#FAF6EE] font-bold text-sm transition-colors cursor-pointer disabled:opacity-60"
              >
                {authSubmitting
                  ? 'Đang xác thực...'
                  : needsFirstSetup
                  ? 'Kích hoạt & Vào Staff Dashboard'
                  : 'Đăng nhập Staff Dashboard'}
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF6EE] text-on-surface flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-[#E4DDD0]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-18 py-3 flex items-center justify-between gap-4">
          {/* Brand + Staff Identity */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#2C4C35] flex items-center justify-center shrink-0">
              <SafeImage
                src={DAU_LOGO_URL}
                alt="DAU Tea"
                className="w-6 h-6 object-contain rounded-full"
                fallbackLabel="DAU"
              />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-base sm:text-lg font-bold text-espresso truncate">
                DAU Tea - Staff Dashboard
              </h1>
              <p className="text-xs text-on-surface-variant truncate">
                Nhân viên trực ca: <strong className="text-espresso">{user.name}</strong>
              </p>
            </div>
          </div>

          {/* Right controls: Bell badge + Store link + Logout */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifPopoverOpen((o) => !o)}
                className="relative min-h-[42px] px-3 py-2 rounded-xl border border-[#DFD7C8] bg-[#FAF7F2] hover:bg-[#F4EEE3] flex items-center gap-2 text-xs font-semibold text-espresso cursor-pointer whitespace-nowrap"
                aria-label="Thông báo đơn mới"
              >
                <span className="material-symbols-outlined text-[20px] text-[#2C4C35]">
                  notifications
                </span>
                <span className="hidden sm:inline">Đơn cần xử lý</span>
                {notifications.total > 0 && (
                  <span className="font-mono-num min-w-5 h-5 px-1.5 rounded-full bg-[#B42318] text-white text-[11px] font-bold flex items-center justify-center">
                    {notifications.total}
                  </span>
                )}
              </button>

              {notifPopoverOpen && (
                <div className="absolute right-0 mt-2 w-72 bg-white border border-[#E4DDD0] rounded-2xl shadow-zen-lg p-4 space-y-3 z-40">
                  <div className="flex items-center justify-between border-b border-[#EFE9DD] pb-2">
                    <p className="text-xs font-bold text-espresso">
                      Tình trạng đơn chờ tại quán
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        playDingSound();
                        onNotify('Đã kiểm tra âm thanh chuông báo đơn mới.');
                      }}
                      className="text-[11px] font-semibold text-[#2C4C35] hover:underline cursor-pointer"
                    >
                      Thử chuông
                    </button>
                  </div>
                  <div className="space-y-2 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('barista');
                        setNotifPopoverOpen(false);
                      }}
                      className="w-full flex items-center justify-between p-2.5 rounded-xl bg-[#FFF4E5] text-[#9A5B00] font-semibold cursor-pointer"
                    >
                      <span>☕ Chờ xác nhận (Pending)</span>
                      <span className="font-mono-num font-bold">
                        {notifications.pending}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('delivery');
                        setNotifPopoverOpen(false);
                      }}
                      className="w-full flex items-center justify-between p-2.5 rounded-xl bg-[#E6F4EA] text-[#1E6B38] font-semibold cursor-pointer"
                    >
                      <span>🛵 Món đã xong chờ giao</span>
                      <span className="font-mono-num font-bold">
                        {notifications.ready}
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {onMarkNotificationRead && onMarkAllNotificationsRead && (
              <NotificationCenter
                notifications={appNotifications}
                unreadCount={unreadNotificationCount}
                loading={notificationsLoading}
                userRole="staff"
                onMarkAsRead={onMarkNotificationRead}
                onMarkAllAsRead={onMarkAllNotificationsRead}
                onNotificationClick={onClickNotification}
              />
            )}

            <button
              type="button"
              onClick={() => void fetchStaffData(activeTab, false)}
              className="min-h-[42px] px-3 py-2 rounded-xl border border-[#DFD7C8] bg-white hover:bg-[#FAF7F2] text-xs font-semibold text-espresso flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              title="Làm mới danh sách đơn"
            >
              <span className="material-symbols-outlined text-[18px]">refresh</span>
              <span className="hidden md:inline">Làm mới</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="hidden sm:inline-flex min-h-[42px] px-3.5 py-2 rounded-xl border border-[#DFD7C8] bg-white hover:bg-[#FAF7F2] text-xs font-semibold text-on-surface-variant hover:text-espresso items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[18px]">storefront</span>
              <span>Trang khách</span>
            </button>

            <button
              type="button"
              onClick={onSignOut}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#FDECEC] hover:bg-[#fbd7d5] text-[#B42318] text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[18px]">logout</span>
              <span>Đăng xuất</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        {/* 2 Tabs điều hướng chính */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div
            role="tablist"
            aria-label="Khu vực xử lý đơn hàng"
            className="inline-flex p-1.5 rounded-2xl bg-[#EFE9DD] border border-[#E4DDD0] gap-1.5 self-start"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'barista'}
              onClick={() => setActiveTab('barista')}
              className={`min-h-[44px] px-5 py-2.5 rounded-xl text-sm font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-2 ${
                activeTab === 'barista'
                  ? 'bg-[#2C4C35] text-[#FAF6EE] shadow-xs'
                  : 'text-espresso hover:bg-white/70'
              }`}
            >
              <span>☕ Pha chế</span>
              <span
                className={`font-mono-num px-2 py-0.5 rounded-md text-xs ${
                  activeTab === 'barista'
                    ? 'bg-white/20 text-white'
                    : 'bg-white text-espresso'
                }`}
              >
                {notifications.baristaCount}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'delivery'}
              onClick={() => setActiveTab('delivery')}
              className={`min-h-[44px] px-5 py-2.5 rounded-xl text-sm font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-2 ${
                activeTab === 'delivery'
                  ? 'bg-[#2C4C35] text-[#FAF6EE] shadow-xs'
                  : 'text-espresso hover:bg-white/70'
              }`}
            >
              <span>🛵 Giao hàng</span>
              <span
                className={`font-mono-num px-2 py-0.5 rounded-md text-xs ${
                  activeTab === 'delivery'
                    ? 'bg-white/20 text-white'
                    : 'bg-white text-espresso'
                }`}
              >
                {notifications.deliveryCount}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'cancelled'}
              onClick={() => setActiveTab('cancelled')}
              className={`min-h-[44px] px-5 py-2.5 rounded-xl text-sm font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-2 ${
                activeTab === 'cancelled'
                  ? 'bg-[#B42318] text-white shadow-xs'
                  : 'text-espresso hover:bg-white/70'
              }`}
            >
              <span>⚠️ Đơn đã hủy</span>
              <span
                className={`font-mono-num px-2 py-0.5 rounded-md text-xs ${
                  activeTab === 'cancelled'
                    ? 'bg-white/20 text-white'
                    : 'bg-white text-espresso'
                }`}
              >
                {notifications.cancelledCount ?? 0}
              </span>
            </button>
          </div>

          <p className="text-xs text-on-surface-variant">
            {activeTab === 'barista'
              ? 'Hiển thị đơn Chờ xác nhận · Đã xác nhận · Đang pha chế (tự làm mới mỗi 5 giây)'
              : activeTab === 'delivery'
              ? 'Hiển thị đơn Món đã xong · Đang giao · Đã đến nơi (tự làm mới mỗi 5 giây)'
              : 'Đơn đã hủy — nhân viên có thể báo cáo vi phạm bom hàng / không nghe máy'}
          </p>
        </div>

        {/* Grid danh sách đơn */}
        {loading && orders.length === 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="bg-white border border-[#E4DDD0] rounded-2xl p-5 space-y-4 animate-pulse"
              >
                <div className="flex justify-between">
                  <div className="h-6 w-24 bg-[#EFE9DD] rounded" />
                  <div className="h-6 w-28 bg-[#EFE9DD] rounded" />
                </div>
                <div className="h-16 bg-[#FAF7F2] rounded-xl" />
                <div className="space-y-2">
                  <div className="h-4 w-full bg-[#EFE9DD] rounded" />
                  <div className="h-4 w-3/4 bg-[#EFE9DD] rounded" />
                </div>
                <div className="h-11 w-full bg-[#EFE9DD] rounded-xl" />
              </div>
            ))}
          </div>
        ) : orders.length === 0 ? (
          <div className="bg-white border border-[#E4DDD0] rounded-2xl p-12 text-center space-y-3">
            <div className="w-14 h-14 rounded-2xl bg-[#FAF7F2] border border-[#E4DDD0] text-[#2C4C35] flex items-center justify-center mx-auto">
              <span className="material-symbols-outlined text-[28px]">
                {activeTab === 'barista'
                  ? 'local_cafe'
                  : activeTab === 'delivery'
                  ? 'two_wheeler'
                  : 'cancel'}
              </span>
            </div>
            <h2 className="font-display text-xl font-bold text-espresso">
              {activeTab === 'barista'
                ? 'Hiện chưa có đơn hàng nào cần pha chế'
                : activeTab === 'delivery'
                ? 'Hiện chưa có đơn hàng nào sẵn sàng giao'
                : 'Chưa có đơn hàng nào bị hủy'}
            </h2>
            <p className="text-sm text-on-surface-variant max-w-md mx-auto">
              {activeTab === 'barista'
                ? 'Khi khách đặt đơn mới, hệ thống sẽ tự động cập nhật tại đây và phát chuông thông báo.'
                : activeTab === 'delivery'
                ? 'Các đơn sau khi bấm "🍵 Món đã xong" ở tab Pha chế sẽ xuất hiện ngay tại đây.'
                : 'Các đơn bị hủy do sự cố hoặc khách từ chối nhận sẽ hiển thị tại đây để báo cáo vi phạm.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[...orders]
              .sort((a, b) => Number(Boolean(b.isDelayed)) - Number(Boolean(a.isDelayed)))
              .map((order) => (
              <StaffOrderCard
                key={order.id}
                order={order}
                now={orderClock}
                isUpdating={updatingOrderId === order.id}
                onAdvanceStatus={(id, nextStatus) =>
                  void handleAdvanceStatus(id, nextStatus)
                }
                onRequestCancel={(target) => {
                  setCancelTargetOrder(target);
                  setCancelReason('');
                }}
                onReportViolation={(target) => setViolationTargetOrder(target)}
              />
              ))}
          </div>
        )}
      </main>

      {/* Modal nhập lý do hủy đơn (thay window.prompt để hoạt động ổn định trong iframe) */}
      {cancelTargetOrder && (
        <div className="fixed inset-0 z-50 bg-on-surface/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-[#E4DDD0] rounded-2xl shadow-zen-lg overflow-hidden animate-slide-in-up">
            <div className="px-6 py-4 border-b border-[#EFE9DD] flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-bold text-espresso">
                  Hủy đơn #{cancelTargetOrder.id.replace(/^#/, '').slice(-6)}
                </h3>
                <p className="text-xs text-on-surface-variant">
                  Khách hàng: {cancelTargetOrder.recipientName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCancelTargetOrder(null)}
                className="w-8 h-8 rounded-lg hover:bg-[#FAF7F2] flex items-center justify-center cursor-pointer"
                aria-label="Đóng"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            <form onSubmit={handleConfirmCancelOrder} className="p-6 space-y-4">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-espresso">
                  Chọn nhanh lý do hủy đơn:
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {CANCEL_QUICK_REASONS.map((reasonOption) => (
                    <button
                      key={reasonOption}
                      type="button"
                      onClick={() => setCancelReason(reasonOption)}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                        cancelReason === reasonOption
                          ? 'bg-[#FDECEC] border-[#F5B5B0] text-[#B42318] font-semibold'
                          : 'bg-[#FAF7F2] border-[#E4DDD0] text-on-surface-variant hover:text-espresso'
                      }`}
                    >
                      {reasonOption}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="staff-cancel-reason"
                  className="block text-xs font-semibold text-espresso"
                >
                  Lý do hiển thị cho khách hàng
                </label>
                <textarea
                  id="staff-cancel-reason"
                  rows={3}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Nhập lý do hủy đơn để khách nắm thông tin..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF7F2] border border-[#DFD7C8] text-sm text-espresso focus:outline-none focus:border-[#B42318]"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setCancelTargetOrder(null)}
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-[#DFD7C8] text-xs font-semibold text-espresso hover:bg-[#FAF7F2] cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] px-5 py-2 rounded-xl bg-[#B42318] hover:bg-[#911b12] text-white text-xs font-bold cursor-pointer"
                >
                  Xác nhận hủy đơn
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ReportViolationModal
        open={Boolean(violationTargetOrder)}
        order={violationTargetOrder}
        authToken={staffToken}
        onClose={() => setViolationTargetOrder(null)}
        onSuccess={({ orderId, message }) => {
          setOrders((prev) =>
            prev.map((o) =>
              o.id === orderId ? { ...o, violationReported: true } : o
            )
          );
          onNotify(message);
          void fetchStaffData(activeTab, true);
        }}
      />
    </div>
  );
};
