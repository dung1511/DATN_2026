import React, { useEffect, useRef, useState } from 'react';
import { AppNotification } from '../types';

export interface NotificationCenterProps {
  notifications: AppNotification[];
  unreadCount: number;
  loading?: boolean;
  isHeroTransparent?: boolean;
  userRole?: 'customer' | 'staff' | 'admin';
  onMarkAsRead: (id: number | string) => void;
  onMarkAllAsRead: () => void;
  onNotificationClick?: (notif: AppNotification) => void;
}

function formatRelativeTimeVi(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return 'Vừa xong';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 45) return 'Vừa xong';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} giờ trước`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Hôm qua';
  if (diffDays < 7) return `${diffDays} ngày trước`;
  return new Date(ts).toLocaleDateString('vi-VN');
}

function resolveNotificationVisuals(notif: AppNotification): {
  icon: string;
  containerClass: string;
  iconBoxClass: string;
  titleClass: string;
  dotClass: string;
} {
  if (notif.severity === 'danger') {
    return {
      icon: 'gpp_bad',
      containerClass: notif.isRead
        ? 'bg-[#FFF5F5] border-[#F7C9C5] hover:bg-[#FDECEC]'
        : 'bg-[#FDECEC] border-[#F5B5B0] hover:bg-[#FADBD8]',
      iconBoxClass: 'bg-[#B42318]/15 text-[#B42318]',
      titleClass: 'text-[#7A1B14]',
      dotClass: 'bg-[#B42318]',
    };
  }

  if (notif.severity === 'warning') {
    return {
      icon: 'warning',
      containerClass: notif.isRead
        ? 'bg-[#FFFDF7] border-[#F6DFB6] hover:bg-[#FFF8EB]'
        : 'bg-[#FFF8EB] border-[#F5C57B] hover:bg-[#FEF0D6]',
      iconBoxClass: 'bg-[#D97706]/15 text-[#B45309]',
      titleClass: 'text-[#7C2D12]',
      dotClass: 'bg-[#D97706]',
    };
  }

  if (notif.type === 'promo') {
    return {
      icon: 'local_offer',
      containerClass: notif.isRead
        ? 'bg-white border-[#EFE9DD] hover:bg-[#FAF7F2]'
        : 'bg-[#F4F8F4] border-[#CFE0D1] hover:bg-[#EAF2EA]',
      iconBoxClass: 'bg-[#2C4C35]/12 text-[#2C4C35]',
      titleClass: 'text-espresso',
      dotClass: 'bg-[#2C4C35]',
    };
  }

  if (notif.type === 'alert') {
    return {
      icon: 'notifications_active',
      containerClass: notif.isRead
        ? 'bg-white border-[#EFE9DD] hover:bg-[#FAF7F2]'
        : 'bg-[#F4F8F4] border-[#CFE0D1] hover:bg-[#EAF2EA]',
      iconBoxClass: 'bg-[#2C4C35]/12 text-[#2C4C35]',
      titleClass: 'text-espresso',
      dotClass: 'bg-[#2C4C35]',
    };
  }

  return {
    icon: 'local_shipping',
    containerClass: notif.isRead
      ? 'bg-white border-[#EFE9DD] hover:bg-[#FAF7F2]'
      : 'bg-[#F4F8F4] border-[#CFE0D1] hover:bg-[#EAF2EA]',
    iconBoxClass: 'bg-[#2C4C35]/12 text-[#2C4C35]',
    titleClass: 'text-espresso',
    dotClass: 'bg-[#2C4C35]',
  };
}

export const NotificationCenter: React.FC<NotificationCenterProps> = ({
  notifications,
  unreadCount,
  loading = false,
  isHeroTransparent = false,
  userRole = 'customer',
  onMarkAsRead,
  onMarkAllAsRead,
  onNotificationClick,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const roleBadgeLabel =
    userRole === 'admin'
      ? 'Quản trị'
      : userRole === 'staff'
      ? 'Nhân viên'
      : null;

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={`relative w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
          open
            ? isHeroTransparent
              ? 'bg-white/20 text-white'
              : 'bg-surface-container-low text-espresso'
            : isHeroTransparent
            ? 'text-[#e5dccf] hover:bg-white/10 hover:text-white'
            : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'
        }`}
        title="Thông báo"
        aria-label="Thông báo"
        aria-expanded={open}
      >
        <span className="material-symbols-outlined text-[21px]">notifications</span>
        {unreadCount > 0 && (
          <span
            aria-label={`${unreadCount} thông báo chưa đọc`}
            className="absolute top-1 right-1 min-w-4 h-4 px-1 bg-[#D92D20] text-white text-[10px] leading-none rounded-full flex items-center justify-center font-bold tabular-nums ring-2 ring-[#faf6ee]/80"
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Trung tâm thông báo"
          className="fixed left-3 right-3 top-20 sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2.5 sm:w-[390px] max-w-[calc(100vw-24px)] rounded-2xl bg-surface-container-lowest text-on-surface shadow-zen-lg border border-outline-variant/45 overflow-hidden z-50 animate-slide-in-up"
        >
          {/* Header */}
          <div className="px-4 py-3.5 border-b border-[#EFE9DD] bg-[#FAF7F2] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-display text-base font-bold text-espresso">
                Thông báo
              </span>
              {unreadCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-[#D92D20]/10 text-[#B42318] text-[11px] font-bold tabular-nums">
                  {unreadCount} mới
                </span>
              )}
              {roleBadgeLabel && (
                <span className="px-2 py-0.5 rounded-full bg-[#2C4C35]/10 text-[#2C4C35] text-[10px] font-semibold">
                  {roleBadgeLabel}
                </span>
              )}
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllAsRead}
                className="text-[11px] font-semibold text-[#2C4C35] hover:underline cursor-pointer whitespace-nowrap shrink-0"
              >
                Đánh dấu tất cả là đã đọc
              </button>
            )}
          </div>

          {/* Notification list */}
          <div className="max-h-[min(65vh,420px)] overflow-y-auto p-3 space-y-2">
            {loading && notifications.length === 0 ? (
              <div className="space-y-2.5 py-2 animate-pulse">
                {[1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="h-16 rounded-xl bg-[#FAF7F2] border border-[#EFE9DD]"
                  />
                ))}
              </div>
            ) : notifications.length === 0 ? (
              <div className="py-10 px-4 text-center space-y-3">
                {/* Small artisan sleeping cat & quiet bell SVG illustration */}
                <svg
                  viewBox="0 0 120 90"
                  fill="none"
                  aria-hidden="true"
                  className="w-24 h-18 mx-auto text-[#7FA882]"
                >
                  <circle cx="60" cy="46" r="34" fill="#F4F8F4" stroke="#DCE6DC" strokeWidth="1.5" />
                  <path
                    d="M36 58C36 45 46 38 60 38C74 38 84 45 84 58C84 63 79 66 72 66H48C41 66 36 63 36 58Z"
                    fill="#E6DFD3"
                    stroke="#6E5D4F"
                    strokeWidth="1.6"
                  />
                  <path d="M44 41L41 31L51 37" fill="#E6DFD3" stroke="#6E5D4F" strokeWidth="1.6" strokeLinejoin="round" />
                  <path d="M76 41L79 31L69 37" fill="#E6DFD3" stroke="#6E5D4F" strokeWidth="1.6" strokeLinejoin="round" />
                  <path d="M49 50C51 52 54 52 56 50" stroke="#463F38" strokeWidth="1.5" strokeLinecap="round" />
                  <path d="M64 50C66 52 69 52 71 50" stroke="#463F38" strokeWidth="1.5" strokeLinecap="round" />
                  <path d="M58.5 53.5L60 55L61.5 53.5" stroke="#9E2A2B" strokeWidth="1.4" strokeLinecap="round" />
                  <path d="M84 57C90 56 93 51 90 47" stroke="#6E5D4F" strokeWidth="1.6" strokeLinecap="round" />
                  <text x="86" y="26" fill="#2C4C35" fontSize="10" fontWeight="700">z</text>
                  <text x="93" y="19" fill="#7FA882" fontSize="8" fontWeight="700">z</text>
                </svg>
                <div className="space-y-1">
                  <p className="font-display text-sm font-bold text-espresso">
                    Bạn không có thông báo nào
                  </p>
                  <p className="text-xs text-on-surface-variant">
                    Bạn đã xem hết thông báo rồi!
                  </p>
                </div>
              </div>
            ) : (
              notifications.map((notif) => {
                const visuals = resolveNotificationVisuals(notif);
                return (
                  <button
                    key={String(notif.id)}
                    type="button"
                    onClick={() => {
                      if (!notif.isRead) {
                        onMarkAsRead(notif.id);
                      }
                      setOpen(false);
                      onNotificationClick?.(notif);
                    }}
                    className={`w-full text-left rounded-xl border p-3 transition-colors flex items-start gap-3 cursor-pointer ${visuals.containerClass}`}
                  >
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${visuals.iconBoxClass}`}
                    >
                      <span className="material-symbols-outlined text-[18px]">
                        {visuals.icon}
                      </span>
                    </div>

                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <p
                          className={`text-xs leading-snug ${visuals.titleClass} ${
                            notif.isRead ? 'font-semibold' : 'font-bold'
                          }`}
                        >
                          {notif.title}
                        </p>
                        {!notif.isRead && (
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 mt-1 ${visuals.dotClass}`}
                            aria-label="Chưa đọc"
                          />
                        )}
                      </div>
                      <p className="text-[11px] text-[#564F47] leading-relaxed line-clamp-2">
                        {notif.message}
                      </p>
                      <p className="text-[10px] font-medium text-[#857C71]">
                        {formatRelativeTimeVi(notif.createdAt)}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
