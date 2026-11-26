import React, { useState } from 'react';
import { ProductCategory, ScreenRoute } from '../types';
import { DAU_LOGO_URL } from '../data/dauData';
import { SafeImage } from './SafeImage';

interface FooterProps {
  onNavigate: (route: ScreenRoute) => void;
  onNavigateMenuCategory: (cat: 'all' | ProductCategory) => void;
  onNotify: (msg: string) => void;
}

export const Footer: React.FC<FooterProps> = ({
  onNavigate,
  onNavigateMenuCategory,
  onNotify,
}) => {
  const [email, setEmail] = useState('');

  const handleSubscribe = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !email.includes('@')) {
      onNotify('Vui lòng nhập địa chỉ email hợp lệ để nhận ưu đãi.');
      return;
    }
    onNotify(`Cảm ơn bạn! Câu chuyện thưởng trà & mã DAU15 đã được gửi tới ${email.trim()}.`);
    setEmail('');
  };

  return (
    <footer className="w-full bg-espresso text-[#dfd5c7] pt-16 pb-24 md:pb-12 border-t border-white/10">
      <div className="max-w-[1280px] mx-auto px-6 lg:px-12 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-y-10 gap-x-10 mb-12">
        {/* Col 1: Brand & Poetry */}
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="flex items-center gap-3 cursor-pointer"
          >
            <SafeImage
              src={DAU_LOGO_URL}
              alt="Logo DAU"
              className="h-9 w-9 object-contain rounded-full ring-1 ring-amber/40"
              fallbackLabel="DAU"
            />
            <span className="font-display text-2xl font-bold text-[#faf4ea] tracking-tight">
              DAU
            </span>
          </button>
          <p className="font-editorial italic text-base text-[#d69b5c]">
            “Hương vị tự nhiên, trải nghiệm an yên.”
          </p>
          <p className="font-prose text-sm text-[#c8bdb0] leading-relaxed">
            Hành trình mang những búp trà nguyên bản vùng cao và nhịp sống chậm dịu dàng đến giữa
            lòng phố thị hiện đại.
          </p>
          <p className="text-xs text-[#9c9184] tracking-wide">
            Artisanal Tea · Cold Brew 16h · Slow Living
          </p>
        </div>

        {/* Col 2: Menu Categories */}
        <div className="space-y-4">
          <h4 className="font-display text-lg font-semibold text-[#faf4ea]">Danh mục Thực đơn</h4>
          <ul className="space-y-2.5 text-sm text-[#cfc4b6]">
            <li>
              <button
                type="button"
                onClick={() => onNavigateMenuCategory('drinks')}
                className="hover:text-[#d69b5c] transition-colors cursor-pointer"
              >
                Trà &amp; Đồ uống tươi
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => onNavigateMenuCategory('pastries')}
                className="hover:text-[#d69b5c] transition-colors cursor-pointer"
              >
                Bánh ngọt thủ công
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => onNavigateMenuCategory('tea-gifts')}
                className="hover:text-[#d69b5c] transition-colors cursor-pointer"
              >
                Trà lá khô &amp; Quà tặng
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => onNavigateMenuCategory('accessories')}
                className="hover:text-[#d69b5c] transition-colors cursor-pointer"
              >
                Gốm mộc &amp; Phụ kiện Xanh
              </button>
            </li>
          </ul>
        </div>

        {/* Col 3: Contact & Hours */}
        <div className="space-y-4">
          <h4 className="font-display text-lg font-semibold text-[#faf4ea]">Không gian Thưởng trà</h4>
          <div className="space-y-2.5 text-sm text-[#cfc4b6] leading-relaxed">
            <div className="flex items-start gap-2.5">
              <span className="material-symbols-outlined text-[18px] text-[#d69b5c] mt-0.5">
                location_on
              </span>
              <span>24 Xuân Thủy, Thảo Điền, TP. Thủ Đức, TP.HCM</span>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="material-symbols-outlined text-[18px] text-[#d69b5c]">call</span>
              <span className="tabular-nums">Hotline: 1900 6828</span>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="material-symbols-outlined text-[18px] text-[#d69b5c]">mail</span>
              <span>hello@dautea.vn</span>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="material-symbols-outlined text-[18px] text-[#d69b5c]">schedule</span>
              <span>07:30 – 22:30 mỗi ngày</span>
            </div>
          </div>
        </div>

        {/* Col 4: Newsletter */}
        <div className="space-y-4">
          <h4 className="font-display text-lg font-semibold text-[#faf4ea]">Thư Trà Theo Mùa</h4>
          <p className="font-prose text-sm text-[#c8bdb0] leading-relaxed">
            Nhận câu chuyện mùa trà mới và ưu đãi đặc quyền dành riêng cho thành viên DAU Club.
          </p>
          <form
            onSubmit={handleSubscribe}
            className="flex items-center rounded-full bg-white/8 border border-white/15 p-1 focus-within:border-[#d69b5c]"
          >
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email của bạn..."
              className="w-full bg-transparent px-4 py-2 text-sm text-[#faf4ea] placeholder:text-[#9c9184] focus:outline-none"
            />
            <button
              type="submit"
              aria-label="Đăng ký nhận tin"
              className="px-4 py-2 rounded-full bg-[#c78b4e] text-espresso text-xs font-bold hover:bg-[#d69b5c] transition-colors flex items-center justify-center cursor-pointer shrink-0"
            >
              <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
            </button>
          </form>
        </div>
      </div>

      <div className="max-w-[1280px] mx-auto px-6 lg:px-12 pt-6 border-t border-white/10 flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-[#9c9184]">
        <p>© 2026 DAU Tea &amp; Beverages. Nghệ thuật thưởng trà thủ công &amp; Sống chậm.</p>
        <div className="flex items-center gap-6">
          <button
            type="button"
            onClick={() => onNavigate('about')}
            className="hover:text-[#d69b5c] transition-colors cursor-pointer"
          >
            Triết lý Sống Chậm
          </button>
          <button
            type="button"
            onClick={() => onNavigate('for-you')}
            className="hover:text-[#d69b5c] transition-colors cursor-pointer"
          >
            Gợi ý theo ngữ cảnh
          </button>
          <button
            type="button"
            onClick={() => onNavigate('contact')}
            className="hover:text-[#d69b5c] transition-colors cursor-pointer"
          >
            Cửa hàng
          </button>
        </div>
      </div>
    </footer>
  );
};
