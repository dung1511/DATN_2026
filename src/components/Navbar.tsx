import React, { useState, useRef, useEffect } from 'react';
import { AppNotification, ScreenRoute, UserProfile } from '../types';
import { DAU_LOGO_URL } from '../data/dauData';
import { SafeImage } from './SafeImage';
import { NotificationCenter } from './NotificationCenter';

interface NavbarProps {
  currentRoute: ScreenRoute;
  onNavigate: (route: ScreenRoute) => void;
  cartCount: number;
  user: UserProfile;
  onOpenSearch: () => void;
  onOpenAuth: () => void;
  onSignOut: () => void;
  onOpenSideCart?: () => void;
  notifications: AppNotification[];
  unreadNotificationCount: number;
  notificationsLoading?: boolean;
  onMarkNotificationRead: (id: number | string) => void;
  onMarkAllNotificationsRead: () => void;
  onClickNotification?: (notif: AppNotification) => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentRoute,
  onNavigate,
  cartCount,
  user,
  onOpenSearch,
  onOpenAuth,
  onSignOut,
  onOpenSideCart,
  notifications,
  unreadNotificationCount,
  notificationsLoading = false,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onClickNotification,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 48);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const navItems: { label: string; route: ScreenRoute }[] = [
    { label: 'Trang chủ', route: 'home' },
    { label: 'Giới thiệu', route: 'about' },
    { label: 'Thực đơn', route: 'menu' },
    { label: 'Dành riêng cho bạn', route: 'for-you' },
    { label: 'Liên hệ', route: 'contact' },
  ];

  const isAccountActive =
    currentRoute === 'account-profile' ||
    currentRoute === 'account-orders' ||
    currentRoute === 'account-addresses';

  const isHeroTransparent = currentRoute === 'home' && !scrolled;

  return (
    <header
      className={`${
        currentRoute === 'home' ? 'fixed' : 'sticky'
      } top-0 left-0 right-0 z-40 w-full transition-all duration-300 ${
        isHeroTransparent
          ? 'bg-gradient-to-b from-[#140f0c]/85 via-[#140f0c]/45 to-transparent text-[#f7f1e5]'
          : 'bg-[#faf6ee]/92 backdrop-blur-md text-on-surface border-b border-outline-variant/45 shadow-[0_2px_16px_rgba(25,19,16,0.05)]'
      }`}
    >
      <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-12 h-20 flex items-center justify-between gap-6">
        {/* Zone 1: Brand Wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="flex items-center gap-2.5 shrink-0 group cursor-pointer focus:outline-none whitespace-nowrap"
        >
          <SafeImage
            src={DAU_LOGO_URL}
            alt="Logo DAU"
            className="h-8 w-8 object-contain rounded-full ring-1 ring-amber/30"
            fallbackLabel="DAU"
          />
          <span
            className={`font-display text-xl sm:text-2xl font-bold tracking-tight transition-colors ${
              isHeroTransparent ? 'text-[#f9f3e8]' : 'text-espresso'
            }`}
          >
            DAU
          </span>
        </button>

        {/* Zone 2: Clean Single-Line Nav Links */}
        <nav className="hidden md:flex items-center gap-7 lg:gap-9">
          {navItems.map((item) => {
            const active = currentRoute === item.route;
            return (
              <button
                key={item.route}
                type="button"
                onClick={() => onNavigate(item.route)}
                className={`whitespace-nowrap shrink-0 text-sm tracking-wide transition-colors py-1 cursor-pointer ${
                  isHeroTransparent
                    ? active
                      ? 'text-[#f9f3e8] font-semibold border-b border-[#d69b5c]'
                      : 'text-[#e5dccf]/80 hover:text-[#f9f3e8]'
                    : active
                    ? 'text-primary font-semibold border-b border-primary'
                    : 'text-on-surface-variant hover:text-primary'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Right Actions */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenSearch}
            className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
              isHeroTransparent
                ? 'text-[#e5dccf] hover:bg-white/10 hover:text-white'
                : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'
            }`}
            title="Tìm kiếm thức uống"
            aria-label="Tìm kiếm thức uống"
          >
            <span className="material-symbols-outlined text-[21px]">search</span>
          </button>

          <button
            type="button"
            onClick={() => (onOpenSideCart ? onOpenSideCart() : onNavigate('cart'))}
            className={`relative w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
              currentRoute === 'cart'
                ? 'bg-primary text-on-primary'
                : isHeroTransparent
                ? 'text-[#e5dccf] hover:bg-white/10 hover:text-white'
                : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'
            }`}
            title="Giỏ hàng cá nhân"
            aria-label="Giỏ hàng cá nhân"
          >
            <span className="material-symbols-outlined text-[21px]">local_mall</span>
            {cartCount > 0 && (
              <span className="absolute top-1 right-1 min-w-4 h-4 px-1 bg-amber text-espresso text-[10px] leading-none rounded-full flex items-center justify-center font-bold tabular-nums">
                {cartCount}
              </span>
            )}
          </button>

          <NotificationCenter
            notifications={notifications}
            unreadCount={unreadNotificationCount}
            loading={notificationsLoading}
            isHeroTransparent={isHeroTransparent}
            userRole={user.role}
            onMarkAsRead={onMarkNotificationRead}
            onMarkAllAsRead={onMarkAllNotificationsRead}
            onNotificationClick={onClickNotification}
          />

          {user.isSignedIn ? (
            <div className="relative ml-1" ref={dropdownRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                className={`flex items-center gap-2 pl-1 pr-3 py-1 rounded-full border transition-all cursor-pointer whitespace-nowrap ${
                  isHeroTransparent
                    ? 'border-[#e6c69f]/35 bg-white/5 hover:bg-white/12 text-[#f9f3e8]'
                    : isAccountActive
                    ? 'border-primary/40 bg-surface-container-low text-on-surface'
                    : 'border-outline-variant/60 hover:border-primary/40 text-on-surface'
                }`}
              >
                <div className="w-7 h-7 rounded-full overflow-hidden shrink-0">
                  <SafeImage
                    src={user.avatar}
                    alt={user.name}
                    className="w-full h-full object-cover"
                    fallbackLabel="AY"
                  />
                </div>
                <span className="hidden sm:inline text-xs font-semibold whitespace-nowrap">
                  Chào {user.name.split(' ').slice(-2).join(' ')}
                </span>
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-2.5 w-64 rounded-2xl bg-surface-container-lowest text-on-surface shadow-zen-lg border border-outline-variant/40 py-2 z-50 animate-slide-in-up">
                  <div className="px-4 py-3 border-b border-outline-variant/30">
                    <p className="font-display text-base font-bold text-on-surface truncate">
                      {user.name}
                    </p>
                    <p className="text-xs text-primary font-medium mt-0.5 tabular-nums">
                      {user.tier} · {user.points} điểm
                    </p>
                  </div>
                  <div className="py-1.5">
                    {user.role === 'admin' && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onNavigate('admin');
                        }}
                        className="w-full px-4 py-2.5 text-left text-sm font-semibold flex items-center gap-3 bg-[#7FA882]/15 hover:bg-[#7FA882]/25 text-espresso transition-colors cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[18px] text-[#3e6b44]">
                          admin_panel_settings
                        </span>
                        <span>Trang Quản trị (Admin)</span>
                      </button>
                    )}
                    {user.role === 'staff' && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onNavigate('staff');
                        }}
                        className="w-full px-4 py-2.5 text-left text-sm font-semibold flex items-center gap-3 bg-[#E8EFE5] hover:bg-[#dde7da] text-[#2C4C35] transition-colors cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[18px] text-[#2C4C35]">
                          local_cafe
                        </span>
                        <span>Staff Dashboard (Nhân viên)</span>
                      </button>
                    )}
                    {[
                      { route: 'activity' as const, icon: 'timeline', label: 'Hoạt động & Theo dõi đơn' },
                      { route: 'for-you' as const, icon: 'auto_awesome', label: 'Dành riêng cho bạn' },
                      { route: 'account-profile' as const, icon: 'person', label: 'Thông tin cá nhân' },
                      { route: 'account-orders' as const, icon: 'receipt_long', label: 'Lịch sử mua hàng' },
                      { route: 'account-addresses' as const, icon: 'location_on', label: 'Sổ địa chỉ nhận hàng' },
                    ].map((entry) => (
                      <button
                        key={entry.route}
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onNavigate(entry.route);
                        }}
                        className="w-full px-4 py-2.5 text-left text-sm flex items-center gap-3 hover:bg-surface-container-low text-on-surface transition-colors cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[18px] text-primary">
                          {entry.icon}
                        </span>
                        <span>{entry.label}</span>
                      </button>
                    ))}
                  </div>
                  <div className="border-t border-outline-variant/25 pt-1.5 px-2">
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onSignOut();
                      }}
                      className="w-full px-3 py-2 text-left text-xs font-semibold rounded-xl text-error hover:bg-error-container/40 transition-colors flex items-center gap-2 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[16px]">logout</span>
                      <span>Đăng xuất (Chế độ Khách)</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2 ml-1 shrink-0">
              <span
                className={`hidden sm:inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${
                  isHeroTransparent ? 'text-[#e5dccf]' : 'text-on-surface-variant'
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">person</span>
                <span>Chào khách</span>
              </span>
              <button
                type="button"
                onClick={onOpenAuth}
                className={`px-3.5 py-2 rounded-full text-xs font-semibold tracking-wide transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                  isHeroTransparent
                    ? 'border-[#7FA882] bg-[#7FA882] text-[#132216] hover:bg-[#95ba97]'
                    : 'bg-pastel-sage border-pastel-sage text-[#132216] hover:bg-pastel-sage-hover'
                }`}
              >
                Đăng nhập
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Mobile Secondary Horizontal Nav Links */}
      <div
        className={`md:hidden px-4 py-2 flex items-center gap-2.5 overflow-x-auto no-scrollbar border-t ${
          isHeroTransparent
            ? 'bg-[#17110d]/80 border-white/10 text-[#f7f1e5]'
            : 'bg-[#faf6ee]/95 border-outline-variant/30 text-on-surface'
        }`}
      >
        {navItems.map((item) => {
          const active = currentRoute === item.route;
          return (
            <button
              key={item.route}
              type="button"
              onClick={() => onNavigate(item.route)}
              className={`whitespace-nowrap text-xs px-3 py-1 rounded-full transition-colors shrink-0 cursor-pointer ${
                active
                  ? isHeroTransparent
                    ? 'bg-[#c78b4e] text-espresso font-semibold'
                    : 'bg-primary text-on-primary font-semibold'
                  : 'opacity-80 hover:opacity-100 font-medium'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </header>
  );
};
