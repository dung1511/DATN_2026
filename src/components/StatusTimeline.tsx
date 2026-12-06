import React from 'react';
import { Order, OrderStatus } from '../types';
import {
  ensureOrderTimeline,
  formatTimelineTime,
  isTerminalOrderStatus,
  ORDER_STATUS_META,
  ORDER_WORKFLOW_STEPS,
} from '../utils/orderStatus';

interface StatusTimelineProps {
  order: Order;
  compact?: boolean;
}

export const StatusTimeline: React.FC<StatusTimelineProps> = ({
  order,
  compact = false,
}) => {
  const timeline = ensureOrderTimeline(order);
  const currentMeta = ORDER_STATUS_META[order.status] || ORDER_STATUS_META.pending;
  const currentStepIndex = currentMeta.stepIndex;
  const isCancelled = order.status === 'cancelled';
  const isCompleted = order.status === 'completed' || order.status === 'delivered';

  // Tìm thời điểm đạt từng bước trong timeline
  const entryByStatus = new Map<
    OrderStatus,
    { time: string; message: string; staffName?: string }
  >();
  for (const entry of timeline) {
    if (!entry.systemAlert) entryByStatus.set(entry.status, entry);
  }

  return (
    <div className="space-y-6">
      {isCancelled && (
        <div className="p-4 rounded-2xl bg-[#FDECEC] border border-[#F5B5B0] text-[#8C1D18] space-y-1">
          <div className="flex items-center gap-2 font-bold text-sm">
            <span className="material-symbols-outlined text-[20px]">cancel</span>
            <span>Đơn hàng đã bị hủy</span>
          </div>
          <p className="text-xs leading-relaxed">
            {order.cancelReason
              ? `Lý do: ${order.cancelReason}`
              : 'Đơn hàng đã được hủy theo yêu cầu hoặc tình trạng phục vụ tại quán.'}
          </p>
        </div>
      )}

      {/* 7 bước tiến trình dọc */}
      <div className={compact ? 'space-y-2.5' : 'space-y-3'}>
        {ORDER_WORKFLOW_STEPS.map((step, idx) => {
          const matchedEntry =
            entryByStatus.get(step.status) ||
            (step.status === 'completed' ? entryByStatus.get('delivered') : undefined);

          const isDone =
            !isCancelled &&
            (isCompleted ? idx <= 6 : idx < currentStepIndex);
          const isCurrent =
            !isCancelled && !isCompleted && idx === currentStepIndex;
          const isReachedDuringCancel = isCancelled && Boolean(matchedEntry);

          return (
            <div key={step.status} className="relative flex items-start gap-3.5">
              {/* Vertical connector */}
              {idx < ORDER_WORKFLOW_STEPS.length - 1 && (
                <span
                  aria-hidden="true"
                  className={`absolute left-[17px] top-9 bottom-[-12px] w-0.5 ${
                    isDone || isReachedDuringCancel
                      ? 'bg-[#2C4C35]'
                      : 'bg-[#E4DDD0]'
                  }`}
                />
              )}

              {/* Step icon node */}
              <div
                className={`relative z-10 w-9 h-9 rounded-full flex items-center justify-center shrink-0 border transition-all ${
                  isDone || isReachedDuringCancel
                    ? 'bg-[#2C4C35] border-[#2C4C35] text-[#FAF6EE]'
                    : isCurrent
                    ? 'bg-[#E8EFE5] border-[#2C4C35] text-[#2C4C35] ring-4 ring-[#7FA882]/30 animate-pulse'
                    : 'bg-[#FAF7F2] border-[#DFD7C8] text-[#857C71]'
                }`}
              >
                <span className="material-symbols-outlined text-[18px]">
                  {isDone ? 'check' : step.materialIcon}
                </span>
              </div>

              {/* Step content */}
              <div
                className={`flex-1 pb-2 ${
                  compact ? 'pt-0.5' : 'pt-1'
                } min-w-0`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p
                    className={`text-sm font-semibold ${
                      isDone || isCurrent || isReachedDuringCancel
                        ? 'text-espresso'
                        : 'text-on-surface-variant'
                    }`}
                  >
                    <span className="mr-1.5" aria-hidden="true">
                      {step.emoji}
                    </span>
                    {step.label}
                  </p>
                  {matchedEntry?.time && (
                    <span className="font-mono-num text-[11px] text-on-surface-variant">
                      {formatTimelineTime(matchedEntry.time)}
                    </span>
                  )}
                </div>

                {isCurrent && (
                  <p className="text-xs font-medium text-[#2C4C35] mt-0.5">
                    {matchedEntry?.message || 'Đang thực hiện ở bước này...'}
                  </p>
                )}
                {!isCurrent && matchedEntry?.message && (
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    {matchedEntry.message}
                  </p>
                )}
                {matchedEntry?.staffName && (
                  <p className="text-[11px] text-on-surface-variant/85 mt-0.5">
                    Phụ trách: {matchedEntry.staffName}
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Nhật ký chi tiết từ order.timeline */}
      <div className="pt-4 border-t border-[#E4DDD0] space-y-2.5">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold uppercase tracking-wide text-on-surface-variant">
            Lịch sử cập nhật chi tiết
          </h4>
          {!isTerminalOrderStatus(order.status) && (
            <span className="text-[11px] font-medium text-[#2C4C35]">
              Tự động làm mới theo thời gian thực
            </span>
          )}
        </div>

        <div className="space-y-2">
          {[...timeline].reverse().map((entry, idx) => {
            const meta = ORDER_STATUS_META[entry.status] || ORDER_STATUS_META.pending;
            return (
              <div
                key={`${entry.status}-${entry.time}-${idx}`}
                className="flex flex-wrap items-start justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#FAF7F2] border border-[#EFE9DD] text-xs"
              >
                <div className="space-y-0.5 min-w-0 flex-1">
                  <p className="font-semibold text-espresso">
                    {meta.label}
                    {entry.staffName ? ` · ${entry.staffName}` : ''}
                  </p>
                  <p className="text-on-surface-variant">{entry.message}</p>
                </div>
                <span className="font-mono-num text-[11px] text-on-surface-variant shrink-0">
                  {formatTimelineTime(entry.time)}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
