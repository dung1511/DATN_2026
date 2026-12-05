import React from 'react';

export type DoodleVariant =
  | 'matcha'
  | 'coffee'
  | 'fruit-tea'
  | 'pastry'
  | 'poster-matcha'
  | 'poster-coffee'
  | 'poster-fruit'
  | 'poster-artisan';

export type DoodleInkTone = 'crimson' | 'cream' | 'espresso';

export interface DoodleOverlayProps {
  variant: DoodleVariant;
  inkTone?: DoodleInkTone;
  primaryCallout?: string;
  secondaryCallout?: string;
  quote?: string;
}

const INK_CLASSES: Record<DoodleInkTone, string> = {
  crimson: 'text-[#9E2A2B]',
  cream: 'text-[#FAF6EE]/90',
  espresso: 'text-[#2B201A]/85',
};

export const DoodleOverlay: React.FC<DoodleOverlayProps> = ({
  variant,
  inkTone = 'crimson',
  primaryCallout,
  secondaryCallout,
  quote,
}) => {
  const ink = INK_CLASSES[inkTone];

  if (variant === 'poster-matcha') {
    return (
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 overflow-hidden select-none ${ink}`}
      >
        {/* Top-right botanical matcha whisk swirl & sparkle */}
        <svg
          viewBox="0 0 180 120"
          fill="none"
          className="absolute top-4 right-5 w-36 sm:w-44 opacity-55"
        >
          <path
            d="M20 75 C45 25, 110 20, 145 55 C120 75, 70 85, 40 60"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeDasharray="4 4"
          />
          <path
            d="M150 22 L154 32 L164 36 L154 40 L150 50 L146 40 L136 36 L146 32 Z"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <circle cx="118" cy="24" r="3" stroke="currentColor" strokeWidth="1.4" />
        </svg>

        {/* Bottom-left curved arrow & tiny tea leaf */}
        <svg
          viewBox="0 0 160 110"
          fill="none"
          className="hidden sm:block absolute bottom-4 left-6 w-36 opacity-50"
        >
          <path
            d="M22 86 C35 42, 78 30, 116 44"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path
            d="M107 36 L119 45 L106 51"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M36 90 C44 74, 62 72, 68 82 C58 94, 44 96, 36 90 Z"
            stroke="currentColor"
            strokeWidth="1.4"
          />
        </svg>
      </div>
    );
  }

  if (variant === 'poster-coffee') {
    return (
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 overflow-hidden select-none ${ink}`}
      >
        {/* Sleeping coffee bean "zzz" + steam curl */}
        <svg
          viewBox="0 0 180 120"
          fill="none"
          className="absolute top-4 right-6 w-40 opacity-65"
        >
          <ellipse
            cx="132"
            cy="72"
            rx="16"
            ry="11"
            transform="rotate(-18 132 72)"
            stroke="currentColor"
            strokeWidth="1.7"
          />
          <path
            d="M120 75 C128 69, 136 69, 144 66"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          {/* Closed sleepy eyes */}
          <path d="M126 70 Q129 73 132 70" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
          {/* Zzz */}
          <path d="M148 48 H157 L148 58 H158" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M158 34 H165 L158 42 H166" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>

        {/* Bottom-left dotted trail */}
        <svg
          viewBox="0 0 160 80"
          fill="none"
          className="hidden sm:block absolute bottom-4 left-6 w-36 opacity-50"
        >
          <path
            d="M12 56 Q68 20 138 48"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeDasharray="3 5"
            strokeLinecap="round"
          />
        </svg>
      </div>
    );
  }

  if (variant === 'poster-fruit') {
    return (
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 overflow-hidden select-none ${ink}`}
      >
        {/* Little coastal sunshade umbrella + sun rays */}
        <svg
          viewBox="0 0 180 120"
          fill="none"
          className="absolute top-3 right-6 w-40 opacity-65"
        >
          <path
            d="M108 58 C116 32, 152 32, 160 58 Z"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <path d="M134 38 L124 58 M134 38 L144 58" stroke="currentColor" strokeWidth="1.3" />
          <path d="M134 58 L131 92" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          <ellipse cx="131" cy="94" rx="18" ry="4" stroke="currentColor" strokeWidth="1.3" strokeDasharray="3 3" />
          <circle cx="74" cy="34" r="10" stroke="currentColor" strokeWidth="1.5" />
          <path
            d="M74 17 V21 M74 47 V51 M57 34 H61 M87 34 H91 M62 22 L65 25 M83 43 L86 46"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </svg>
      </div>
    );
  }

  if (variant === 'poster-artisan') {
    return (
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 overflow-hidden select-none ${ink}`}
      >
        {/* Fluffy cloud + tiny ladder */}
        <svg
          viewBox="0 0 180 120"
          fill="none"
          className="absolute top-4 right-6 w-40 opacity-60"
        >
          <path
            d="M84 54 C76 54, 72 44, 80 39 C82 28, 98 26, 105 35 C116 30, 128 40, 122 50 C128 54, 124 62, 114 62 H86 C78 62, 76 54, 84 54 Z"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path d="M100 62 L94 98 M112 62 L106 98" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          <path d="M98 72 H110 M96 82 H108 M95 92 H107" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
      </div>
    );
  }

  // ProductShowcase variants: matcha, coffee, fruit-tea, pastry
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 overflow-hidden select-none ${ink}`}
    >
      {/* Top-left callout + curved arrow pointing toward upper foam / layer */}
      <div className="hidden sm:flex flex-col items-start absolute top-7 left-6 sm:left-8 max-w-[170px] z-20">
        {primaryCallout && (
          <span className="font-caveat text-xl sm:text-2xl leading-tight -rotate-3">
            {primaryCallout}
          </span>
        )}
        <svg viewBox="0 0 110 70" fill="none" className="w-24 h-14 mt-0.5 opacity-85">
          <path
            d="M14 8 C26 42, 62 52, 98 46"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <path
            d="M88 38 L100 46 L89 55"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      {/* Top-right whimsical scene doodle */}
      {variant === 'fruit-tea' && (
        <svg
          viewBox="0 0 140 120"
          fill="none"
          className="absolute top-6 right-5 sm:right-8 w-28 sm:w-32 opacity-80 z-20"
        >
          {/* Beach sunshade umbrella & picnic mat */}
          <path
            d="M36 46 C46 18, 92 18, 102 46 Z"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path d="M69 25 L56 46 M69 25 L82 46" stroke="currentColor" strokeWidth="1.4" />
          <path d="M69 46 L65 86" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          <path d="M40 86 L88 80 L106 96 L52 102 Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
          <circle cx="114" cy="24" r="9" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      )}

      {variant === 'coffee' && (
        <svg
          viewBox="0 0 140 120"
          fill="none"
          className="absolute top-6 right-5 sm:right-8 w-28 sm:w-32 opacity-80 z-20"
        >
          {/* Sleeping coffee bean + zzz */}
          <ellipse
            cx="76"
            cy="68"
            rx="22"
            ry="15"
            transform="rotate(-16 76 68)"
            stroke="currentColor"
            strokeWidth="1.8"
          />
          <path d="M60 72 C70 64, 82 64, 92 60" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M68 65 Q72 69 76 65" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          <path d="M98 38 H108 L98 48 H109" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M112 24 H120 L112 32 H121" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}

      {variant === 'matcha' && (
        <svg
          viewBox="0 0 140 120"
          fill="none"
          className="absolute top-6 right-5 sm:right-8 w-28 sm:w-32 opacity-80 z-20"
        >
          {/* Cloud & tiny ladder */}
          <path
            d="M42 52 C34 52, 30 42, 38 37 C40 25, 58 23, 66 33 C78 28, 92 38, 86 48 C92 52, 88 60, 76 60 H44 C36 60, 34 52, 42 52 Z"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <path d="M58 60 L52 100 M72 60 L66 100" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M56 71 H70 M54 82 H68 M53 93 H67" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      )}

      {variant === 'pastry' && (
        <svg
          viewBox="0 0 140 120"
          fill="none"
          className="absolute top-6 right-5 sm:right-8 w-28 sm:w-32 opacity-80 z-20"
        >
          {/* Botanical sun + wheat stem */}
          <circle cx="84" cy="40" r="13" stroke="currentColor" strokeWidth="1.7" />
          <path
            d="M84 18 V23 M84 57 V62 M62 40 H67 M101 40 H106 M69 25 L73 29 M95 51 L99 55 M99 25 L95 29 M73 51 L69 55"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <path d="M40 94 C52 76, 68 70, 90 74" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      )}

      {/* Bottom-left secondary flavor arrow */}
      <div className="hidden sm:flex flex-col items-start absolute bottom-8 left-6 sm:left-8 max-w-[180px] z-20">
        <svg viewBox="0 0 100 50" fill="none" className="w-20 h-10 mb-0.5 opacity-80">
          <path
            d="M12 40 C38 36, 68 24, 88 10"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
          <path
            d="M78 10 L89 9 L86 21"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        {secondaryCallout && (
          <span className="font-caveat text-xl leading-tight rotate-2">
            {secondaryCallout}
          </span>
        )}
      </div>

      {/* Bottom-right quote + upside-down umbrella / floral flourish */}
      <div className="absolute bottom-6 right-6 sm:right-8 flex flex-col items-end gap-1 z-20">
        {quote && (
          <span className="font-caveat text-xl sm:text-2xl -rotate-2 opacity-90">
            &ldquo;{quote}&rdquo;
          </span>
        )}
        <svg viewBox="0 0 80 42" fill="none" className="w-16 h-8 opacity-75">
          {/* Whimsical upside-down umbrella / botanical boat */}
          <path
            d="M12 16 C22 36, 58 36, 68 16 Z"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path d="M40 31 V10 C40 6, 46 6, 46 10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </div>
    </div>
  );
};
