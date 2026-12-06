import React from 'react';
import { Order, OrderStatus } from '../types';
import { formatVnd } from '../data/dauData';
import {
  isTerminalOrderStatus,
  ORDER_STATUS_META,
  STAFF_NEXT_ACTION_MAP,
} from '../utils/orderStatus';

interface StaffOrderCardProps {
  order: Order & { violationReported?: boolean };
  now?: number;
  isUpdating?: boolean;
  onAdvanceStatus: (orderId: string, nextStatus: OrderStatus) => void;
  onRequestCancel: (order: Order) => void;
  onReportViolation?: (order: Order) => void;
}

export const StaffOrderCard: React.FC<StaffOrderCardProps> = ({
  order,
  now = Date.now(),
  isUpdating = false,
  onAdvanceStatus,
  onRequestCancel,
  onReportViolation,
}) => {
  const shortOrderCode = order.id.replace(/^#/, '').slice(-6);
  const statusMeta = ORDER_STATUS_META[order.status] || ORDER_STATUS_META.pending;
  const nextAction = STAFF_NEXT_ACTION_MAP[order.status];
  const isTerminal = isTerminalOrderStatus(order.status);
  const canReportViolation =
    (order.status === 'cancelled' || order.status === 'arrived') &&
    Boolean(onReportViolation);
  const stageStartedAt = [...(order.timeline || [])]
    .reverse()
    .find((entry) => entry.status === order.status && !entry.systemAlert)?.time;
  const stageStartedAtMs = stageStartedAt ? Date.parse(stageStartedAt) : Number.NaN;
  const elapsedMinutes = Number.isFinite(stageStartedAtMs)
    ? Math.max(0, Math.floor((now - stageStartedAtMs) / 60000))
    : null;

  return (
    <article className={`bg-white border rounded-2xl p-5 flex flex-col justify-between gap-4 transition-shadow hover:shadow-sm ${
      order.isDelayed
        ? 'border-[#D92D20] ring-2 ring-[#FEE4E2]'
        : 'border-[#E4DDD0]'
    }`}>
      <div className="space-y-3.5">
        {/* Header: Mã đơn rút gọn + Trạng thái */}
        <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#EFE9DD]">
          <div>
            <p className="font-mono-num text-lg font-bold text-espresso tracking-tight">
              #{shortOrderCode}
            </p>
            <p className="font-mono-num text-xs text-on-surface-variant mt-0.5">
              {order.date} · {order.paymentMethod}
            </p>
          </div>
          <span
            className={`px-2.5 py-1 rounded-lg border text-xs font-semibold whitespace-nowrap ${statusMeta.badgeClass}`}
          >
            {statusMeta.label}
          </span>
        </div>

        {elapsedMinutes !== null && !isTerminal && (
          <div className={`rounded-xl border px-3 py-2 text-xs font-bold ${
            order.isDelayed
              ? 'border-[#F5B5B0] bg-[#FDECEC] text-[#B42318]'
              : 'border-[#EFE9DD] bg-[#FAF7F2] text-on-surface-variant'
          }`}>
            {order.isDelayed ? 'ĐANG TRỄ · ' : ''}
            Đã ở trạng thái này {elapsedMinutes} phút
          </div>
        )}

        {order.cancelReason && (
          <div className="rounded-xl border border-[#F5B5B0] bg-[#FDECEC] px-3 py-2 text-xs text-[#B42318]">
            <strong>Lý do hủy:</strong> {order.cancelReason}
          </div>
        )}

        {/* Thông tin khách hàng & địa chỉ */}
        <div className="p-3 rounded-xl bg-[#FAF7F2] border border-[#EFE9DD] space-y-1 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-espresso truncate">
              {order.recipientName}
            </span>
            <span className="font-mono-num font-semibold text-primary shrink-0">
              {order.recipientPhone}
            </span>
          </div>
          <p className="text-on-surface-variant leading-relaxed">
            {order.deliveryAddress}
          </p>
          {order.deliverySpeedNote && (
            <p className="text-[11px] font-medium text-[#9A5B00]">
              {order.deliverySpeedNote}
            </p>
          )}
          {order.staffName && (
            <p className="text-[11px] text-[#2C4C35] font-medium">
              Nhân viên phụ trách: {order.staffName}
            </p>
          )}
        </div>

        {/* Danh sách món */}
        <div className="space-y-2">
          <p className="text-xs font-semibold text-on-surface-variant">
            Chi tiết món ({order.items.reduce((s, it) => s + it.quantity, 0)} phần)
          </p>
          <ul className="divide-y divide-[#F4EEE3] text-xs">
            {order.items.map((item, idx) => (
              <li
                key={`${order.id}-${item.productId}-${idx}`}
                className="py-2 first:pt-0 last:pb-0 flex items-start justify-between gap-2"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-espresso">
                    {item.name}{' '}
                    <span className="font-mono-num text-primary">×{item.quantity}</span>
                  </p>
                  <p className="text-[11px] text-on-surface-variant mt-0.5">
                    {item.optionsSummary}
                  </p>
                </div>
                <span className="font-mono-num font-semibold text-espresso shrink-0">
                  {formatVnd(item.unitPrice * item.quantity)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Tổng tiền + Nút hành động */}
      <div className="pt-3 border-t border-[#EFE9DD] space-y-3">
        <div className="flex items-center justify-between text-sm">
          <span className="text-xs font-medium text-on-surface-variant">
            Tổng thanh toán
          </span>
          <span className="font-mono-num font-bold text-base text-espresso">
            {formatVnd(order.total)}
          </span>
        </div>

        {!isTerminal && (
          <div className="flex items-center gap-2">
            {nextAction && (
              <button
                type="button"
                disabled={isUpdating}
                onClick={() => onAdvanceStatus(order.id, nextAction.nextStatus)}
                className={`flex-1 min-h-[44px] px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer disabled:opacity-55 whitespace-nowrap ${nextAction.buttonClass}`}
              >
                {isUpdating ? 'Đang cập nhật...' : nextAction.buttonLabel}
              </button>
            )}
            <button
              type="button"
              disabled={isUpdating}
              onClick={() => onRequestCancel(order)}
              className="min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#F5B5B0] bg-[#FDECEC] hover:bg-[#fbd7d5] text-[#B42318] text-xs font-bold transition-colors cursor-pointer disabled:opacity-55 whitespace-nowrap shrink-0"
            >
              ❌ Hủy đơn
            </button>
          </div>
        )}

        {canReportViolation && (
          <div>
            {order.violationReported ? (
              <div className="w-full min-h-[40px] px-3.5 py-2 rounded-xl border border-[#E4DDD0] bg-[#FAF7F2] text-xs font-semibold text-on-surface-variant flex items-center justify-center gap-1.5">
                <span className="material-symbols-outlined text-[16px] text-[#2C4C35]">
                  verified_user
                </span>
                <span>Đã báo cáo vi phạm cho đơn này</span>
              </div>
            ) : (
              <button
                type="button"
                disabled={isUpdating}
                onClick={() => onReportViolation?.(order)}
                className="w-full min-h-[40px] px-3.5 py-2 rounded-xl border border-[#F5C57B] bg-[#FFF8EB] hover:bg-[#FEECC8] text-[#8A5100] text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <span className="material-symbols-outlined text-[16px]">flag</span>
                <span>Báo cáo vi phạm</span>
              </button>
            )}
          </div>
        )}
      </div>
    </article>
  );
};
