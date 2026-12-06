import React, { useState, useEffect } from 'react';
import { Address, Order, Product, ScreenRoute, UserProfile } from '../types';
import {
  AN_YEN_ALT_AVATAR_URL,
  AN_YEN_AVATAR_URL,
  formatVnd,
  PRODUCTS,
} from '../data/dauData';
import { SafeImage } from '../components/SafeImage';
import { ProductCard } from '../components/ProductCard';
import { AddressModal, OrderDetailModal, PasswordModal } from '../components/Modals';
import { isTerminalOrderStatus, ORDER_STATUS_META } from '../utils/orderStatus';

interface AccountPortalPageProps {
  activeTab: 'profile' | 'orders' | 'addresses';
  user: UserProfile;
  orders: Order[];
  addresses: Address[];
  disableOrdering?: boolean;
  onNavigate: (route: ScreenRoute) => void;
  onUpdateProfile: (updates: Partial<UserProfile>) => void;
  onReorder: (order: Order) => void;
  onDownloadReceipt: (order: Order) => void;
  onSaveAddress: (addr: Omit<Address, 'id'>, existingId?: string) => void;
  onDeleteAddress: (id: string) => void;
  onSetDefaultAddress: (id: string) => void;
  onSelectProduct: (productId: string) => void;
  onQuickAdd: (product: Product) => void;
  onOpenActivity?: (orderId: string) => void;
  onNotify: (msg: string) => void;
}

export const AccountPortalPage: React.FC<AccountPortalPageProps> = ({
  activeTab,
  user,
  orders,
  addresses,
  disableOrdering = false,
  onNavigate,
  onUpdateProfile,
  onReorder,
  onDownloadReceipt,
  onSaveAddress,
  onDeleteAddress,
  onSetDefaultAddress,
  onSelectProduct,
  onQuickAdd,
  onOpenActivity,
  onNotify,
}) => {
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone);
  const [email, setEmail] = useState(user.email);
  const [birthday, setBirthday] = useState(user.birthday);
  const [gender, setGender] = useState<'Nữ' | 'Nam' | 'Khác'>(user.gender);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);

  const [orderFilter, setOrderFilter] = useState<'all' | 'active' | 'delivered' | 'cancelled'>('all');
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);

  const [addressModalOpen, setAddressModalOpen] = useState(false);
  const [editingAddress, setEditingAddress] = useState<Address | null>(null);

  useEffect(() => {
    if (!user || !user.isSignedIn) {
      onNavigate('auth');
      return;
    }
    setName(user.name);
    setPhone(user.phone);
    setEmail(user.email);
    setBirthday(user.birthday);
    setGender(user.gender);
  }, [onNavigate, user]);

  const pointsPct = Math.min(100, Math.round((user.points / user.nextTierPoints) * 100));
  const violationCount = user.violationCount ?? 0;
  const isSuspended = Boolean(disableOrdering || user.accountStatus === 'suspended');
  const isWarning = Boolean(!isSuspended && (user.accountStatus === 'warning' || violationCount >= 1));

  const filteredOrders = orders.filter((o) => {
    if (orderFilter === 'all') return true;
    if (orderFilter === 'active') return !isTerminalOrderStatus(o.status);
    if (orderFilter === 'delivered') {
      return o.status === 'delivered' || o.status === 'completed';
    }
    return o.status === 'cancelled';
  });

  const handleProfileSave = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateProfile({
      name: name.trim() || user.name,
      phone: phone.trim() || user.phone,
      email: email.trim() || user.email,
      birthday,
      gender,
    });
    onNotify('Đã lưu thay đổi thông tin cá nhân thành công!');
  };

  const sidebarNavItems: {
    id: 'profile' | 'orders' | 'addresses' | 'for-you';
    route: ScreenRoute;
    label: string;
    icon: string;
  }[] = [
    {
      id: 'for-you',
      route: 'for-you',
      label: 'Dành riêng cho bạn',
      icon: 'auto_awesome',
    },
    {
      id: 'profile',
      route: 'account-profile',
      label: 'Thông tin cá nhân',
      icon: 'person',
    },
    {
      id: 'orders',
      route: 'account-orders',
      label: 'Lịch sử mua hàng',
      icon: 'receipt_long',
    },
    {
      id: 'addresses',
      route: 'account-addresses',
      label: 'Sổ địa chỉ nhận hàng',
      icon: 'location_on',
    },
  ];

  const recoForUser = PRODUCTS.filter((p) =>
    ['tra-dao-cam-sa', 'matcha-latte-yen-mach', 'banh-quy-bo-vani', 'tra-sen-bach-diep'].includes(
      p.id
    )
  );

  if (!user || !user.isSignedIn) {
    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-16">
        <div
          className="bg-white border border-[#E4DDD0] rounded-3xl p-8 text-center space-y-4 shadow-sm"
          role="alert"
        >
          <div className="w-14 h-14 rounded-2xl bg-[#FAF7F2] border border-[#E4DDD0] text-[#2C4C35] flex items-center justify-center mx-auto">
            <span className="material-symbols-outlined text-[28px]">lock</span>
          </div>
          <h1 className="font-display text-xl font-bold text-espresso">
            Vui lòng đăng nhập để xem thông tin tài khoản
          </h1>
          <p className="text-sm text-on-surface-variant">
            Hồ sơ cá nhân, lịch sử đơn hàng và sổ địa chỉ chỉ hiển thị khi bạn đã đăng nhập.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onNavigate('auth')}
              className="min-h-[42px] px-6 py-2 rounded-xl bg-[#2C4C35] hover:bg-[#1b2f21] text-[#FAF6EE] text-sm font-bold cursor-pointer"
            >
              Đăng nhập
            </button>
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="min-h-[42px] px-5 py-2 rounded-xl border border-[#DFD7C8] bg-white hover:bg-[#FAF7F2] text-sm font-semibold text-espresso cursor-pointer"
            >
              Về trang chủ
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-10">
      {/* Mobile Sub-nav */}
      <div className="lg:hidden space-y-4">
        <div className="bg-surface-container-lowest rounded-3xl p-4 shadow-sm border border-outline-variant/40 flex items-center gap-3.5">
          <SafeImage
            src={user.avatar}
            alt={user.name}
            className="w-14 h-14 rounded-full object-cover border-2 border-amber/40 shrink-0"
          />
          <div className="flex-1 min-w-0">
            <h2 className="font-display font-bold text-base text-espresso truncate">{user.name}</h2>
            <p className="font-editorial italic text-sm text-terracotta">{user.tier}</p>
            <div className="mt-1.5 flex items-center gap-2">
              <div className="flex-1 h-1.5 rounded-full bg-surface-container-low overflow-hidden">
                <div className="h-full bg-amber rounded-full" style={{ width: `${pointsPct}%` }} />
              </div>
              <span className="font-mono-num text-[11px] font-bold text-primary">
                {user.points} điểm
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          {sidebarNavItems.map((nav) => {
            const isActive = nav.id === activeTab;
            return (
              <button
                key={nav.id}
                type="button"
                onClick={() => onNavigate(nav.route)}
                className={`px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-espresso text-[#faf4ea] shadow-sm'
                    : 'bg-surface-container-lowest text-on-surface-variant border border-outline-variant/45'
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">{nav.icon}</span>
                <span>{nav.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Desktop 25/75 Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <aside className="hidden lg:block lg:col-span-3 space-y-5 sticky top-24">
          <div className="bg-surface-container-lowest rounded-[2rem] p-6 shadow-zen border border-outline-variant/40 space-y-5">
            <div className="flex flex-col items-center text-center space-y-2.5">
              <SafeImage
                src={user.avatar}
                alt={user.name}
                className="w-20 h-20 rounded-full object-cover border-2 border-amber/40 shadow-sm"
              />
              <div>
                <h2 className="font-display font-bold text-lg text-espresso">{user.name}</h2>
                <span className="font-editorial italic inline-flex items-center gap-1 text-base text-terracotta mt-0.5">
                  <span className="material-symbols-outlined text-[15px]">loyalty</span>
                  {user.tier}
                </span>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-espresso text-[#f7f1e5] space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[#e6c69f]">DAU Points</span>
                <span className="font-mono-num font-bold">
                  {user.points} / {user.nextTierPoints} đ
                </span>
              </div>
              <div className="h-2 rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full rounded-full bg-amber transition-all duration-500"
                  style={{ width: `${pointsPct}%` }}
                />
              </div>
              <p className="text-[11px] text-[#cfc4b6]">
                Còn {Math.max(0, user.nextTierPoints - user.points)} điểm để lên hạng Tri Kỷ
              </p>
            </div>

            <nav className="space-y-1.5 pt-1">
              {sidebarNavItems.map((nav) => {
                const isActive = nav.id === activeTab;
                return (
                  <button
                    key={nav.id}
                    type="button"
                    onClick={() => onNavigate(nav.route)}
                    className={`w-full px-4 py-3 rounded-2xl text-sm font-semibold flex items-center gap-3 transition-all cursor-pointer ${
                      isActive
                        ? 'bg-surface-container text-primary'
                        : 'text-on-surface-variant hover:bg-surface-container-low hover:text-espresso'
                    }`}
                  >
                    <span
                      className={`material-symbols-outlined text-[20px] ${
                        isActive ? 'fill-icon' : ''
                      }`}
                    >
                      {nav.icon}
                    </span>
                    <span>{nav.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>
        </aside>

        {/* Right Main Content */}
        <div className="lg:col-span-9 space-y-10">
          {isSuspended && (
            <div
              role="alert"
              className="rounded-2xl border border-[#F5B5B0] bg-[#FDECEC] p-4 sm:p-5 flex items-start gap-3.5 text-[#912018]"
            >
              <span className="material-symbols-outlined text-[22px] text-[#C93B32] shrink-0 mt-0.5">
                gpp_bad
              </span>
              <div className="space-y-1 text-xs sm:text-sm leading-relaxed">
                <p className="font-bold">Tài khoản của bạn đang bị khóa chức năng đặt hàng</p>
                <p>
                  Tài khoản đã bị khóa do vi phạm chính sách nhận hàng nhiều lần (
                  <span className="font-mono-num font-bold">{Math.max(3, violationCount)}</span> lần).
                  Vui lòng liên hệ hotline <strong className="font-mono-num">1900 6868</strong> để được hỗ trợ mở khóa.
                </p>
              </div>
            </div>
          )}

          {isWarning && (
            <div
              role="status"
              className="rounded-2xl border border-[#F5C57B] bg-[#FFF8EB] p-4 sm:p-5 flex items-start gap-3.5 text-[#7A4A0B]"
            >
              <span className="material-symbols-outlined text-[22px] text-[#B76E00] shrink-0 mt-0.5">
                warning
              </span>
              <div className="space-y-1 text-xs sm:text-sm leading-relaxed">
                <p className="font-bold">Cảnh báo tín nhiệm nhận hàng</p>
                <p>
                  Cảnh báo: Bạn đã có{' '}
                  <span className="font-mono-num font-bold">{violationCount || 1}</span> lần vi phạm chính sách nhận hàng. Tài khoản sẽ bị khóa nếu vi phạm lần thứ 3.
                </p>
              </div>
            </div>
          )}

          {activeTab === 'profile' && (
            <div className="space-y-6">
              <div className="bg-surface-container-lowest rounded-[2.25rem] p-6 sm:p-8 shadow-zen border border-outline-variant/40 space-y-6">
                <div className="border-b border-outline-variant/35 pb-4">
                  <span className="font-editorial italic text-base text-terracotta block">
                    Hồ sơ thành viên DAU Club
                  </span>
                  <h1 className="font-display text-2xl sm:text-3xl font-bold text-espresso">
                    Thông tin cá nhân
                  </h1>
                  <p className="font-prose text-sm text-on-surface-variant mt-1">
                    Quản lý hồ sơ thành viên để nhận tách trà miễn phí vào tháng sinh nhật.
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-5 p-4 rounded-2xl bg-surface-container-low">
                  <SafeImage
                    src={user.avatar}
                    alt={user.name}
                    className="w-20 h-20 rounded-full object-cover border-2 border-amber/40"
                  />
                  <div className="space-y-2 text-center sm:text-left">
                    <p className="text-sm font-bold text-espresso">Ảnh đại diện DAU Club</p>
                    <div className="flex flex-wrap justify-center sm:justify-start gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateProfile({
                            avatar:
                              user.avatar === AN_YEN_AVATAR_URL
                                ? AN_YEN_ALT_AVATAR_URL
                                : AN_YEN_AVATAR_URL,
                          });
                          onNotify('Đã cập nhật ảnh đại diện mới!');
                        }}
                        className="px-4 py-1.5 rounded-full bg-espresso text-[#faf4ea] text-xs font-semibold hover:bg-primary transition-colors cursor-pointer"
                      >
                        Đổi ảnh chân dung khác
                      </button>
                    </div>
                  </div>
                </div>

                <form onSubmit={handleProfileSave} className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    <div>
                      <label className="block text-xs font-bold text-secondary mb-1.5">
                        Họ và tên
                      </label>
                      <input
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="w-full px-4 py-3 rounded-2xl bg-surface-container-low/50 border border-outline-variant/60 text-sm focus:outline-none focus:border-primary"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-xs font-bold text-secondary">
                          Số điện thoại
                        </label>
                        <span className="text-[11px] font-semibold text-primary flex items-center gap-0.5">
                          <span className="material-symbols-outlined text-[13px]">verified</span>
                          Đã xác thực
                        </span>
                      </div>
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        className="w-full px-4 py-3 rounded-2xl bg-surface-container-low/50 border border-outline-variant/60 text-sm focus:outline-none focus:border-primary"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-xs font-bold text-secondary">Email</label>
                        <span className="text-[11px] font-semibold text-primary flex items-center gap-0.5">
                          <span className="material-symbols-outlined text-[13px]">verified</span>
                          Đã xác thực
                        </span>
                      </div>
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full px-4 py-3 rounded-2xl bg-surface-container-low/50 border border-outline-variant/60 text-sm focus:outline-none focus:border-primary"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-secondary mb-1.5">
                        Ngày sinh (Nhận quà sinh nhật)
                      </label>
                      <input
                        type="date"
                        value={birthday}
                        onChange={(e) => setBirthday(e.target.value)}
                        className="w-full px-4 py-3 rounded-2xl bg-surface-container-low/50 border border-outline-variant/60 text-sm focus:outline-none focus:border-primary"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-secondary mb-2">
                      Giới tính
                    </label>
                    <div className="flex flex-wrap gap-3">
                      {(['Nữ', 'Nam', 'Khác'] as const).map((g) => (
                        <button
                          key={g}
                          type="button"
                          onClick={() => setGender(g)}
                          className={`px-5 py-2 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                            gender === g
                              ? 'bg-espresso border-espresso text-[#faf4ea]'
                              : 'border-outline-variant/60 text-on-surface-variant hover:bg-surface-container-low'
                          }`}
                        >
                          {g}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="pt-2">
                    <button
                      type="submit"
                      className="px-8 py-3 rounded-full bg-amber text-espresso font-bold text-sm hover:bg-amber-soft transition-colors shadow-sm cursor-pointer"
                    >
                      Lưu thay đổi
                    </button>
                  </div>
                </form>
              </div>

              <div className="bg-surface-container-lowest rounded-[2rem] p-6 sm:p-7 shadow-zen border border-outline-variant/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  <div className="w-11 h-11 rounded-2xl bg-surface-container text-primary flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-[22px]">spa</span>
                  </div>
                  <div>
                    <h3 className="font-display font-bold text-lg text-espresso">
                      Hồ sơ Gu của tôi
                    </h3>
                    <p className="font-prose text-xs text-on-surface-variant mt-0.5">
                      {user.tastePreferences
                        ? `Độ đậm ${user.tastePreferences.caffeineStrength}/5 · Độ ngọt ${user.tastePreferences.sweetness}/5 · Độ chua ${user.tastePreferences.sourness}/5 · ${
                            user.tastePreferences.milkType === 'plant'
                              ? 'Sữa hạt'
                              : user.tastePreferences.milkType === 'dairy'
                              ? 'Sữa tươi'
                              : 'Không sữa'
                          }`
                        : 'Chưa thiết lập thanh trượt vị giác — tùy chỉnh để gợi ý chuẩn gu hơn.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('for-you')}
                  className="px-5 py-2.5 rounded-full bg-pastel-sage hover:bg-pastel-sage-hover text-[#132216] text-xs font-bold transition-colors whitespace-nowrap cursor-pointer self-start sm:self-center"
                >
                  Tùy chỉnh Gu của tôi
                </button>
              </div>

              <div className="bg-surface-container-lowest rounded-[2rem] p-6 sm:p-7 shadow-zen border border-outline-variant/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  <div className="w-11 h-11 rounded-2xl bg-surface-container text-primary flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-[22px]">lock</span>
                  </div>
                  <div>
                    <h3 className="font-display font-bold text-lg text-espresso">
                      Bảo mật &amp; Mật khẩu
                    </h3>
                    <p className="font-prose text-xs text-on-surface-variant mt-0.5">
                      Cập nhật mật khẩu định kỳ để bảo vệ điểm thưởng DAU Club của bạn.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPasswordModalOpen(true)}
                  className="px-5 py-2.5 rounded-full border border-espresso/40 text-espresso text-xs font-bold hover:bg-espresso hover:text-[#faf4ea] transition-colors whitespace-nowrap cursor-pointer self-start sm:self-center"
                >
                  Đổi mật khẩu
                </button>
              </div>
            </div>
          )}

          {activeTab === 'orders' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <span className="font-editorial italic text-base text-terracotta block">
                    Hành trình vị giác của bạn
                  </span>
                  <h1 className="font-display text-2xl sm:text-3xl font-bold text-espresso">
                    Lịch sử mua hàng
                  </h1>
                </div>

                <div className="inline-flex p-1 rounded-full bg-surface-container-lowest border border-outline-variant/45 self-start overflow-x-auto max-w-full">
                  {[
                    { id: 'all', label: 'Tất cả' },
                    { id: 'active', label: 'Đang xử lý' },
                    { id: 'delivered', label: 'Hoàn thành' },
                    { id: 'cancelled', label: 'Đã hủy' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() =>
                        setOrderFilter(
                          tab.id as 'all' | 'active' | 'delivered' | 'cancelled'
                        )
                      }
                      className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        orderFilter === tab.id
                          ? 'bg-espresso text-[#faf4ea]'
                          : 'text-on-surface-variant hover:text-espresso'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-4">
                {filteredOrders.length === 0 ? (
                  <div className="bg-surface-container-lowest rounded-3xl p-10 text-center border border-outline-variant/40">
                    <p className="font-prose text-sm text-on-surface-variant">
                      Không có đơn hàng nào ở trạng thái này.
                    </p>
                  </div>
                ) : (
                  filteredOrders.map((order) => {
                    const isCancelled = order.status === 'cancelled';
                    const statusMeta = ORDER_STATUS_META[order.status] || ORDER_STATUS_META.pending;
                    return (
                      <div
                        key={order.id}
                        className="bg-surface-container-lowest rounded-[2rem] p-5 sm:p-6 shadow-sm hover:shadow-zen border border-outline-variant/40 transition-all space-y-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-outline-variant/30">
                          <div className="flex items-center gap-3 flex-wrap">
                            <span className="font-mono-num font-bold text-base text-espresso">
                              {order.id}
                            </span>
                            <span className="text-xs text-on-surface-variant">{order.date}</span>
                            <span className="text-xs text-on-surface-variant hidden sm:inline">
                              · {order.paymentMethod}
                            </span>
                          </div>
                          <span
                            className={`px-3 py-1 rounded-full border text-xs font-semibold ${statusMeta.badgeClass}`}
                          >
                            {statusMeta.label}
                          </span>
                        </div>

                        <div className="space-y-3">
                          {order.items.map((item, idx) => (
                            <div key={idx} className="flex items-center gap-3.5">
                              <div className="w-14 h-14 rounded-2xl overflow-hidden bg-surface-container-low shrink-0">
                                <SafeImage
                                  src={item.image}
                                  alt={item.name}
                                  className="w-full h-full object-cover"
                                />
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="font-display font-semibold text-sm text-espresso truncate">
                                  {item.name}
                                </p>
                                <p className="text-xs text-on-surface-variant">
                                  {item.optionsSummary} · x{item.quantity}
                                </p>
                              </div>
                              <span className="font-mono-num font-semibold text-sm text-espresso">
                                {formatVnd(item.unitPrice * item.quantity)}
                              </span>
                            </div>
                          ))}
                        </div>

                        {order.cancelReason && (
                          <p className="text-xs text-error bg-error-container/30 px-3.5 py-2 rounded-xl">
                            Lý do hủy: {order.cancelReason}
                          </p>
                        )}

                        <div className="pt-3 border-t border-outline-variant/30 flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <span className="text-xs text-on-surface-variant mr-2">
                              Tổng thanh toán:
                            </span>
                            <span className="font-mono-num font-bold text-lg text-espresso">
                              {formatVnd(order.total)}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-2.5">
                            {onOpenActivity && (
                              <button
                                type="button"
                                onClick={() => onOpenActivity(order.id)}
                                className="px-4 py-2 rounded-full border border-[#2C4C35]/40 bg-[#E8EFE5]/60 text-xs font-bold text-[#2C4C35] hover:bg-[#E8EFE5] transition-colors cursor-pointer flex items-center gap-1.5"
                              >
                                <span className="material-symbols-outlined text-[15px]">timeline</span>
                                <span>Theo dõi realtime</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setSelectedOrder(order)}
                              className="px-4 py-2 rounded-full border border-outline-variant/60 text-xs font-semibold text-espresso hover:bg-surface-container-low transition-colors cursor-pointer"
                            >
                              Chi tiết đơn
                            </button>
                            {!isSuspended && (
                              <button
                                type="button"
                                onClick={() => onReorder(order)}
                                className="px-5 py-2 rounded-full bg-espresso text-[#faf4ea] text-xs font-semibold hover:bg-primary transition-colors flex items-center gap-1.5 cursor-pointer"
                              >
                                <span className="material-symbols-outlined text-[15px]">replay</span>
                                <span>{isCancelled ? 'Đặt lại món này' : 'Mua lại'}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {activeTab === 'addresses' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <span className="font-editorial italic text-base text-terracotta block">
                    Giao nhanh 30 phút
                  </span>
                  <h1 className="font-display text-2xl sm:text-3xl font-bold text-espresso">
                    Sổ địa chỉ nhận hàng ({addresses.length}/5)
                  </h1>
                </div>

                <button
                  type="button"
                  disabled={addresses.length >= 5}
                  onClick={() => {
                    setEditingAddress(null);
                    setAddressModalOpen(true);
                  }}
                  className="px-5 py-2.5 rounded-full bg-espresso text-[#faf4ea] text-xs sm:text-sm font-semibold hover:bg-primary disabled:opacity-50 transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px]">add_location_alt</span>
                  <span>Thêm địa chỉ mới</span>
                </button>
              </div>

              <div className="space-y-4">
                {addresses.map((addr) => (
                  <div
                    key={addr.id}
                    className={`bg-surface-container-lowest rounded-[2rem] p-5 sm:p-6 shadow-sm border transition-all ${
                      addr.isDefault
                        ? 'border-amber/70 ring-1 ring-amber/20'
                        : 'border-outline-variant/40'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                      <div className="flex items-start gap-3.5">
                        <div
                          className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                            addr.isDefault
                              ? 'bg-espresso text-[#e6c69f]'
                              : 'bg-surface-container-low text-on-surface-variant'
                          }`}
                        >
                          <span className="material-symbols-outlined text-[22px]">
                            {addr.icon}
                          </span>
                        </div>
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="font-display font-bold text-lg text-espresso">
                              {addr.label}
                            </h3>
                            {addr.isDefault && (
                              <span className="px-2.5 py-0.5 rounded-full bg-amber/20 text-espresso text-[11px] font-bold">
                                Mặc định
                              </span>
                            )}
                          </div>
                          <p className="text-sm font-medium text-espresso">
                            {addr.recipientName} · {addr.phone}
                          </p>
                          <p className="font-prose text-xs sm:text-sm text-on-surface-variant">
                            {addr.street}, {addr.wardDistrictCity}
                          </p>
                          {addr.note && (
                            <p className="font-editorial italic text-sm text-primary pt-0.5">
                              Ghi chú: {addr.note}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {!addr.isDefault && (
                          <button
                            type="button"
                            onClick={() => onSetDefaultAddress(addr.id)}
                            className="px-3.5 py-1.5 rounded-full border border-primary/40 text-primary text-xs font-semibold hover:bg-surface-container transition-colors cursor-pointer"
                          >
                            Đặt mặc định
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingAddress(addr);
                            setAddressModalOpen(true);
                          }}
                          className="px-3.5 py-1.5 rounded-full border border-outline-variant/60 text-xs font-semibold text-espresso hover:bg-surface-container-low transition-colors cursor-pointer"
                        >
                          Chỉnh sửa
                        </button>
                        {addresses.length > 1 && (
                          <button
                            type="button"
                            onClick={() => onDeleteAddress(addr.id)}
                            className="px-3 py-1.5 rounded-full text-xs font-semibold text-error hover:bg-error-container/40 transition-colors cursor-pointer"
                          >
                            Xóa
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Cross-screen Personalized Recommendations */}
          <section className="space-y-5 pt-6 border-t border-outline-variant/40">
            <div className="flex items-center justify-between">
              <div>
                <span className="font-editorial italic text-base text-terracotta">
                  Gợi ý riêng cho {user.name.split(' ').slice(-2).join(' ')}
                </span>
                <h2 className="font-display text-2xl font-bold text-espresso mt-0.5">
                  Vì bạn đã thưởng thức Trà đào cam sả
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('for-you')}
                className="text-xs font-bold text-primary hover:underline cursor-pointer"
              >
                Xem hồ sơ gu →
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {recoForUser.map((p) => (
                <ProductCard
                  key={p.id}
                  product={p}
                  onSelectProduct={onSelectProduct}
                  onQuickAdd={onQuickAdd}
                  disableOrdering={isSuspended}
                  compact
                />
              ))}
            </div>
          </section>
        </div>
      </div>

      <OrderDetailModal
        order={selectedOrder}
        onClose={() => setSelectedOrder(null)}
        onReorder={onReorder}
        onDownloadReceipt={onDownloadReceipt}
        disableOrdering={isSuspended}
      />
      <AddressModal
        key={editingAddress?.id || (addressModalOpen ? 'new' : 'closed')}
        open={addressModalOpen}
        editingAddress={editingAddress}
        onClose={() => setAddressModalOpen(false)}
        onSave={onSaveAddress}
      />
      <PasswordModal
        open={passwordModalOpen}
        onClose={() => setPasswordModalOpen(false)}
        onSuccess={() => onNotify('Mật khẩu tài khoản DAU Club đã được cập nhật bảo mật!')}
      />
    </div>
  );
};
