import React, { useEffect, useState } from 'react';
import { Loader2, Save, SlidersHorizontal, Users } from 'lucide-react';
import { ABAlgorithmType, ABTestingConfig } from '../../types';

interface ABConfigPanelProps {
  config: ABTestingConfig;
  assignmentCounts?: { A: number; B: number; control: number };
  saving: boolean;
  onSaveConfig: (payload: {
    groupAAlgorithm: ABAlgorithmType;
    groupBAlgorithm: ABAlgorithmType;
    splitRatio: number;
    reassignAll: boolean;
  }) => Promise<void> | void;
}

export const AB_ALGORITHM_OPTIONS: Array<{
  value: ABAlgorithmType;
  label: string;
  desc: string;
}> = [
  {
    value: 'hybrid',
    label: 'Hybrid (Content + Collaborative + Bestseller)',
    desc: 'Kết hợp toàn diện hành vi cộng tác, hồ sơ vị và độ phổ biến.',
  },
  {
    value: 'bestseller_only',
    label: 'Chỉ Bestseller',
    desc: 'Chỉ sắp xếp theo món bán chạy & đánh giá cao toàn quán.',
  },
  {
    value: 'content_only',
    label: 'Chỉ Content-based',
    desc: 'So khớp Cosine Similarity theo độ đậm, độ ngọt, hương vị.',
  },
  {
    value: 'collab_only',
    label: 'Chỉ Collaborative Filtering',
    desc: 'Gợi ý dựa trên lịch sử đồng mua của khách hàng tương đồng.',
  },
];

export const ABConfigPanel: React.FC<ABConfigPanelProps> = ({
  config,
  assignmentCounts,
  saving,
  onSaveConfig,
}) => {
  const [groupAAlgorithm, setGroupAAlgorithm] = useState<ABAlgorithmType>(
    config.groupAAlgorithm
  );
  const [groupBAlgorithm, setGroupBAlgorithm] = useState<ABAlgorithmType>(
    config.groupBAlgorithm
  );
  const [splitRatio, setSplitRatio] = useState<number>(config.splitRatio || 50);
  const [reassignAll, setReassignAll] = useState<boolean>(false);

  useEffect(() => {
    setGroupAAlgorithm(config.groupAAlgorithm);
    setGroupBAlgorithm(config.groupBAlgorithm);
    setSplitRatio(config.splitRatio || 50);
  }, [config]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveConfig({
      groupAAlgorithm,
      groupBAlgorithm,
      splitRatio,
      reassignAll,
    });
    setReassignAll(false);
  };

  const groupBPercent = 100 - splitRatio;

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white border border-[#E4DDD0] rounded-2xl p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EFE9DD] pb-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#F4EEE3] border border-[#E4DDD0] flex items-center justify-center shrink-0 text-[#2C4C35]">
            <SlidersHorizontal className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-display text-base sm:text-lg font-bold text-espresso">
              Cấu hình phân nhóm &amp; Chiến lược thuật toán
            </h3>
            <p className="text-xs text-on-surface-variant mt-0.5">
              Chọn chiến lược gợi ý riêng cho Nhóm A và Nhóm B, điều chỉnh tỷ lệ chia lưu lượng người dùng.
            </p>
          </div>
        </div>

        {assignmentCounts && (
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono-num">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#F2F7F3] border border-[#C7D8CB] text-[#2C4C35] font-semibold">
              <Users className="w-3.5 h-3.5" />
              Nhóm A: {assignmentCounts.A}
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#F6F4F0] border border-[#DDD6CA] text-[#57534E] font-semibold">
              Nhóm B: {assignmentCounts.B}
            </span>
            <span className="inline-flex items-center px-2.5 py-1.5 rounded-lg bg-[#FAF7F2] border border-[#E4DDD0] text-on-surface-variant">
              Control: {assignmentCounts.control}
            </span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Group A Selector */}
        <div className="p-4 rounded-xl bg-[#F2F7F3] border border-[#C7D8CB] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="ab-group-a-algo"
              className="text-xs font-bold uppercase tracking-wider text-[#2C4C35]"
            >
              Thuật toán Nhóm A (Thử nghiệm)
            </label>
            <span className="font-mono-num text-xs font-bold text-[#2C4C35]">
              {splitRatio}% lưu lượng
            </span>
          </div>
          <select
            id="ab-group-a-algo"
            value={groupAAlgorithm}
            onChange={(e) => setGroupAAlgorithm(e.target.value as ABAlgorithmType)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#C7D8CB] text-xs sm:text-sm font-semibold text-espresso focus:outline-none focus:border-[#2C4C35] cursor-pointer"
          >
            {AB_ALGORITHM_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <p className="text-[11px] text-[#3B5943]">
            {AB_ALGORITHM_OPTIONS.find((o) => o.value === groupAAlgorithm)?.desc}
          </p>
        </div>

        {/* Group B Selector */}
        <div className="p-4 rounded-xl bg-[#F6F4F0] border border-[#DDD6CA] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="ab-group-b-algo"
              className="text-xs font-bold uppercase tracking-wider text-[#57534E]"
            >
              Thuật toán Nhóm B (Đối chứng)
            </label>
            <span className="font-mono-num text-xs font-bold text-[#57534E]">
              {groupBPercent}% lưu lượng
            </span>
          </div>
          <select
            id="ab-group-b-algo"
            value={groupBAlgorithm}
            onChange={(e) => setGroupBAlgorithm(e.target.value as ABAlgorithmType)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#D4CEC2] text-xs sm:text-sm font-semibold text-espresso focus:outline-none focus:border-[#57534E] cursor-pointer"
          >
            {AB_ALGORITHM_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <p className="text-[11px] text-on-surface-variant">
            {AB_ALGORITHM_OPTIONS.find((o) => o.value === groupBAlgorithm)?.desc}
          </p>
        </div>
      </div>

      {/* Split Ratio Slider + Save Action */}
      <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#EFE9DD] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="ab-split-ratio"
            className="text-xs font-semibold text-espresso"
          >
            Tỷ lệ chia lưu lượng (Traffic Split Ratio)
          </label>
          <span className="font-mono-num text-xs font-bold text-espresso">
            Nhóm A {splitRatio}% — Nhóm B {groupBPercent}%
          </span>
        </div>

        <input
          id="ab-split-ratio"
          type="range"
          min={10}
          max={90}
          step={5}
          value={splitRatio}
          onChange={(e) => setSplitRatio(Number(e.target.value))}
          className="w-full accent-[#2C4C35] cursor-pointer"
        />

        <div className="h-2.5 w-full rounded-lg overflow-hidden bg-[#E5DEC9] flex">
          <div
            className="h-full bg-[#2C4C35] transition-all duration-300"
            style={{ width: `${splitRatio}%` }}
          />
          <div
            className="h-full bg-[#78716C] transition-all duration-300"
            style={{ width: `${groupBPercent}%` }}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <label className="inline-flex items-center gap-2 text-xs text-espresso cursor-pointer select-none">
            <input
              type="checkbox"
              checked={reassignAll}
              onChange={(e) => setReassignAll(e.target.checked)}
              className="w-4 h-4 rounded accent-[#2C4C35] cursor-pointer"
            />
            <span>Chia lại ngẫu nhiên toàn bộ người dùng hiện tại theo tỷ lệ mới</span>
          </label>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[42px] rounded-xl bg-[#2C4C35] hover:bg-[#1f3726] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            {saving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            <span>Lưu cấu hình</span>
          </button>
        </div>
      </div>
    </form>
  );
};
