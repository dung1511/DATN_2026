import React, { useState } from 'react';
import { Order } from '../types';

interface OrderInfoCardProps {
  order: Order;
  isGuestView?: boolean;
  trackingShareUrl?: string | null;
}

export const OrderInfoCard: React.FC<OrderInfoCardProps> = ({
  order,
  isGuestView = false,
  trackingShareUrl = null,
}) => {
  const [copiedLink, setCopiedLink] = useState(false);

  const handleCopyTrackingUrl = async () => {
    if (!trackingShareUrl) return;
    try {
      await navigator.clipboard.writeText(trackingShareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      setCopiedLink(false);
    }
  };

  return (
    <div className="p-4 sm:p-5 rounded-2xl bg-[#FAF7F2] border border-[#EFE9DD] space-y-3 text-xs">
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-1 min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wide text-on-surface-variant">
            Thông tin nhận hàng
          </p>
          <p className="font-bold text-espresso text-sm break-words">
            {order.recipientName} ·{' '}
            <span className="font-mono-num text-[#2C4C35]">{order.recipientPhone}</span>
          </p>
        </div>
        {isGuestView && (
          <span className="px-2.5 py-1 rounded-lg bg-[#E8EFE5] text-[#2C4C35] text-[10px] font-bold shrink-0">
            Khách vãng lai
          </span>
        )}
      </div>

      <div className="space-y-1.5 text-on-surface-variant">
        <div className="flex items-start gap-2">
          <span className="material-symbols-outlined text-[16px] text-[#2C4C35] shrink-0 mt-0.5">
            location_on
          </span>
          <p className="leading-relaxed break-words">
            <span className="font-semibold text-espresso">Giao tới:</span> {order.deliveryAddress}
          </p>
        </div>

        <div className="flex items-start gap-2">
          <span className="material-symbols-outlined text-[16px] text-[#2C4C35] shrink-0 mt-0.5">
            payments
          </span>
          <div className="space-y-1">
            <p className="font-mono-num">
              Đặt lúc: {order.date} · <span className="font-semibold text-espresso">{order.paymentMethod}</span>
            </p>
            {order.paymentStatusLabel && (
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold ${
                    order.paymentStatus === 'paid'
                      ? 'bg-[#E8EFE5] text-[#1b5e36]'
                      : order.paymentStatus === 'failed'
                      ? 'bg-[#FDECEC] text-[#B42318]'
                      : 'bg-[#FFF4E5] text-[#9A5B00]'
                  }`}
                >
                  {order.paymentStatusLabel}
                </span>
                {order.vnpayTransactionNo && (
                  <span className="font-mono-num text-[11px] text-on-surface-variant">
                    Mã GD VNPay: <strong className="text-espresso">{order.vnpayTransactionNo}</strong>
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {order.recipientEmail && (
          <div className="flex items-start gap-2">
            <span className="material-symbols-outlined text-[16px] text-[#2C4C35] shrink-0 mt-0.5">
              mail
            </span>
            <p className="break-all">
              Email nhận hóa đơn: <span className="font-semibold text-espresso">{order.recipientEmail}</span>
            </p>
          </div>
        )}

        {order.deliverySpeedNote && (
          <div className="flex items-start gap-2">
            <span className="material-symbols-outlined text-[16px] text-[#9A5B00] shrink-0 mt-0.5">
              schedule
            </span>
            <p className="text-[#9A5B00] font-medium">{order.deliverySpeedNote}</p>
          </div>
        )}

        {order.staffName && (
          <div className="flex items-start gap-2">
            <span className="material-symbols-outlined text-[16px] text-[#2C4C35] shrink-0 mt-0.5">
              badge
            </span>
            <p className="text-[#2C4C35] font-semibold">
              Nhân viên phụ trách: {order.staffName}
            </p>
          </div>
        )}
      </div>

      {isGuestView && trackingShareUrl && (
        <div className="pt-2.5 border-t border-[#E4DDD0] flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-on-surface-variant">
            Lưu liên kết này để xem lại tiến trình đơn bất kỳ lúc nào:
          </span>
          <button
            type="button"
            onClick={() => void handleCopyTrackingUrl()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DFD7C8] bg-white hover:bg-[#F5EFE4] text-[11px] font-semibold text-espresso cursor-pointer transition-colors"
          >
            <span className="material-symbols-outlined text-[15px]">
              {copiedLink ? 'check' : 'content_copy'}
            </span>
            <span>{copiedLink ? 'Đã sao chép liên kết' : 'Sao chép link theo dõi'}</span>
          </button>
        </div>
      )}
    </div>
  );
};
