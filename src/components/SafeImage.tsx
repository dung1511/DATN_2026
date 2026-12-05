import React, { useEffect, useRef, useState } from 'react';

interface SafeImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  fallbackLabel?: string;
}

export const SafeImage: React.FC<SafeImageProps> = ({
  src,
  alt,
  className = '',
  fallbackLabel,
  onLoad,
  onError,
  ...rest
}) => {
  const [hasError, setHasError] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const [emblemError, setEmblemError] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    setHasError(false);
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setIsLoaded(true);
    } else {
      setIsLoaded(false);
    }
  }, [src]);

  if (hasError || !src) {
    return (
      <div
        className={`flex flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-[#F7F3EA] via-[#EFE8DA] to-[#E5DBC8] text-[#2C4C35] p-3 text-center select-none ${className}`}
        role="img"
        aria-label={alt || fallbackLabel || 'DAU Tea'}
      >
        {!emblemError ? (
          <img
            src="/images/dau-tea-emblem.jpg"
            alt=""
            aria-hidden="true"
            onError={() => setEmblemError(true)}
            className="w-12 h-12 max-w-[55%] max-h-[55%] rounded-full object-cover shadow-xs ring-1 ring-[#C78B4E]/40 shrink-0"
          />
        ) : (
          <div className="w-11 h-11 rounded-full border border-[#C78B4E]/50 bg-[#FAF6EE] flex items-center justify-center font-display font-bold text-xs tracking-wider text-[#3D281E] shrink-0">
            DAU
          </div>
        )}
        {(fallbackLabel || alt) && (
          <span className="mt-2 font-display text-[11px] font-semibold text-[#3D281E]/85 line-clamp-2 leading-tight px-1">
            {fallbackLabel || alt}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      ref={imgRef}
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onLoad={(e) => {
        setIsLoaded(true);
        onLoad?.(e);
      }}
      onError={(e) => {
        setHasError(true);
        setIsLoaded(true);
        onError?.(e);
      }}
      className={`${className} ${
        !isLoaded ? 'animate-pulse bg-[#EAE3D5]' : ''
      }`}
      {...rest}
    />
  );
};
