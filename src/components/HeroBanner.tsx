import React from 'react';
import { TimeContextInfo, UserProfile } from '../types';
import { HERO_VISUAL_URL } from '../data/dauData';
import { SafeImage } from './SafeImage';

interface HeroBannerProps {
  user: UserProfile;
  shortName: string;
  timeContext?: TimeContextInfo;
  loadingTimeContext?: boolean;
  onExploreMenu: () => void;
  onNavigateForYou: () => void;
  onScrollToPrimarySection: () => void;
  onOpenAuth: () => void;
}

export const HeroBanner: React.FC<HeroBannerProps> = ({
  user,
  shortName,
  timeContext,
  loadingTimeContext = false,
  onExploreMenu,
  onNavigateForYou,
  onScrollToPrimarySection,
  onOpenAuth,
}) => {
  return (
    <section
      id="hero-section"
      aria-label="Giới thiệu DAU Artisan Tea"
      className="relative w-full min-h-[78vh] sm:min-h-[84vh] lg:min-h-[88vh] bg-[#140e0b] text-[#FAF6EE] overflow-hidden flex flex-col justify-between pt-28 pb-10 sm:pt-32 sm:pb-12"
    >
      {/* Layer 0: Full-width Background Photograph */}
      <div className="absolute inset-0 z-0 pointer-events-none">
        <SafeImage
          src={HERO_VISUAL_URL}
          alt="Quầy pha chế trà thủ công và cà phê rang mộc DAU Tea"
          className="w-full h-full object-cover object-center"
        />
      </div>

      {/* Layer 1: Dark Scrims & Gradient Framing for >= 4.5:1 Contrast */}
      <div
        aria-hidden="true"
        className="absolute inset-0 z-[1] pointer-events-none bg-black/45"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 z-[1] pointer-events-none bg-gradient-to-t from-[#140e0b]/90 via-[#140e0b]/40 to-[#140e0b]/45"
      />

      {/* Layer 2: Centered Editorial Artisan Foreground */}
      <div className="relative z-10 w-full max-w-[1040px] mx-auto px-4 sm:px-8 my-auto flex flex-col items-center text-center">
        {/* Quiet Contextual Kicker */}
        <div className="mb-4 sm:mb-5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] sm:text-xs uppercase tracking-[0.26em] text-[#e6c69f] font-semibold">
          <span>CÀ PHÊ &amp; TRÀ THỦ CÔNG</span>
          {!loadingTimeContext && timeContext?.greeting && (
            <>
              <span aria-hidden="true" className="text-white/35">
                ·
              </span>
              <span className="normal-case tracking-normal font-editorial italic text-sm sm:text-base text-[#f3e7d5] font-normal">
                {timeContext.greeting}
              </span>
            </>
          )}
        </div>

        {/* Display Serif Headline */}
        <h1 className="font-display font-bold tracking-tight text-white leading-[1.06] text-[clamp(2.35rem,6vw,4.75rem)] drop-shadow-[0_2px_18px_rgba(0,0,0,0.45)]">
          DAU ARTISAN TEA
        </h1>

        {/* Concise Member-aware or Editorial Subtitle */}
        <p className="mt-4 sm:mt-5 font-prose text-sm sm:text-base lg:text-lg text-[#e8e0d4] leading-relaxed max-w-xl">
          {user.isSignedIn
            ? `Chào ${shortName} (${user.tier}) — những mẻ trà ủ lạnh 16 giờ, cà phê Cầu Đất và món quen ít ngọt của bạn đã sẵn sàng.`
            : 'Chiết xuất chậm từ búp trà vùng cao Việt Nam, trái cây chín vườn và hạt cà phê rang mộc — thanh lành, ít đường và trọn vẹn chiều sâu vị giác.'}
        </p>

        {/* Primary CTA + Quiet Secondary Navigation */}
        <div className="mt-7 sm:mt-9 flex flex-wrap items-center justify-center gap-3.5 sm:gap-4">
          <button
            type="button"
            onClick={onExploreMenu}
            className="min-h-[48px] px-7 sm:px-8 py-3.5 rounded-full border border-white/90 bg-transparent text-white hover:bg-white hover:text-[#191310] text-xs sm:text-sm font-semibold uppercase tracking-[0.16em] transition-all duration-200 inline-flex items-center gap-2.5 cursor-pointer whitespace-nowrap shadow-[0_8px_24px_rgba(0,0,0,0.28)]"
          >
            <span>Khám phá thực đơn</span>
            <span className="material-symbols-outlined text-[18px]">east</span>
          </button>

          {user.isSignedIn ? (
            <button
              type="button"
              onClick={onNavigateForYou}
              className="min-h-[48px] px-6 py-3.5 rounded-full bg-[#2C4C35]/90 hover:bg-[#2C4C35] border border-[#e6c69f]/35 text-[#FAF6EE] text-xs sm:text-sm font-semibold tracking-wide transition-colors inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <span>Dành riêng cho bạn</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="min-h-[48px] px-6 py-3.5 rounded-full border border-white/30 bg-black/25 hover:border-[#e6c69f] hover:text-[#e6c69f] text-[#efe6d8] text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              Đăng nhập / Đăng ký
            </button>
          )}
        </div>
      </div>

      {/* Layer 2 Bottom Bar: Quiet Editorial Signpost & Scroll Action */}
      <div className="relative z-10 w-full max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-12 pt-8 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <span className="w-16 sm:w-28 h-[1px] bg-white/30 relative overflow-hidden">
            <span className="absolute left-0 top-0 bottom-0 w-1/2 bg-[#e6c69f]" />
          </span>
          <span className="text-[11px] uppercase tracking-[0.22em] text-[#dcd3c5] hidden sm:inline">
            {user.isSignedIn ? `${user.points} điểm thành viên DAU` : 'Thủ công nguyên bản mỗi ngày'}
          </span>
        </div>

        <button
          type="button"
          onClick={onScrollToPrimarySection}
          className="text-[11px] uppercase tracking-[0.22em] text-[#e8e0d4] hover:text-[#e6c69f] transition-colors inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
        >
          <span>{user.isSignedIn ? 'Món quen của bạn' : 'Xem Best-seller'}</span>
          <span className="material-symbols-outlined text-[16px]">south</span>
        </button>
      </div>
    </section>
  );
};
