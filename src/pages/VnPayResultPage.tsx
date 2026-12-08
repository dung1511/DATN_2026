import React, { useEffect, useState } from 'react';
import { Order, ScreenRoute, UserProfile } from '../types';
import { formatVnd } from '../data/dauData';

interface VnPayResultPageProps {
  user: UserProfile | null;
  onSyncOrder?: (updatedOrder: Order) => void;
  onOpenActivity: (orderId: string) => void;
  onOpenTrackOrder: (orderId: string, trackingToken?: string | null) => void;
  onNavigate: (route: ScreenRoute) => void;
}

interface VnPayVerifyResponse {
  ok: boolean;
  success: boolean;
  order?: Order;
  trackingToken?: string | null;
  transactionNo?: string;
  txnRef?: string;
  amount?: number;
  payDate?: string;
  formattedPayDate?: string;
  bankCode?: string;
  responseCode?: string;
  message?: string;
  error?: string;
  invoiceEmail?: string | null;
  emailNotice?: string | null;
}

export const VnPayResultPage: React.FC<VnPayResultPageProps> = ({
  user,
  onSyncOrder,
  onOpenActivity,
  onOpenTrackOrder,
  onNavigate,
}) => {
  const [loading, setLoading] = useState(true);
  const [result, setResult] = useState<VnPayVerifyResponse | null>(null);
  const [retryingPay, setRetryingPay] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const search = typeof window !== 'undefined' ? window.location.search : '';
    if (!search) {
      setResult({
        ok: false,
        success: false,
        error: 'Không tìm thấy tham số kết quả thanh toán từ VNPay.',
      });
      setLoading(false);
      return;
    }

    fetch(`/api/payment/vnpay_return${search}`, {
      headers: { Accept: 'application/json' },
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as VnPayVerifyResponse;
        if (cancelled) return;
        setResult(data);
        if (data.order) {
          onSyncOrder?.(data.order);
          if (data.trackingToken) {
            try {
              const raw = sessionStorage.getItem('dau_guest_tracking_tokens');
              const parsed = raw ? (JSON.parse(raw) as Record<string, string>) : {};
              parsed[data.order.id] = data.trackingToken;
              parsed[data.order.id.replace(/^#/, '').toLowerCase()] = data.trackingToken;
              sessionStorage.setItem('dau_guest_tracking_tokens', JSON.stringify(parsed));
            } catch {
              // ignore storage errors
            }
          }
        }
      })
      .catch(() => {
        if (!cancelled) {
          setResult({
            ok: false,
            success: false,
            error: 'Không thể kết nối máy chủ để xác thực giao dịch VNPay.',
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [onSyncOrder]);

  const handleRetryVnPay = async () => {
    if (!result?.order || retryingPay) return;
    setRetryError(null);
    setRetryingPay(true);
    try {
      const res = await fetch('/api/payment/create_payment_url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: result.order.id,
          token: result.trackingToken || undefined,
          userId: user?.isSignedIn ? user.id : undefined,
          phone: user?.isSignedIn ? user.phone : result.order.recipientPhone,
          inIframe: typeof window !== 'undefined' && window.self !== window.top,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.paymentUrl) {
        setRetryError(data?.error || 'Không thể khởi tạo lại liên kết thanh toán VNPay.');
        setRetryingPay(false);
        return;
      }
      window.location.assign(data.paymentUrl as string);
    } catch {
      setRetryError('Không thể kết nối máy chủ thanh toán VNPay.');
      setRetryingPay(false);
    }
  };

  const handleTrackOrder = () => {
    if (!result?.order) {
      onNavigate('home');
      return;
    }
    if (user?.isSignedIn && !result.order.isGuestOrder) {
      onOpenActivity(result.order.id);
    } else {
      onOpenTrackOrder(result.order.id, result.trackingToken || null);
    }
  };

  if (loading) {
    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-14">
        <div className="bg-white border border-[#E4DDD0] rounded-3xl p-8 space-y-5 animate-pulse">
          <div className="w-16 h-16 rounded-full bg-[#EFE9DD] mx-auto" />
          <div className="h-7 w-64 bg-[#EFE9DD] rounded mx-auto" />
          <div className="h-32 bg-[#FAF7F2] rounded-2xl" />
        </div>
      </div>
    );
  }

  const isSuccess = Boolean(result?.ok && result?.success);
  const order = result?.order;

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-10 sm:py-14">
      <div className="bg-white border border-[#E4DDD0] rounded-3xl shadow-zen overflow-hidden">
        <div
          className={`p-7 sm:p-9 text-center space-y-3 border-b ${
            isSuccess
              ? 'bg-[#F2F9F4] border-[#7FA882]/40'
              : 'bg-[#FFF5F5] border-[#F5B5B0]'
          }`}
        >
          <div
            className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto ${
              isSuccess
                ? 'bg-[#00b14f]/15 text-[#00b14f]'
                : 'bg-[#FDECEC] text-[#C93B32]'
            }`}
          >
            <span className="material-symbols-outlined text-[38px]">
              {isSuccess ? 'check_circle' : 'error'}
            </span>
          </div>
          <h1
            className={`font-display text-2xl sm:text-3xl font-bold ${
              isSuccess ? 'text-[#1b5e36]' : 'text-[#8C1D18]'
            }`}
          >
            {isSuccess ? 'Thanh toán thành công' : 'Thanh toán thất bại'}
          </h1>
          <p className="text-xs sm:text-sm text-on-surface-variant max-w-md mx-auto leading-relaxed">
            {result?.message || result?.error || 'Kết quả giao dịch VNPay Sandbox đã được ghi nhận.'}
          </p>
        </div>

        <div className="p-6 sm:p-8 space-y-5">
          {isSuccess && result?.emailNotice && (
            <div className="rounded-2xl border border-[#7FA882]/45 bg-[#F2F9F4] p-4 flex items-start gap-3 text-xs sm:text-sm text-[#1b5e36]">
              <span className="material-symbols-outlined text-[20px] shrink-0 mt-0.5">
                mark_email_read
              </span>
              <span className="font-semibold">{result.emailNotice}</span>
            </div>
          )}

          <div className="rounded-2xl bg-[#FAF7F2] border border-[#EFE9DD] divide-y divide-[#EFE9DD] text-xs sm:text-sm">
            {order && (
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <span className="text-on-surface-variant">Mã đơn hàng</span>
                <span className="font-mono-num font-bold text-espresso">{order.id}</span>
              </div>
            )}
            <div className="px-4 py-3 flex items-center justify-between gap-3">
              <span className="text-on-surface-variant">Trạng thái thanh toán</span>
              <span
                className={`px-2.5 py-0.5 rounded-lg text-xs font-bold ${
                  isSuccess
                    ? 'bg-[#E8EFE5] text-[#1b5e36]'
                    : 'bg-[#FDECEC] text-[#B42318]'
                }`}
              >
                {order?.paymentStatusLabel || (isSuccess ? 'Đã thanh toán' : 'Thanh toán thất bại')}
              </span>
            </div>
            {result?.transactionNo && (
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <span className="text-on-surface-variant">Mã giao dịch VNPay</span>
                <span className="font-mono-num font-bold text-espresso">
                  {result.transactionNo}
                </span>
              </div>
            )}
            {typeof result?.amount === 'number' && result.amount > 0 && (
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <span className="text-on-surface-variant">Số tiền</span>
                <span className="font-mono-num font-extrabold text-base text-[#1b5e36]">
                  {formatVnd(result.amount)}
                </span>
              </div>
            )}
            {result?.formattedPayDate && (
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <span className="text-on-surface-variant">Thời gian thanh toán</span>
                <span className="font-mono-num font-medium text-espresso">
                  {result.formattedPayDate}
                </span>
              </div>
            )}
            {result?.bankCode && (
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <span className="text-on-surface-variant">Ngân hàng / Cổng</span>
                <span className="font-mono-num font-semibold text-espresso">
                  {result.bankCode}
                </span>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-[#DFD7C8] bg-[#FBF9F5] p-3.5 text-xs text-on-surface-variant leading-relaxed">
            <strong className="text-espresso">Thông tin môi trường VNPay Sandbox:</strong> Giao dịch được xử lý qua API VNPay có xác thực chữ ký số, không trừ tiền thật trong giai đoạn thử nghiệm.
          </div>

          {retryError && (
            <div
              role="alert"
              className="rounded-xl border border-[#F5B5B0] bg-[#FDECEC] p-3 text-xs text-[#912018] font-medium"
            >
              {retryError}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-3 pt-1">
            {order && (
              <button
                type="button"
                onClick={handleTrackOrder}
                className="flex-1 min-h-[46px] px-5 py-3 rounded-2xl bg-[#00b14f] hover:bg-[#009944] text-white text-sm font-bold cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                <span>Theo dõi đơn hàng realtime</span>
                <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
              </button>
            )}
            {!isSuccess && order && order.status !== 'cancelled' && (
              <button
                type="button"
                disabled={retryingPay}
                onClick={() => void handleRetryVnPay()}
                className="min-h-[46px] px-5 py-3 rounded-2xl bg-[#005BAA] hover:bg-[#004687] text-white text-sm font-bold cursor-pointer disabled:opacity-60"
              >
                {retryingPay ? 'Đang tạo lại link...' : 'Thanh toán lại VNPay'}
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('menu')}
              className="min-h-[46px] px-5 py-3 rounded-2xl border border-[#DFD7C8] bg-white hover:bg-[#FAF7F2] text-espresso text-sm font-semibold cursor-pointer"
            >
              Tiếp tục mua sắm
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
