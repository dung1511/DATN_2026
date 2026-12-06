import React, { useEffect, useState } from 'react';
import { ManagedCustomerRecord, Order, ViolationType } from '../types';

export interface ReportViolationModalProps {
  open: boolean;
  order: (Order & { violationReported?: boolean }) | null;
  authToken: string | null;
  onClose: () => void;
  onSuccess: (payload: {
    orderId: string;
    user: ManagedCustomerRecord;
    message: string;
  }) => void;
}

const VIOLATION_OPTIONS: Array<{
  id: ViolationType;
  label: string;
  description: string;
}> = [
  {
    id: 'not_received',
    label: 'Khách từ chối nhận hàng',
    description: 'Đơn đã giao tới nhưng khách từ chối nhận hoặc bom hàng',
  },
  {
    id: 'no_answer',
    label: 'Khách không nghe máy',
    description: 'Nhân viên giao hàng gọi nhiều lần không liên lạc được',
  },
  {
    id: 'cancelled_too_much',
    label: 'Hủy đơn quá nhiều lần',
    description: 'Khách hủy đơn đột ngột sau khi quán đã pha chế',
  },
  {
    id: 'other',
    label: 'Khác',
    description: 'Lý do vi phạm chính sách nhận hàng khác',
  },
];

export const ReportViolationModal: React.FC<ReportViolationModalProps> = ({
  open,
  order,
  authToken,
  onClose,
  onSuccess,
}) => {
  const [violationType, setViolationType] = useState<ViolationType>('not_received');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setViolationType('not_received');
      setNote('');
      setError(null);
      setSubmitting(false);
    }
  }, [open, order?.id]);

  if (!open || !order) return null;

  const targetUserId = order.userId || 'unknown';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) {
      setError('Phiên làm việc đã hết hạn. Vui lòng đăng nhập lại để báo cáo vi phạm.');
      return;
    }
    if (violationType === 'other' && note.trim().length < 4) {
      setError('Vui lòng nhập mô tả chi tiết khi chọn lý do Khác.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/admin/users/${encodeURIComponent(targetUserId)}/report-violation`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            order_id: order.id,
            violation_type: violationType,
            note: note.trim(),
            phone: order.recipientPhone,
            recipient_name: order.recipientName,
          }),
        }
      );

      const data = await res.json();
      if (!res.ok || !data.user) {
        setError(data.error || 'Không thể ghi nhận báo cáo vi phạm.');
        return;
      }

      onSuccess({
        orderId: order.id,
        user: data.user as ManagedCustomerRecord,
        message: String(data.message || 'Đã ghi nhận vi phạm cho tài khoản khách hàng.'),
      });
      onClose();
    } catch {
      setError('Không thể kết nối máy chủ để ghi nhận vi phạm.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#191310]/55 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-violation-title"
    >
      <div className="w-full max-w-lg bg-white border border-[#E4DDD0] rounded-2xl shadow-zen-lg overflow-hidden animate-slide-in-up">
        <div className="px-6 py-4 border-b border-[#EFE9DD] bg-[#FAF7F2] flex items-center justify-between gap-3">
          <div>
            <h3
              id="report-violation-title"
              className="font-display text-lg font-bold text-espresso"
            >
              Báo cáo vi phạm nhận hàng
            </h3>
            <p className="text-xs text-on-surface-variant mt-0.5">
              Đơn <span className="font-mono-num font-bold text-espresso">{order.id}</span> ·{' '}
              {order.recipientName} (<span className="font-mono-num">{order.recipientPhone}</span>)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-[#EFE9DD] flex items-center justify-center cursor-pointer"
            aria-label="Đóng"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="rounded-xl border border-[#F5C57B] bg-[#FFF8EB] px-3.5 py-2.5 text-xs text-[#8A5100] leading-relaxed">
            Quy tắc tín nhiệm DAU Tea: Vi phạm lần 1–2 sẽ chuyển tài khoản sang trạng thái{' '}
            <strong>Cảnh báo</strong>. Vi phạm lần thứ 3 sẽ tự động{' '}
            <strong>Khóa tài khoản (Suspended)</strong>.
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-espresso">
              Loại vi phạm *
            </label>
            <div className="grid grid-cols-1 gap-2">
              {VIOLATION_OPTIONS.map((opt) => {
                const selected = violationType === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setViolationType(opt.id)}
                    className={`w-full text-left px-3.5 py-2.5 rounded-xl border transition-colors cursor-pointer ${
                      selected
                        ? 'border-[#B42318] bg-[#FDECEC] text-[#7A1B14]'
                        : 'border-[#E4DDD0] bg-[#FAF7F2] text-espresso hover:border-[#C78B4E]'
                    }`}
                  >
                    <p className="text-xs font-bold">{opt.label}</p>
                    <p className="text-[11px] opacity-80 mt-0.5">{opt.description}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="violation-note-input"
              className="block text-xs font-semibold text-espresso"
            >
              Ghi chú chi tiết {violationType === 'other' ? '*' : '(tùy chọn)'}
            </label>
            <textarea
              id="violation-note-input"
              rows={3}
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="VD: Shipper gọi 3 cuộc lúc 14:20 không nghe máy, chờ 15 phút tại cổng..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF7F2] border border-[#DFD7C8] text-sm text-espresso focus:outline-none focus:border-[#B42318]"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-[#F5B5B0] bg-[#FDECEC] px-3.5 py-2.5 text-xs font-medium text-[#B42318]">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#EFE9DD]">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="min-h-[40px] px-4 py-2 rounded-xl border border-[#DFD7C8] text-xs font-semibold text-espresso hover:bg-[#FAF7F2] cursor-pointer whitespace-nowrap"
            >
              Đóng
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[40px] px-5 py-2 rounded-xl bg-[#B42318] hover:bg-[#911b12] disabled:opacity-60 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              {submitting ? 'Đang ghi nhận...' : 'Xác nhận báo cáo vi phạm'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
