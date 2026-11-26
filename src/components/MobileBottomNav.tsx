import React from 'react';
import { ScreenRoute } from '../types';

interface MobileBottomNavProps {
  currentRoute: ScreenRoute;
  onNavigate: (route: ScreenRoute) => void;
  cartCount: number;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  currentRoute,
  onNavigate,
  cartCount,
}) => {
  const isAccount =
    currentRoute === 'account-profile' ||
    currentRoute === 'account-orders' ||
    currentRoute === 'account-addresses';

  const items: { label: string; icon: string; route: ScreenRoute; active: boolean; badge?: number }[] = [
    {
      label: 'Trang chủ',
      icon: 'home',
      route: 'home',
      active: currentRoute === 'home',
    },
    {
      label: 'Thực đơn',
      icon: 'local_cafe',
      route: 'menu',
      active: currentRoute === 'menu' || currentRoute === 'product',
    },
    {
      label: 'Giỏ hàng',
      icon: 'shopping_bag',
      route: 'cart',
      active: currentRoute === 'cart',
      badge: cartCount,
    },
    {
      label: 'Tài khoản',
      icon: 'person',
      route: 'account-orders',
      active: isAccount || currentRoute === 'for-you',
    },
  ];

  return (
    <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#faf6ee]/95 backdrop-blur-lg border-t border-outline-variant/45 px-2 pb-safe">
      <div className="flex items-center justify-around h-16">
        {items.map((item) => (
          <button
            key={item.route}
            type="button"
            onClick={() => onNavigate(item.route)}
            className={`relative flex flex-col items-center justify-center gap-0.5 flex-1 py-1.5 transition-colors cursor-pointer ${
              item.active ? 'text-espresso font-semibold' : 'text-on-surface-variant'
            }`}
          >
            <span
              className={`material-symbols-outlined text-[22px] ${
                item.active ? 'fill-icon text-primary' : ''
              }`}
            >
              {item.icon}
            </span>
            <span className="text-[11px] leading-tight whitespace-nowrap">{item.label}</span>
            {item.badge !== undefined && item.badge > 0 && (
              <span className="font-mono-num absolute top-1 right-1/4 min-w-4 h-4 px-1 rounded-full bg-amber text-espresso text-[10px] font-bold flex items-center justify-center">
                {item.badge}
              </span>
            )}
          </button>
        ))}
      </div>
    </nav>
  );
};
