import React from 'react';
import { motion } from 'motion/react';
import { Order, OrderStatus } from '../types';
import {
  ensureOrderTimeline,
  formatTimelineTime,
  isTerminalOrderStatus,
  ORDER_STATUS_META,
  ORDER_WORKFLOW_STEPS,
} from '../utils/orderStatus';

export interface OrderTimelineProps {
  order: Order;
  compact?: boolean;
}

export const OrderTimeline: React.FC<OrderTimelineProps> = ({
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

  const progressPercent = isCancelled
    ? 0
    : isCompleted
    ? 100
    : Math.max(8, Math.round(((currentStepIndex + 0.5) / ORDER_WORKFLOW_STEPS.length) * 100));

  return (
    <div className="space-y-6">
      {isCancelled ? (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          className="p-4 rounded-2xl bg-[#FDECEC] border border-[#F5B5B0] text-[#8C1D18] space-y-1.5"
        >
          <div className="flex items-center gap-2 font-bold text-sm">
            <span className="material-symbols-outlined text-[20px]">cancel</span>
            <span>Đơn hàng đã bị hủy</span>
          </div>
          <p className="text-xs leading-relaxed">
            {order.cancelReason
              ? `Lý do: ${order.cancelReason}`
              : 'Đơn hàng đã được hủy theo yêu cầu hoặc tình trạng phục vụ tại quán.'}
          </p>
        </motion.div>
      ) : (
        <div className="rounded-2xl bg-[#FAF7F2] border border-[#EAE2D3] p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-espresso flex items-center gap-1.5">
              {order.status === 'delivering' ? (
                <motion.span
                  aria-hidden="true"
                  animate={{ x: [0, 5, 0] }}
                  transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
                  className="inline-block"
                >
                  🛵
                </motion.span>
              ) : (
                <span aria-hidden="true">
                  {ORDER_WORKFLOW_STEPS[Math.max(0, currentStepIndex)]?.emoji || '⏳'}
                </span>
              )}
              <span>
                {isCompleted
                  ? 'Đơn hàng đã hoàn tất'
                  : `Bước ${Math.max(1, currentStepIndex + 1)}/${ORDER_WORKFLOW_STEPS.length}: ${currentMeta.label}`}
              </span>
            </span>
            <span className="font-mono-num font-bold text-[#2C4C35]">
              {progressPercent}%
            </span>
          </div>
          <div className="h-2 rounded-full bg-[#E6DEC9] overflow-hidden">
            <motion.div
              className="h-full rounded-full bg-gradient-to-r from-[#2C4C35] to-[#00b14f]"
              initial={{ width: 0 }}
              animate={{ width: `${progressPercent}%` }}
              transition={{ duration: 0.6, ease: 'easeOut' }}
            />
          </div>
        </div>
      )}

      {/* 7 bước tiến trình dọc */}
      <div className={compact ? 'space-y-2.5' : 'space-y-3.5'}>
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
          const isActiveDelivering = isCurrent && step.status === 'delivering';

          return (
            <motion.div
              key={step.status}
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.25, delay: idx * 0.03 }}
              className={`relative flex items-start gap-3.5 rounded-2xl transition-colors ${
                isCurrent
                  ? 'bg-[#F2F9F4] border border-[#7FA882]/50 px-3 py-2.5 -mx-3'
                  : ''
              }`}
            >
              {/* Vertical connector */}
              {idx < ORDER_WORKFLOW_STEPS.length - 1 && (
                <span
                  aria-hidden="true"
                  className={`absolute ${
                    isCurrent ? 'left-[29px] top-12 bottom-[-16px]' : 'left-[17px] top-9 bottom-[-14px]'
                  } w-0.5 bg-[#E4DDD0] overflow-hidden`}
                >
                  {(isDone || isReachedDuringCancel) && (
                    <motion.span
                      initial={{ scaleY: 0 }}
                      animate={{ scaleY: 1 }}
                      transition={{ duration: 0.45, ease: 'easeOut' }}
                      style={{ transformOrigin: 'top' }}
                      className="block w-full h-full bg-[#2C4C35]"
                    />
                  )}
                </span>
              )}

              {/* Step icon node */}
              <div className="relative shrink-0">
                {isCurrent && (
                  <motion.span
                    aria-hidden="true"
                    animate={{ scale: [1, 1.38, 1], opacity: [0.55, 0, 0.55] }}
                    transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
                    className="absolute inset-0 rounded-full bg-[#00b14f]/35"
                  />
                )}
                <div
                  className={`relative z-10 w-9 h-9 rounded-full flex items-center justify-center border transition-all ${
                    isDone || isReachedDuringCancel
                      ? 'bg-[#2C4C35] border-[#2C4C35] text-[#FAF6EE] shadow-xs'
                      : isCurrent
                      ? 'bg-[#00b14f] border-[#00b14f] text-white ring-4 ring-[#00b14f]/20 shadow-sm'
                      : 'bg-[#FAF7F2] border-[#DFD7C8] text-[#857C71]'
                  }`}
                >
                  {isActiveDelivering ? (
                    <motion.span
                      animate={{ x: [-2, 2, -2] }}
                      transition={{ duration: 1.1, repeat: Infinity, ease: 'easeInOut' }}
                      className="material-symbols-outlined text-[18px]"
                    >
                      {step.materialIcon}
                    </motion.span>
                  ) : (
                    <span className="material-symbols-outlined text-[18px]">
                      {isDone ? 'check' : step.materialIcon}
                    </span>
                  )}
                </div>
              </div>

              {/* Step content */}
              <div
                className={`flex-1 pb-1 ${
                  compact ? 'pt-0.5' : 'pt-1'
                } min-w-0`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p
                    className={`text-sm font-semibold flex items-center gap-1.5 ${
                      isCurrent
                        ? 'text-[#1b5e36]'
                        : isDone || isReachedDuringCancel
                        ? 'text-espresso'
                        : 'text-on-surface-variant'
                    }`}
                  >
                    <span aria-hidden="true">{step.emoji}</span>
                    <span>{step.label}</span>
                    {isCurrent && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-[#00b14f]/15 text-[#147a41]">
                        Hiện tại
                      </span>
                    )}
                  </p>
                  {matchedEntry?.time && (
                    <span className="font-mono-num text-[11px] font-medium text-on-surface-variant bg-[#FAF7F2] px-2 py-0.5 rounded-md border border-[#EFE9DD]">
                      {formatTimelineTime(matchedEntry.time)}
                    </span>
                  )}
                </div>

                {isCurrent && (
                  <p className="text-xs font-medium text-[#1e6b38] mt-1 leading-relaxed">
                    {matchedEntry?.message || 'Đang thực hiện ở bước này...'}
                  </p>
                )}
                {!isCurrent && matchedEntry?.message && (
                  <p className="text-xs text-on-surface-variant mt-0.5 leading-relaxed">
                    {matchedEntry.message}
                  </p>
                )}
                {matchedEntry?.staffName && (
                  <p className="text-[11px] text-on-surface-variant/85 mt-0.5">
                    Phụ trách: <span className="font-semibold">{matchedEntry.staffName}</span>
                  </p>
                )}
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Nhật ký chi tiết từ order.timeline */}
      <div className="pt-4 border-t border-[#E4DDD0] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-bold uppercase tracking-wide text-on-surface-variant">
            Lịch sử cập nhật chi tiết
          </h4>
          {!isTerminalOrderStatus(order.status) && (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#1e6b38]">
              <span className="w-2 h-2 rounded-full bg-[#00b14f] animate-ping" />
              Tự động cập nhật mỗi 3 giây
            </span>
          )}
        </div>

        <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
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
