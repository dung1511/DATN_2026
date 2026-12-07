import React, { useState } from 'react';
import { Order } from '../types';
import { formatVnd } from '../data/dauData';
import { SafeImage } from './SafeImage';

interface OrderItemsListProps {
  order: Order;
  canCancel: boolean;
  cancelling?: boolean;
  cancelError?: string | null;
  onCancelOrder: (reason: string) => Promise<void>;
}

const CANCEL_REASON_PRESETS = [
  'Tôi muốn đặt lại món hoặc đổi tùy chọn đường/đá',
  'Tôi nhập nhầm địa chỉ hoặc số điện thoại nhận hàng',
  'Tôi muốn đổi phương thức thanh toán',
  'Thời gian chờ lâu hơn dự kiến',
];

export const OrderItemsList: React.FC<OrderItemsListProps> = ({
  order,
  canCancel,
  cancelling = false,
  cancelError = null,
  onCancelOrder,
}) => {
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [selectedReason, setSelectedReason] = useState(CANCEL_REASON_PRESETS[0]);
  const [customReason, setCustomReason] = useState('');
  const [supportModalOpen, setSupportModalOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const handleConfirmCancel = async () => {
    const finalReason = customReason.trim() || selectedReason;
    await onCancelOrder(finalReason);
    setCancelModalOpen(false);
  };

  const handleCopyOrderCode = async () => {
    try {
      await navigator.clipboard.writeText(order.id);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      setCopiedCode(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Danh sách món */}
      <div className="space-y-3">
        <p className="text-[11px] font-bold uppercase tracking-wide text-on-surface-variant">
          Chi tiết món đã đặt ({order.items.reduce((acc, i) => acc + i.quantity, 0)} phần)
        </p>
        {order.items.map((item, idx) => (
          <div
            key={`${order.id}-item-${idx}`}
            className="flex items-center gap-3 pb-3 border-b border-[#F4EEE3] last:border-b-0 last:pb-0"
          >
            <div className="w-12 h-12 rounded-xl overflow-hidden bg-[#FAF7F2] shrink-0 border border-[#EFE9DD]">
              <SafeImage
                src={item.image}
                alt={item.name}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-espresso truncate">
                {item.name}
              </p>
              <p className="text-xs text-on-surface-variant line-clamp-2">
                {item.optionsSummary} ·{' '}
                <span className="font-mono-num font-semibold text-espresso">
                  ×{item.quantity}
                </span>
              </p>
            </div>
            <span className="font-mono-num text-sm font-bold text-espresso shrink-0">
              {formatVnd(item.unitPrice * item.quantity)}
            </span>
          </div>
        ))}
      </div>

      {/* Tổng kết chi phí & Tổng thanh toán nổi bật */}
      <div className="pt-3 border-t border-[#EFE9DD] space-y-2 text-xs">
        <div className="flex justify-between text-on-surface-variant">
          <span>Tạm tính</span>
          <span className="font-mono-num font-medium">
            {formatVnd(order.subtotal)}
          </span>
        </div>
        <div className="flex justify-between text-on-surface-variant">
          <span>Phí giao hàng</span>
          <span className="font-mono-num font-medium">
            {order.shippingFee === 0 ? 'Miễn phí' : formatVnd(order.shippingFee)}
          </span>
        </div>
        {order.discount > 0 && (
          <div className="flex justify-between text-terracotta font-medium">
            <span>
              Giảm giá{order.promotionCode ? ` (${order.promotionCode})` : ''}
            </span>
            <span className="font-mono-num">
              -{formatVnd(order.discount)}
            </span>
          </div>
        )}

        <div className="mt-2 p-4 rounded-2xl bg-[#F2F9F4] border border-[#7FA882]/45 flex flex-wrap justify-between items-center gap-2">
          <div>
            <span className="font-display font-bold text-base text-espresso block">
              Tổng thanh toán
            </span>
            <span className="text-[11px] text-on-surface-variant">
              {order.paymentMethod}
            </span>
          </div>
          <span className="font-mono-num font-extrabold text-xl sm:text-2xl text-[#1b5e36]">
            {formatVnd(order.total)}
          </span>
        </div>
      </div>

      {cancelError && (
        <div
          role="alert"
          className="rounded-xl border border-[#F5B5B0] bg-[#FDECEC] px-3.5 py-2.5 text-xs text-[#9E2A2B] font-medium"
        >
          {cancelError}
        </div>
      )}

      {/* Nút hành động nhanh: Hủy đơn (khi pending) + Gọi cho quán / Chat với quán */}
      <div className="space-y-2.5 pt-1">
        {canCancel && (
          <button
            type="button"
            disabled={cancelling}
            onClick={() => setCancelModalOpen(true)}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-[#F5B5B0] bg-[#FFF5F5] hover:bg-[#FDECEC] text-[#B42318] text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
          >
            <span className="material-symbols-outlined text-[18px]">cancel</span>
            <span>{cancelling ? 'Đang xử lý hủy đơn...' : 'Hủy đơn hàng'}</span>
          </button>
        )}

        <div className="grid grid-cols-2 gap-2.5">
          <a
            href="tel:19006868"
            className="min-h-[42px] px-3 py-2 rounded-xl border border-[#DFD7C8] bg-white hover:bg-[#FAF7F2] text-espresso text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
          >
            <span className="material-symbols-outlined text-[17px] text-[#2C4C35]">
              call
            </span>
            <span>Gọi cho quán</span>
          </a>

          <button
            type="button"
            onClick={() => setSupportModalOpen(true)}
            className="min-h-[42px] px-3 py-2 rounded-xl border border-[#DFD7C8] bg-white hover:bg-[#FAF7F2] text-espresso text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[17px] text-[#2C4C35]">
              support_agent
            </span>
            <span>Chat với quán</span>
          </button>
        </div>
      </div>

      {/* Modal xác nhận tự hủy đơn (chỉ mở khi status === 'pending') */}
      {cancelModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="cancel-order-modal-title"
          className="fixed inset-0 z-50 bg-on-surface/55 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-white rounded-3xl border border-[#E4DDD0] shadow-zen-lg p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4
                  id="cancel-order-modal-title"
                  className="font-display text-lg font-bold text-espresso"
                >
                  Xác nhận hủy đơn {order.id}
                </h4>
                <p className="text-xs text-on-surface-variant mt-1">
                  Đơn đang ở trạng thái chờ xác nhận nên bạn có thể hủy miễn phí ngay lập tức.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCancelModalOpen(false)}
                className="text-on-surface-variant hover:text-espresso cursor-pointer"
                aria-label="Đóng"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-espresso">Chọn lý do hủy đơn:</p>
              {CANCEL_REASON_PRESETS.map((reason) => (
                <label
                  key={reason}
                  className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                    selectedReason === reason && !customReason.trim()
                      ? 'border-[#2C4C35] bg-[#F2F9F4] text-espresso font-medium'
                      : 'border-[#E4DDD0] hover:bg-[#FAF7F2] text-on-surface-variant'
                  }`}
                >
                  <input
                    type="radio"
                    name="cancel-reason"
                    checked={selectedReason === reason && !customReason.trim()}
                    onChange={() => {
                      setSelectedReason(reason);
                      setCustomReason('');
                    }}
                    className="mt-0.5 accent-[#2C4C35]"
                  />
                  <span>{reason}</span>
                </label>
              ))}
              <input
                type="text"
                value={customReason}
                onChange={(e) => setCustomReason(e.target.value)}
                placeholder="Hoặc nhập lý do khác..."
                maxLength={180}
                className="w-full px-3 py-2 rounded-xl border border-[#DFD7C8] text-xs focus:outline-none focus:border-[#2C4C35]"
              />
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                disabled={cancelling}
                onClick={() => void handleConfirmCancel()}
                className="flex-1 min-h-[42px] px-4 py-2 rounded-xl bg-[#B42318] hover:bg-[#912018] text-white text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-60"
              >
                {cancelling ? 'Đang hủy...' : 'Xác nhận hủy đơn'}
              </button>
              <button
                type="button"
                disabled={cancelling}
                onClick={() => setCancelModalOpen(false)}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-[#DFD7C8] bg-white hover:bg-[#FAF7F2] text-xs sm:text-sm font-semibold text-espresso cursor-pointer"
              >
                Giữ lại đơn
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal hỗ trợ trực tiếp từ quầy DAU Tea (không dùng AI chatbot) */}
      {supportModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="support-shop-modal-title"
          className="fixed inset-0 z-50 bg-on-surface/55 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-white rounded-3xl border border-[#E4DDD0] shadow-zen-lg p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4
                  id="support-shop-modal-title"
                  className="font-display text-lg font-bold text-espresso"
                >
                  Liên hệ quầy DAU Tea
                </h4>
                <p className="text-xs text-on-surface-variant mt-1">
                  Cần thay đổi ghi chú, kiểm tra tài xế hoặc hỗ trợ đơn{' '}
                  <strong className="font-mono-num text-espresso">{order.id}</strong>?
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSupportModalOpen(false)}
                className="text-on-surface-variant hover:text-espresso cursor-pointer"
                aria-label="Đóng"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="p-3.5 rounded-2xl bg-[#FAF7F2] border border-[#EFE9DD] flex items-center justify-between gap-2">
                <div>
                  <p className="text-on-surface-variant">Mã đơn hàng của bạn</p>
                  <p className="font-mono-num font-bold text-sm text-espresso">{order.id}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyOrderCode()}
                  className="px-3 py-1.5 rounded-lg border border-[#DFD7C8] bg-white hover:bg-[#F5EFE4] font-semibold text-espresso cursor-pointer"
                >
                  {copiedCode ? 'Đã chép' : 'Sao chép mã'}
                </button>
              </div>

              <a
                href="tel:19006868"
                className="flex items-center justify-between p-3.5 rounded-2xl bg-[#F2F9F4] border border-[#7FA882]/45 text-espresso hover:bg-[#E8EFE5] transition-colors"
              >
                <div className="flex items-center gap-2.5">
                  <span className="material-symbols-outlined text-[20px] text-[#2C4C35]">
                    call
                  </span>
                  <div>
                    <p className="font-bold">Tổng đài quầy pha chế</p>
                    <p className="font-mono-num text-[#2C4C35] font-semibold">1900 6868 (07:30 – 22:00)</p>
                  </div>
                </div>
                <span className="text-[11px] font-bold text-[#2C4C35]">Gọi ngay</span>
              </a>

              <div className="p-3.5 rounded-2xl bg-[#FAF7F2] border border-[#EFE9DD] space-y-1">
                <p className="font-bold text-espresso">Kênh nhắn tin trực tiếp với nhân viên</p>
                <p className="text-on-surface-variant">
                  Zalo OA: <strong className="text-espresso">DAU Artisan Tea</strong> · Email:{' '}
                  <a href="mailto:cskh@dautea.vn" className="text-[#2C4C35] font-semibold underline">
                    cskh@dautea.vn
                  </a>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSupportModalOpen(false)}
              className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-[#2C4C35] hover:bg-[#1b2f21] text-[#FAF6EE] text-xs sm:text-sm font-bold cursor-pointer"
            >
              Đóng
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
