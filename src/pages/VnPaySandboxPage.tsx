import React, { useMemo, useState } from 'react';
import { formatVnd } from '../data/dauData';
import { ScreenRoute } from '../types';

interface VnPaySandboxPageProps {
  onNavigateReturn: (returnUrl: string) => void;
  onNavigate: (route: ScreenRoute) => void;
}

const SANDBOX_BANKS = [
  { code: 'NCB', name: 'Ngân hàng NCB (Thẻ ATM Test Sandbox)', badge: 'Khuyên dùng để test' },
  { code: 'VNPAYQR', name: 'Quét mã VNPAY-QR (Sandbox)', badge: 'QR Code' },
  { code: 'VISA', name: 'Thẻ quốc tế Visa / Mastercard (Sandbox)', badge: 'Quốc tế' },
];

export const VnPaySandboxPage: React.FC<VnPaySandboxPageProps> = ({
  onNavigateReturn,
  onNavigate,
}) => {
  const params = useMemo(() => {
    if (typeof window === 'undefined') return new URLSearchParams();
    return new URLSearchParams(window.location.search);
  }, []);

  const orderId = params.get('orderId') || '';
  const txnRef = params.get('txnRef') || '';
  const amount = Number(params.get('amount') || 0);
  const sig = params.get('sig') || '';
  const email = params.get('email') || '';

  const [selectedBank, setSelectedBank] = useState('NCB');
  const [submitting, setSubmitting] = useState<'success' | 'cancel' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleComplete = async (outcome: 'success' | 'cancel') => {
    if (submitting) return;
    setErrorMsg(null);
    setSubmitting(outcome);
    try {
      const res = await fetch('/api/payment/sandbox_complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId,
          txnRef,
          amount,
          sig,
          bankCode: selectedBank,
          outcome,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.returnUrl) {
        setErrorMsg(data?.error || 'Không thể hoàn tất phiên giao dịch VNPay Sandbox.');
        setSubmitting(null);
        return;
      }
      onNavigateReturn(data.returnUrl as string);
    } catch {
      setErrorMsg('Không thể kết nối máy chủ để xác thực giao dịch Sandbox.');
      setSubmitting(null);
    }
  };

  if (!orderId || !txnRef || !amount || !sig) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16">
        <div className="bg-white border border-[#E4DDD0] rounded-3xl p-8 text-center space-y-4">
          <h1 className="font-display text-xl font-bold text-espresso">
            Phiên thanh toán VNPay Sandbox không hợp lệ
          </h1>
          <p className="text-sm text-on-surface-variant">
            Thiếu thông tin giao dịch hoặc liên kết đã hết hạn.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('cart')}
            className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#2C4C35] text-[#FAF6EE] text-sm font-bold cursor-pointer"
          >
            Quay lại Giỏ hàng
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-6">
      <div className="bg-white border border-[#005BAA]/25 rounded-3xl shadow-zen overflow-hidden">
        {/* Top bar phong cách cổng VNPay Sandbox */}
        <div className="bg-[#005BAA] text-white px-6 py-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white text-[#005BAA] font-extrabold text-sm flex items-center justify-center shrink-0">
              VNP
            </div>
            <div>
              <h1 className="font-display text-lg sm:text-xl font-bold">
                Cổng thanh toán VNPay Sandbox
              </h1>
              <p className="text-xs text-white/85">
                Đơn vị chấp nhận thanh toán: DAU ARTISAN TEA
              </p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-full bg-white/15 text-xs font-bold tracking-wide">
            SANDBOX TEST
          </span>
        </div>

        <div className="p-6 sm:p-8 space-y-6">
          {/* Thông tin giao dịch */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-2xl bg-[#F5F8FC] border border-[#D4E2F4] text-xs sm:text-sm">
            <div className="space-y-1">
              <p className="text-on-surface-variant text-xs">Mã đơn hàng</p>
              <p className="font-mono-num font-bold text-espresso">{orderId}</p>
              <p className="text-[11px] text-on-surface-variant font-mono-num break-all">
                Ref: {txnRef}
              </p>
            </div>
            <div className="sm:text-right space-y-1">
              <p className="text-on-surface-variant text-xs">Số tiền thanh toán</p>
              <p className="font-mono-num font-extrabold text-2xl text-[#005BAA]">
                {formatVnd(amount)}
              </p>
              {email && (
                <p className="text-[11px] text-on-surface-variant truncate">
                  Hóa đơn gửi tới: <strong className="text-espresso">{email}</strong>
                </p>
              )}
            </div>
          </div>

          {/* Ghi chú Sandbox */}
          <div className="rounded-2xl border border-[#9EC8F5] bg-[#EDF5FF] p-4 text-xs text-[#0B4A8B] leading-relaxed space-y-1">
            <p className="font-bold">Môi trường thử nghiệm VNPay Sandbox:</p>
            <p>
              Mọi giao dịch đều được xử lý qua API có xác thực chữ ký số HMAC-SHA512, chỉ khác là tiền không bị trừ thật. Bạn có thể chọn ngân hàng test bên dưới để mô phỏng kết quả thành công hoặc hủy giao dịch.
            </p>
          </div>

          {/* Chọn phương thức/ngân hàng */}
          <div className="space-y-2.5">
            <p className="text-xs font-bold uppercase tracking-wide text-on-surface-variant">
              Chọn ngân hàng / Kênh thanh toán Sandbox
            </p>
            <div className="space-y-2">
              {SANDBOX_BANKS.map((bank) => {
                const active = selectedBank === bank.code;
                return (
                  <label
                    key={bank.code}
                    className={`flex items-center justify-between gap-3 p-3.5 rounded-2xl border cursor-pointer transition-colors ${
                      active
                        ? 'border-[#005BAA] bg-[#F2F7FD]'
                        : 'border-[#E4DDD0] hover:bg-[#FAF7F2]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <input
                        type="radio"
                        name="vnpay-sandbox-bank"
                        checked={active}
                        onChange={() => setSelectedBank(bank.code)}
                        className="accent-[#005BAA] w-4 h-4 shrink-0"
                      />
                      <span className="text-xs sm:text-sm font-semibold text-espresso">
                        {bank.name}
                      </span>
                    </div>
                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-lg bg-[#E6F0FB] text-[#005BAA] shrink-0">
                      {bank.badge}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          {selectedBank === 'NCB' && (
            <div className="p-3.5 rounded-2xl bg-[#FAF7F2] border border-[#EFE9DD] text-xs text-on-surface-variant space-y-1">
              <p className="font-bold text-espresso">Thông tin thẻ test VNPay NCB:</p>
              <p className="font-mono-num">
                Số thẻ: <strong className="text-espresso">9704198526191432198</strong> · Chủ thẻ: <strong className="text-espresso">NGUYEN VAN A</strong> · Phát hành: <strong className="text-espresso">07/15</strong> · OTP: <strong className="text-espresso">123456</strong>
              </p>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-[#F5B5B0] bg-[#FDECEC] p-3.5 text-xs text-[#912018] font-medium"
            >
              {errorMsg}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-3 pt-1">
            <button
              type="button"
              disabled={submitting !== null}
              onClick={() => void handleComplete('success')}
              className="flex-1 min-h-[46px] px-5 py-3 rounded-2xl bg-[#00b14f] hover:bg-[#009944] text-white text-sm font-bold cursor-pointer disabled:opacity-60"
            >
              {submitting === 'success'
                ? 'Đang xác thực chữ ký VNPay...'
                : 'Xác nhận thanh toán thành công (00)'}
            </button>
            <button
              type="button"
              disabled={submitting !== null}
              onClick={() => void handleComplete('cancel')}
              className="min-h-[46px] px-5 py-3 rounded-2xl border border-[#F5B5B0] bg-[#FFF5F5] hover:bg-[#FDECEC] text-[#B42318] text-sm font-semibold cursor-pointer disabled:opacity-60"
            >
              {submitting === 'cancel' ? 'Đang hủy...' : 'Hủy giao dịch (24)'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
