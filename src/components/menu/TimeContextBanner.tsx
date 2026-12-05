import React from 'react';
import { TimeContextInfo } from '../../types';

interface TimeContextBannerProps {
  timeContext: TimeContextInfo | null;
  loading?: boolean;
}

const PERIOD_ICONS: Record<TimeContextInfo['period'], string> = {
  morning: 'wb_twilight',
  afternoon: 'wb_sunny',
  evening: 'partly_cloudy_day',
  night: 'nights_stay',
};

export const TimeContextBanner: React.FC<TimeContextBannerProps> = ({
  timeContext,
  loading = false,
}) => {
  if (loading && !timeContext) {
    return (
      <div className="mb-12" aria-busy="true" aria-label="Đang tải gợi ý theo khung giờ">
        <div className="h-16 w-full rounded-2xl bg-[#EFE7D8] animate-pulse" />
      </div>
    );
  }

  if (!timeContext) return null;

  return (
    <section
      aria-label="Ngữ cảnh thời gian thực"
      className="mb-12 rounded-2xl bg-[#F4EEE3] border border-[#D9D0C3] px-5 sm:px-7 py-4 sm:py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
    >
      <div className="flex items-start sm:items-center gap-3 min-w-0">
        <span className="material-symbols-outlined text-[22px] text-[#2C4C35] shrink-0 mt-0.5 sm:mt-0">
          {PERIOD_ICONS[timeContext.period]}
        </span>
        <div className="flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-2.5 min-w-0">
          <span className="font-display font-bold text-base sm:text-lg text-[#191310] whitespace-nowrap">
            {timeContext.greeting}
          </span>
          <span className="hidden sm:inline text-[#857C71]" aria-hidden="true">
            ·
          </span>
          <p className="font-prose text-xs sm:text-sm text-[#4A433A] leading-relaxed">
            {timeContext.subtitle}
          </p>
        </div>
      </div>

      <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#2C4C35] whitespace-nowrap shrink-0">
        Gợi ý theo khung giờ
      </span>
    </section>
  );
};
