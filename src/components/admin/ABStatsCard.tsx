import React from 'react';
import { ArrowDownRight, ArrowUpRight, FlaskConical, Scale } from 'lucide-react';
import { ABAlgorithmType, ABGroupMetrics } from '../../types';
import { formatVnd } from '../../data/dauData';
import { AB_ALGORITHM_OPTIONS } from './ABConfigPanel';

interface ABStatsCardProps {
  groupA: ABGroupMetrics;
  groupB: ABGroupMetrics;
  groupAAlgorithm: ABAlgorithmType;
  groupBAlgorithm: ABAlgorithmType;
  deltas: {
    ctrPercentDiff: number;
    conversionPercentDiff: number;
    revenuePercentDiff: number;
    summaryText: string;
  };
}

function getAlgoShortLabel(algo: ABAlgorithmType): string {
  return AB_ALGORITHM_OPTIONS.find((o) => o.value === algo)?.label || algo;
}

export const ABStatsCard: React.FC<ABStatsCardProps> = ({
  groupA,
  groupB,
  groupAAlgorithm,
  groupBAlgorithm,
  deltas,
}) => {
  const convDiff = deltas.conversionPercentDiff;
  const ctrDiff = deltas.ctrPercentDiff;
  const aLeadsConv = convDiff >= 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      {/* NHÓM A CARD — FOREST GREEN ARTISAN */}
      <div className="bg-[#F2F7F3] border border-[#C7D8CB] rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#D5E3D8] pb-3.5">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#2C4C35] text-white flex items-center justify-center shrink-0">
              <FlaskConical className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h4 className="font-display text-base sm:text-lg font-bold text-[#1D3524]">
                  Nhóm A (Thử nghiệm)
                </h4>
                <span className="px-2 py-0.5 rounded-md bg-white border border-[#C7D8CB] font-mono-num text-[11px] font-semibold text-[#2C4C35]">
                  {groupA.usersCount} user
                </span>
              </div>
              <p className="text-xs font-medium text-[#3B5943] mt-0.5">
                {getAlgoShortLabel(groupAAlgorithm)}
              </p>
            </div>
          </div>

          {convDiff !== 0 && (
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-mono-num font-bold ${
                aLeadsConv
                  ? 'bg-[#2C4C35] text-white'
                  : 'bg-[#FAF0ED] border border-[#E6C9C2] text-[#9E2A2B]'
              }`}
            >
              {aLeadsConv ? (
                <ArrowUpRight className="w-3.5 h-3.5" />
              ) : (
                <ArrowDownRight className="w-3.5 h-3.5" />
              )}
              CR {aLeadsConv ? '+' : ''}
              {convDiff.toFixed(1)}% vs B
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-white border border-[#D5E3D8] rounded-xl p-3">
            <p className="text-[11px] font-medium text-on-surface-variant">Lượt hiển thị</p>
            <p className="font-mono-num text-lg font-bold text-espresso mt-1">
              {groupA.impressions.toLocaleString('vi-VN')}
            </p>
          </div>
          <div className="bg-white border border-[#D5E3D8] rounded-xl p-3">
            <p className="text-[11px] font-medium text-on-surface-variant">CTR</p>
            <p className="font-mono-num text-lg font-bold text-[#2C4C35] mt-1">
              {groupA.ctr.toFixed(2)}%
            </p>
            <p className="text-[11px] font-mono-num text-on-surface-variant">
              {groupA.clicks} clicks
            </p>
          </div>
          <div className="bg-white border border-[#D5E3D8] rounded-xl p-3">
            <p className="text-[11px] font-medium text-on-surface-variant">Conversion Rate</p>
            <p className="font-mono-num text-lg font-bold text-[#2C4C35] mt-1">
              {groupA.conversionRate.toFixed(2)}%
            </p>
            <p className="text-[11px] font-mono-num text-on-surface-variant">
              {groupA.conversions} đơn gợi ý
            </p>
          </div>
          <div className="bg-white border border-[#D5E3D8] rounded-xl p-3">
            <p className="text-[11px] font-medium text-on-surface-variant">Doanh thu</p>
            <p className="font-mono-num text-base sm:text-lg font-bold text-espresso mt-1">
              {formatVnd(groupA.revenue)}
            </p>
          </div>
        </div>

        <p className="text-xs font-medium text-[#2C4C35]">
          {deltas.summaryText}
          {ctrDiff !== 0
            ? ` (CTR ${ctrDiff > 0 ? 'cao hơn' : 'thấp hơn'} ${Math.abs(ctrDiff).toFixed(1)}% so với Nhóm B).`
            : '.'}
        </p>
      </div>

      {/* NHÓM B CARD — WARM STONE ARTISAN */}
      <div className="bg-[#F6F4F0] border border-[#DDD6CA] rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#E5DFD3] pb-3.5">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#57534E] text-white flex items-center justify-center shrink-0">
              <Scale className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h4 className="font-display text-base sm:text-lg font-bold text-espresso">
                  Nhóm B (Đối chứng)
                </h4>
                <span className="px-2 py-0.5 rounded-md bg-white border border-[#DDD6CA] font-mono-num text-[11px] font-semibold text-[#57534E]">
                  {groupB.usersCount} user
                </span>
              </div>
              <p className="text-xs font-medium text-on-surface-variant mt-0.5">
                {getAlgoShortLabel(groupBAlgorithm)}
              </p>
            </div>
          </div>

          <span className="px-2.5 py-1 rounded-lg bg-white border border-[#DDD6CA] text-xs font-semibold text-[#57534E]">
            Nhóm chuẩn so sánh
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-white border border-[#E5DFD3] rounded-xl p-3">
            <p className="text-[11px] font-medium text-on-surface-variant">Lượt hiển thị</p>
            <p className="font-mono-num text-lg font-bold text-espresso mt-1">
              {groupB.impressions.toLocaleString('vi-VN')}
            </p>
          </div>
          <div className="bg-white border border-[#E5DFD3] rounded-xl p-3">
            <p className="text-[11px] font-medium text-on-surface-variant">CTR</p>
            <p className="font-mono-num text-lg font-bold text-[#57534E] mt-1">
              {groupB.ctr.toFixed(2)}%
            </p>
            <p className="text-[11px] font-mono-num text-on-surface-variant">
              {groupB.clicks} clicks
            </p>
          </div>
          <div className="bg-white border border-[#E5DFD3] rounded-xl p-3">
            <p className="text-[11px] font-medium text-on-surface-variant">Conversion Rate</p>
            <p className="font-mono-num text-lg font-bold text-[#57534E] mt-1">
              {groupB.conversionRate.toFixed(2)}%
            </p>
            <p className="text-[11px] font-mono-num text-on-surface-variant">
              {groupB.conversions} đơn gợi ý
            </p>
          </div>
          <div className="bg-white border border-[#E5DFD3] rounded-xl p-3">
            <p className="text-[11px] font-medium text-on-surface-variant">Doanh thu</p>
            <p className="font-mono-num text-base sm:text-lg font-bold text-espresso mt-1">
              {formatVnd(groupB.revenue)}
            </p>
          </div>
        </div>

        <p className="text-xs text-on-surface-variant">
          Đóng vai trò baseline để kiểm chứng mức tăng trưởng thực tế của chiến lược gợi ý mới.
        </p>
      </div>
    </div>
  );
};
