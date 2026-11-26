import React, { useState } from 'react';
import { ScreenRoute } from '../types';
import { STORE_BRANCHES, STORY_IMAGES } from '../data/dauData';
import { SafeImage } from '../components/SafeImage';

interface AboutPageProps {
  onNavigate: (route: ScreenRoute) => void;
}

export const AboutPage: React.FC<AboutPageProps> = ({ onNavigate }) => {
  return (
    <div className="w-full">
      {/* Dark Atmospheric Story Hero */}
      <section className="relative bg-espresso text-[#f7f1e5] py-16 sm:py-24 overflow-hidden">
        <SafeImage
          src={STORY_IMAGES.plantation}
          alt="Đồi trà cao nguyên Việt Nam"
          className="absolute inset-0 w-full h-full object-cover opacity-28"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-espresso via-espresso/85 to-espresso/65" />

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-5">
            <span className="font-script text-2xl sm:text-3xl text-[#e6c69f] block">
              Triết lý Sống Chậm của DAU
            </span>
            <h1 className="font-display text-3xl sm:text-5xl font-bold text-[#faf4ea] leading-tight">
              Từ những vùng trà bản địa đến khoảnh khắc an yên giữa phố thị
            </h1>
            <p className="font-prose text-sm sm:text-base text-[#cfc4b6] leading-relaxed">
              DAU ra đời với mong muốn giữ lại sự nguyên bản của nông sản Việt: búp trà Shan Tuyết
              Suối Giàng, gạo sen Tây Hồ, mận hậu Bắc Hà và đường thốt nốt An Giang. Mỗi món uống
              đều được ủ chậm thủ công, giảm tối đa đường tinh luyện để tôn vinh vị ngọt lành tự
              nhiên.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <button
                type="button"
                onClick={() => onNavigate('menu')}
                className="px-7 py-3 rounded-full bg-amber text-espresso font-bold text-sm hover:bg-amber-soft transition-colors cursor-pointer"
              >
                Khám phá thực đơn
              </button>
              <button
                type="button"
                onClick={() => onNavigate('contact')}
                className="px-6 py-3 rounded-full border border-[#e6c69f]/50 text-[#f7f1e5] font-semibold text-sm hover:border-[#e6c69f] hover:text-[#e6c69f] transition-colors cursor-pointer"
              >
                Ghé thăm không gian DAU
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 grid grid-cols-2 gap-4">
            <div className="rounded-3xl overflow-hidden aspect-[3/4] bg-black/30 ring-1 ring-white/15">
              <SafeImage
                src={STORY_IMAGES.plantation}
                alt="Đồi trà cao nguyên"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="rounded-3xl overflow-hidden aspect-[3/4] bg-black/30 mt-8 ring-1 ring-white/15">
              <SafeImage
                src={STORY_IMAGES.teapotCraft}
                alt="Nghệ thuật pha trà gốm mộc"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 3 Pillars on Warm Ivory */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 grid grid-cols-1 md:grid-cols-3 gap-7">
        {[
          {
            icon: 'compost',
            kicker: '01 · Nguồn gốc',
            title: 'Nguyên liệu thuận tự nhiên',
            desc: 'Thu hoạch theo mùa vụ từ các nông trại hữu cơ tại Mộc Châu, Tây Hồ, Bến Tre và Bảo Lộc.',
          },
          {
            icon: 'schedule',
            kicker: '02 · Chế tác',
            title: 'Ủ lạnh 12–18 giờ mỗi mẻ',
            desc: 'Chiết xuất hương trà êm dịu, giữ trọn chất chống oxy hóa mà không gây đắng chát.',
          },
          {
            icon: 'recycling',
            kicker: '03 · Bền vững',
            title: 'Cam kết Sống Xanh 100%',
            desc: 'Sử dụng ly bã mía, ống hút cỏ bàng và giảm 5.000đ cho khách hàng mang bình cá nhân.',
          },
        ].map((item) => (
          <div
            key={item.title}
            className="bg-surface-container-lowest rounded-3xl p-8 shadow-zen border border-outline-variant/40 space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono-num text-xs font-bold text-terracotta">
                {item.kicker}
              </span>
              <div className="w-11 h-11 rounded-2xl bg-surface-container text-primary flex items-center justify-center">
                <span className="material-symbols-outlined text-[22px]">{item.icon}</span>
              </div>
            </div>
            <h3 className="font-display font-bold text-xl text-espresso">{item.title}</h3>
            <p className="font-prose text-sm text-on-surface-variant leading-relaxed">{item.desc}</p>
          </div>
        ))}
      </section>
    </div>
  );
};

interface ContactPageProps {
  onNotify: (msg: string) => void;
}

export const ContactPage: React.FC<ContactPageProps> = ({ onNotify }) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [topic, setTopic] = useState('Đặt bàn / Không gian làm việc');
  const [message, setMessage] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !message.trim()) return;
    onNotify(`Cảm ơn ${name.trim()}! DAU đã nhận lời nhắn và sẽ phản hồi qua email sớm nhất.`);
    setName('');
    setEmail('');
    setMessage('');
  };

  return (
    <div className="w-full">
      {/* Header Strip */}
      <section className="bg-forest-deep text-[#f4efe4] py-14 text-center px-4">
        <div className="max-w-2xl mx-auto space-y-2.5">
          <span className="font-script text-2xl sm:text-3xl text-[#e6c69f] block">
            Hệ thống không gian DAU
          </span>
          <h1 className="font-display text-3xl sm:text-5xl font-bold text-[#faf5ea]">
            Ghé thăm quán trà hoặc kết nối cùng chúng tôi
          </h1>
          <p className="font-prose text-sm sm:text-base text-[#cad4c7]">
            Mỗi cửa hàng DAU được thiết kế như một khu vườn tĩnh lặng giữa lòng thành phố.
          </p>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-14">
        {/* Store Branches */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {STORE_BRANCHES.map((branch) => (
            <div
              key={branch.id}
              className="bg-surface-container-lowest rounded-3xl p-7 shadow-zen border border-outline-variant/45 space-y-3"
            >
              <div className="flex items-center gap-2.5 text-amber">
                <span className="material-symbols-outlined text-[22px]">storefront</span>
                <h3 className="font-display font-bold text-xl text-espresso">{branch.name}</h3>
              </div>
              <p className="font-prose text-sm text-on-surface-variant leading-relaxed">
                {branch.address}
              </p>
              <div className="pt-2 space-y-1.5 text-xs text-on-surface-variant">
                <p className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[16px] text-primary">schedule</span>
                  <span className="font-mono-num">{branch.hours}</span>
                </p>
                <p className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[16px] text-primary">call</span>
                  <span className="font-mono-num">{branch.phone}</span>
                </p>
              </div>
              <div className="pt-2">
                <span className="inline-block font-editorial italic text-sm px-3 py-1 rounded-xl bg-surface-container-low text-terracotta">
                  {branch.highlights}
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* Contact Form */}
        <div className="bg-surface-container-low rounded-[2.25rem] p-7 sm:p-11 border border-outline-variant/45 max-w-3xl mx-auto">
          <span className="font-editorial italic text-base text-terracotta block">
            Kết nối trực tiếp
          </span>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-espresso mb-1">
            Gửi lời nhắn cho DAU
          </h2>
          <p className="font-prose text-sm text-on-surface-variant mb-6">
            Hợp tác sự kiện, đặt tiệc trà doanh nghiệp hoặc góp ý trải nghiệm thưởng thức.
          </p>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-secondary mb-1.5">
                  Tên của bạn *
                </label>
                <input
                  required
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Nguyễn An Yên"
                  className="w-full px-4 py-3 rounded-2xl bg-surface-container-lowest border border-outline-variant/60 text-sm focus:outline-none focus:border-primary"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-secondary mb-1.5">
                  Email liên hệ
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="email@example.com"
                  className="w-full px-4 py-3 rounded-2xl bg-surface-container-lowest border border-outline-variant/60 text-sm focus:outline-none focus:border-primary"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-secondary mb-1.5">Chủ đề</label>
              <select
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                className="w-full px-4 py-3 rounded-2xl bg-surface-container-lowest border border-outline-variant/60 text-sm focus:outline-none focus:border-primary cursor-pointer"
              >
                <option>Đặt bàn / Không gian làm việc</option>
                <option>Đặt trà tiệc &amp; quà tặng doanh nghiệp</option>
                <option>Góp ý chất lượng đồ uống &amp; giao hàng</option>
                <option>Khác</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-secondary mb-1.5">
                Nội dung lời nhắn *
              </label>
              <textarea
                required
                rows={4}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Chia sẻ nhu cầu của bạn với đội ngũ DAU..."
                className="w-full px-4 py-3 rounded-2xl bg-surface-container-lowest border border-outline-variant/60 text-sm focus:outline-none focus:border-primary resize-none"
              />
            </div>

            <button
              type="submit"
              className="px-8 py-3.5 rounded-full bg-espresso text-[#faf4ea] font-semibold text-sm hover:bg-primary transition-colors shadow-sm cursor-pointer"
            >
              Gửi lời nhắn
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
