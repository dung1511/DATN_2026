import React, { useEffect, useRef, useState } from 'react';
import { Check, Loader2, Milk, SlidersHorizontal } from 'lucide-react';
import { MilkPreference, TastePreferences } from '../../types';

interface PreferencePanelProps {
  preferences: TastePreferences;
  isSyncing?: boolean;
  isSignedIn: boolean;
  onDebouncedChange: (
    nextPreferences: TastePreferences,
    changedField?: keyof TastePreferences
  ) => void | Promise<void>;
}

const STRENGTH_LABELS: Record<number, string> = {
  1: 'Không / Rất nhẹ',
  2: 'Nhẹ nhàng',
  3: 'Vừa phải',
  4: 'Đậm đà',
  5: 'Rất đậm vị',
};

const SWEETNESS_LABELS: Record<number, string> = {
  1: 'Không / Rất ít đường',
  2: 'Ít ngọt thanh',
  3: 'Ngọt vừa vặn',
  4: 'Ngọt dịu rõ',
  5: 'Ngọt đậm',
};

const SOURNESS_LABELS: Record<number, string> = {
  1: 'Không chua',
  2: 'Thoang thoảng',
  3: 'Chua thanh nhẹ',
  4: 'Chua mát rõ',
  5: 'Chua tươi sảng khoái',
};

const MILK_OPTIONS: Array<{ value: MilkPreference; label: string; desc: string }> = [
  { value: 'dairy', label: 'Sữa tươi', desc: 'Béo ngậy truyền thống' },
  { value: 'plant', label: 'Sữa hạt', desc: 'Yến mạch / Hạnh nhân' },
  { value: 'none', label: 'Không sữa', desc: 'Nguyên bản thanh nhẹ' },
];

export const PreferencePanel: React.FC<PreferencePanelProps> = ({
  preferences,
  isSyncing = false,
  isSignedIn,
  onDebouncedChange,
}) => {
  const [localPrefs, setLocalPrefs] = useState<TastePreferences>(preferences);
  const [status, setStatus] = useState<'idle' | 'waiting' | 'saved' | 'error'>('idle');
  const isDirtyRef = useRef(false);
  const lastChangedFieldRef = useRef<keyof TastePreferences | undefined>(undefined);
  const onDebouncedChangeRef = useRef(onDebouncedChange);
  onDebouncedChangeRef.current = onDebouncedChange;

  useEffect(() => {
    if (!isDirtyRef.current) {
      setLocalPrefs(preferences);
    }
  }, [preferences]);

  useEffect(() => {
    if (!isDirtyRef.current) return;
    setStatus('waiting');
    const timer = window.setTimeout(() => {
      isDirtyRef.current = false;
      Promise.resolve(onDebouncedChangeRef.current(localPrefs, lastChangedFieldRef.current))
        .then(() => setStatus('saved'))
        .catch(() => setStatus('error'));
    }, 500);
    return () => {
      window.clearTimeout(timer);
    };
  }, [localPrefs]);

  useEffect(() => {
    if (status !== 'saved' || isSyncing) return;
    const hideTimer = window.setTimeout(() => setStatus('idle'), 2200);
    return () => window.clearTimeout(hideTimer);
  }, [status, isSyncing]);

  const updateField = <K extends keyof TastePreferences>(
    key: K,
    value: TastePreferences[K]
  ) => {
    isDirtyRef.current = true;
    lastChangedFieldRef.current = key;
    setLocalPrefs((prev) => ({ ...prev, [key]: value }));
  };

  return (
    <section
      aria-label="Tinh chỉnh gu thưởng thức"
      className="rounded-3xl bg-[#f5efe4] border border-[#2c4c35]/15 p-5 sm:p-7 shadow-[0_8px_28px_rgba(25,19,16,0.04)]"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-5 border-b border-outline-variant/45">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[#2c4c35]/10 text-[#2c4c35] flex items-center justify-center shrink-0 mt-0.5">
            <SlidersHorizontal className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-espresso">
              Bảng khẩu vị cá nhân
            </h2>
            <p className="text-sm text-on-surface-variant mt-0.5">
              Kéo để xem gợi ý thay đổi ngay lập tức
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs font-medium min-h-[28px]">
          {(status === 'waiting' || isSyncing) && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#2c4c35]/10 text-[#2c4c35]">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Đang cập nhật gợi ý...
            </span>
          )}
          {status === 'saved' && !isSyncing && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#2c4c35] text-[#faf6ee]">
              <Check className="w-3.5 h-3.5" />
              {isSignedIn ? 'Đã lưu khẩu vị' : 'Gu dùng thử đã cập nhật'}
            </span>
          )}
          {status === 'error' && !isSyncing && (
            <span role="alert" className="text-xs font-medium text-red-700">
              Không thể lưu khẩu vị. Vui lòng thử lại.
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-5 items-start">
        <div className="lg:col-span-8 grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* Slider 1: Độ đậm */}
          <div className="rounded-2xl bg-[#faf6ee] border border-outline-variant/45 p-4">
            <div className="flex items-center justify-between gap-2 mb-2">
              <label
                htmlFor="pref-strength"
                className="text-sm font-semibold text-espresso"
              >
                Độ đậm
              </label>
              <span className="font-mono-num text-xs font-bold text-[#2c4c35] bg-[#2c4c35]/10 px-2 py-0.5 rounded-md">
                {localPrefs.caffeineStrength}/5
              </span>
            </div>
            <input
              id="pref-strength"
              type="range"
              min={1}
              max={5}
              step={1}
              value={localPrefs.caffeineStrength}
              onChange={(e) =>
                updateField(
                  'caffeineStrength',
                  Number(e.target.value) as 1 | 2 | 3 | 4 | 5
                )
              }
              className="w-full accent-[#2c4c35] cursor-pointer h-2 bg-[#e5dccf] rounded-lg"
            />
            <div className="flex items-center justify-between text-[11px] text-on-surface-variant mt-2">
              <span>1</span>
              <span className="font-medium text-espresso/85">
                {STRENGTH_LABELS[localPrefs.caffeineStrength]}
              </span>
              <span>5</span>
            </div>
          </div>

          {/* Slider 2: Độ ngọt */}
          <div className="rounded-2xl bg-[#faf6ee] border border-outline-variant/45 p-4">
            <div className="flex items-center justify-between gap-2 mb-2">
              <label
                htmlFor="pref-sweetness"
                className="text-sm font-semibold text-espresso"
              >
                Độ ngọt
              </label>
              <span className="font-mono-num text-xs font-bold text-[#2c4c35] bg-[#2c4c35]/10 px-2 py-0.5 rounded-md">
                {localPrefs.sweetness}/5
              </span>
            </div>
            <input
              id="pref-sweetness"
              type="range"
              min={1}
              max={5}
              step={1}
              value={localPrefs.sweetness}
              onChange={(e) =>
                updateField(
                  'sweetness',
                  Number(e.target.value) as 1 | 2 | 3 | 4 | 5
                )
              }
              className="w-full accent-[#2c4c35] cursor-pointer h-2 bg-[#e5dccf] rounded-lg"
            />
            <div className="flex items-center justify-between text-[11px] text-on-surface-variant mt-2">
              <span>1</span>
              <span className="font-medium text-espresso/85">
                {SWEETNESS_LABELS[localPrefs.sweetness]}
              </span>
              <span>5</span>
            </div>
          </div>

          {/* Slider 3: Độ chua */}
          <div className="rounded-2xl bg-[#faf6ee] border border-outline-variant/45 p-4">
            <div className="flex items-center justify-between gap-2 mb-2">
              <label
                htmlFor="pref-sourness"
                className="text-sm font-semibold text-espresso"
              >
                Độ chua
              </label>
              <span className="font-mono-num text-xs font-bold text-[#2c4c35] bg-[#2c4c35]/10 px-2 py-0.5 rounded-md">
                {localPrefs.sourness}/5
              </span>
            </div>
            <input
              id="pref-sourness"
              type="range"
              min={1}
              max={5}
              step={1}
              value={localPrefs.sourness}
              onChange={(e) =>
                updateField(
                  'sourness',
                  Number(e.target.value) as 1 | 2 | 3 | 4 | 5
                )
              }
              className="w-full accent-[#2c4c35] cursor-pointer h-2 bg-[#e5dccf] rounded-lg"
            />
            <div className="flex items-center justify-between text-[11px] text-on-surface-variant mt-2">
              <span>1</span>
              <span className="font-medium text-espresso/85">
                {SOURNESS_LABELS[localPrefs.sourness]}
              </span>
              <span>5</span>
            </div>
          </div>
        </div>

        {/* Milk Type Selector */}
        <div className="lg:col-span-4 rounded-2xl bg-[#faf6ee] border border-outline-variant/45 p-4">
          <div className="flex items-center gap-2 mb-3">
            <Milk className="w-4 h-4 text-[#2c4c35]" />
            <span className="text-sm font-semibold text-espresso">Loại sữa ưa thích</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {MILK_OPTIONS.map((opt) => {
              const selected = localPrefs.milkType === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => updateField('milkType', opt.value)}
                  className={`min-h-[44px] px-2.5 py-2 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-center ${
                    selected
                      ? 'bg-[#2c4c35] text-[#faf6ee] border-[#2c4c35] shadow-sm'
                      : 'bg-[#f5efe4]/60 text-espresso border-outline-variant/50 hover:border-[#2c4c35]/40'
                  }`}
                >
                  <span className="text-xs font-semibold leading-tight flex items-center justify-between gap-1">
                    {opt.label}
                    {selected && <Check className="w-3 h-3 shrink-0" />}
                  </span>
                  <span
                    className={`text-[10px] mt-0.5 leading-tight line-clamp-1 ${
                      selected ? 'text-[#faf6ee]/80' : 'text-on-surface-variant'
                    }`}
                  >
                    {opt.desc}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};
