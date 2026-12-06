import React, { useState } from 'react';
import { ManagedCustomerRecord, ScreenRoute } from '../types';
import { DAU_LOGO_URL } from '../data/dauData';
import {
  ADMIN_CREDENTIALS,
  normalizePhoneDigits,
  verifyAdminCredentials,
} from '../data/adminConfig';
import { SafeImage } from '../components/SafeImage';

interface AuthPageProps {
  onLoginSuccess: (payload: {
    phone: string;
    password?: string;
    name?: string;
    isNewRegistration?: boolean;
    provider?: 'phone' | 'google' | 'facebook';
    serverUser?: ManagedCustomerRecord;
    accountWarning?: string | null;
  }) => void;
  onStaffAuthSuccess?: (
    staffUser: { id: string; name: string; phone: string; role: 'staff' | 'admin' },
    token: string
  ) => void;
  onNavigate: (route: ScreenRoute) => void;
}

function normalizePhone(raw: string): string {
  return normalizePhoneDigits(raw);
}

function isValidVnPhone(raw: string): boolean {
  const digits = normalizePhone(raw);
  return /^0\d{9}$/.test(digits);
}

export const AuthPage: React.FC<AuthPageProps> = ({
  onLoginSuccess,
  onStaffAuthSuccess,
  onNavigate,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [needsStaffSetup, setNeedsStaffSetup] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [errors, setErrors] = useState<{
    fullName?: string;
    phone?: string;
    password?: string;
  }>({});

  const switchMode = (nextMode: 'login' | 'register') => {
    setMode(nextMode);
    setNeedsStaffSetup(false);
    setErrors({});
    setAuthError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const nextErrors: { fullName?: string; phone?: string; password?: string } = {};
    const normalizedPhone = normalizePhone(phone);

    if (mode === 'register') {
      if (fullName.trim().length < 2) {
        nextErrors.fullName = 'Vui lòng nhập họ và tên đầy đủ (tối thiểu 2 ký tự).';
      }
      if (normalizedPhone === ADMIN_CREDENTIALS.phone || normalizedPhone === '0909999999') {
        nextErrors.phone = 'Số điện thoại này thuộc tài khoản nội bộ hệ thống.';
      }
    }

    if (!isValidVnPhone(phone)) {
      nextErrors.phone = 'Số điện thoại không hợp lệ — vui lòng nhập đúng 10 chữ số (VD: 0908123456).';
    }

    if (password.length < 6) {
      nextErrors.password = 'Mật khẩu bắt buộc có tối thiểu 6 ký tự.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});

    // Tài khoản Quản trị viên (0915813465) xác thực trực tiếp với Server để nhận Bearer Token
    if (mode === 'login' && normalizedPhone === ADMIN_CREDENTIALS.phone && onStaffAuthSuccess) {
      setSubmitting(true);
      try {
        let res = await fetch('/api/auth/admin-login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone: normalizedPhone, password }),
        });
        let data = await res.json();
        if (res.status === 428 && data.needsSetup) {
          res = await fetch('/api/auth/admin-setup', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ phone: normalizedPhone, password }),
          });
          data = await res.json();
        }
        if (res.ok && data.token && data.user) {
          onStaffAuthSuccess(data.user, data.token);
          return;
        }
        const adminCheck = verifyAdminCredentials(normalizedPhone, password);
        if (!adminCheck.isValid) {
          setErrors({ password: data.error || 'Mật khẩu quản trị không chính xác.' });
          return;
        }
      } catch {
        const adminCheck = verifyAdminCredentials(normalizedPhone, password);
        if (!adminCheck.isValid) {
          setErrors({ password: 'Mật khẩu quản trị không chính xác.' });
          return;
        }
      } finally {
        setSubmitting(false);
      }
    }

    // Tài khoản nhân viên (0909999999) xác thực trực tiếp qua Server API
    if (mode === 'login' && normalizedPhone === '0909999999' && onStaffAuthSuccess) {
      setSubmitting(true);
      try {
        const endpoint = needsStaffSetup
          ? '/api/auth/staff-setup'
          : '/api/auth/staff-login';
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone: normalizedPhone, password }),
        });
        const data = await res.json();
        if (res.status === 428 && data.needsSetup) {
          setNeedsStaffSetup(true);
          setErrors({
            password:
              'Môi trường chạy thử chưa có mật khẩu nhân viên — nhập mật khẩu bạn muốn đặt (tối thiểu 6 ký tự) rồi bấm Tiếp tục để kích hoạt.',
          });
          return;
        }
        if (!res.ok || !data.token || !data.user) {
          setErrors({
            password: data.error || 'Mật khẩu nhân viên không chính xác.',
          });
          return;
        }
        setNeedsStaffSetup(false);
        onStaffAuthSuccess(data.user, data.token);
        return;
      } catch {
        setErrors({ password: 'Không thể kết nối máy chủ để xác thực nhân viên.' });
        return;
      } finally {
        setSubmitting(false);
      }
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: normalizedPhone,
          name: mode === 'register' ? fullName.trim() : undefined,
          isNewRegistration: mode === 'register',
          provider: 'phone',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAuthError(
          data?.error ||
            'Không thể đăng nhập lúc này. Vui lòng kiểm tra thông tin hoặc liên hệ hotline DAU.'
        );
        return;
      }

      onLoginSuccess({
        phone: normalizedPhone,
        password,
        name: mode === 'register' ? fullName.trim() : undefined,
        isNewRegistration: mode === 'register',
        provider: 'phone',
        serverUser: data?.user,
        accountWarning: data?.accountWarning ?? null,
      });
    } catch {
      setAuthError('Không thể kết nối máy chủ để kiểm tra tài khoản. Vui lòng thử lại.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSocialLogin = async (provider: 'google' | 'facebook') => {
    setAuthError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: '0908123456',
          provider,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAuthError(
          data?.error ||
            'Tài khoản của bạn đã bị khóa do vi phạm chính sách nhận hàng nhiều lần. Vui lòng liên hệ hotline để được hỗ trợ.'
        );
        return;
      }
      onLoginSuccess({
        phone: '0908123456',
        provider,
        serverUser: data?.user,
        accountWarning: data?.accountWarning ?? null,
      });
    } catch {
      setAuthError('Không thể kết nối máy chủ để xác thực tài khoản.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickDemoFill = () => {
    setMode('login');
    setNeedsStaffSetup(false);
    setPhone('0908123456');
    setPassword('dauzen123');
    setErrors({});
    setAuthError(null);
  };

  return (
    <div className="min-h-[calc(100vh-5rem)] bg-zen-beige flex flex-col items-center justify-center px-4 py-12 sm:py-16">
      <div className="w-full max-w-md space-y-6">
        {/* Back link */}
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-on-surface-variant hover:text-primary transition-colors cursor-pointer"
        >
          <span className="material-symbols-outlined text-[18px]">arrow_back</span>
          <span>Quay lại trang chủ DAU</span>
        </button>

        {/* Minimalist Auth Card */}
        <div className="bg-surface-container-lowest rounded-3xl shadow-zen border border-outline-variant/40 p-7 sm:p-9 space-y-6">
          {/* Header */}
          <div className="text-center space-y-2.5">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-zen-beige border border-outline-variant/40 mx-auto">
              <SafeImage
                src={DAU_LOGO_URL}
                alt="DAU Logo"
                className="w-8 h-8 object-contain rounded-full"
                fallbackLabel="DAU"
              />
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-espresso">
              {mode === 'login' ? 'Chào mừng trở lại DAU' : 'Tham gia DAU Club'}
            </h1>
            <p className="text-xs sm:text-sm text-on-surface-variant leading-relaxed">
              {mode === 'login'
                ? 'Đăng nhập để xem món quen, tích điểm thưởng và nhận gợi ý chuẩn gu.'
                : 'Đăng ký thành viên mới để lưu khẩu vị riêng và tích điểm mỗi đơn hàng.'}
            </p>
          </div>

          {/* Segmented Tabs: Đăng nhập | Đăng ký */}
          <div
            role="tablist"
            aria-label="Chế độ xác thực"
            className="grid grid-cols-2 p-1 rounded-2xl bg-zen-beige border border-outline-variant/40"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => switchMode('login')}
              className={`py-2.5 rounded-xl text-sm font-semibold transition-all cursor-pointer whitespace-nowrap ${
                mode === 'login'
                  ? 'bg-surface-container-lowest text-espresso shadow-xs'
                  : 'text-on-surface-variant hover:text-espresso'
              }`}
            >
              Đăng nhập
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              onClick={() => switchMode('register')}
              className={`py-2.5 rounded-xl text-sm font-semibold transition-all cursor-pointer whitespace-nowrap ${
                mode === 'register'
                  ? 'bg-surface-container-lowest text-espresso shadow-xs'
                  : 'text-on-surface-variant hover:text-espresso'
              }`}
            >
              Đăng ký
            </button>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            {mode === 'register' && (
              <div className="space-y-1.5">
                <label
                  htmlFor="auth-fullname"
                  className="block text-xs font-semibold text-espresso"
                >
                  Họ và tên *
                </label>
                <div className="relative">
                  <span className="material-symbols-outlined text-[19px] text-outline absolute left-3.5 top-1/2 -translate-y-1/2">
                    person
                  </span>
                  <input
                    id="auth-fullname"
                    type="text"
                    value={fullName}
                    onChange={(e) => {
                      setFullName(e.target.value);
                      if (errors.fullName) setErrors((prev) => ({ ...prev, fullName: undefined }));
                    }}
                    placeholder="Nguyễn An Yên"
                    className={`w-full pl-11 pr-4 py-3 rounded-2xl bg-zen-beige/80 border text-sm text-espresso placeholder:text-outline/70 focus:outline-none transition-colors ${
                      errors.fullName
                        ? 'border-error focus:border-error'
                        : 'border-outline-variant/60 focus:border-pastel-sage'
                    }`}
                  />
                </div>
                {errors.fullName && (
                  <p className="text-xs text-error font-medium flex items-center gap-1 pt-0.5">
                    <span className="material-symbols-outlined text-[15px]">error</span>
                    <span>{errors.fullName}</span>
                  </p>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="auth-phone"
                className="block text-xs font-semibold text-espresso"
              >
                Số điện thoại (10 chữ số) *
              </label>
              <div className="relative">
                <span className="material-symbols-outlined text-[19px] text-outline absolute left-3.5 top-1/2 -translate-y-1/2">
                  call
                </span>
                <input
                  id="auth-phone"
                  type="tel"
                  inputMode="numeric"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    if (errors.phone) setErrors((prev) => ({ ...prev, phone: undefined }));
                  }}
                  placeholder="0908123456"
                  className={`w-full pl-11 pr-4 py-3 rounded-2xl bg-zen-beige/80 border text-sm font-mono-num text-espresso placeholder:text-outline/70 focus:outline-none transition-colors ${
                    errors.phone
                      ? 'border-error focus:border-error'
                      : 'border-outline-variant/60 focus:border-pastel-sage'
                  }`}
                />
              </div>
              {errors.phone && (
                <p className="text-xs text-error font-medium flex items-center gap-1 pt-0.5">
                  <span className="material-symbols-outlined text-[15px]">error</span>
                  <span>{errors.phone}</span>
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-semibold text-espresso"
                >
                  Mật khẩu (tối thiểu 6 ký tự) *
                </label>
                {mode === 'login' && (
                  <button
                    type="button"
                    onClick={handleQuickDemoFill}
                    className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                  >
                    Điền tài khoản mẫu
                  </button>
                )}
              </div>
              <div className="relative">
                <span className="material-symbols-outlined text-[19px] text-outline absolute left-3.5 top-1/2 -translate-y-1/2">
                  lock
                </span>
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errors.password) setErrors((prev) => ({ ...prev, password: undefined }));
                  }}
                  placeholder="••••••"
                  className={`w-full pl-11 pr-11 py-3 rounded-2xl bg-zen-beige/80 border text-sm text-espresso placeholder:text-outline/70 focus:outline-none transition-colors ${
                    errors.password
                      ? 'border-error focus:border-error'
                      : 'border-outline-variant/60 focus:border-pastel-sage'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-outline hover:text-espresso cursor-pointer"
                  aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                >
                  <span className="material-symbols-outlined text-[19px]">
                    {showPassword ? 'visibility_off' : 'visibility'}
                  </span>
                </button>
              </div>
              {errors.password && (
                <p className="text-xs text-error font-medium flex items-center gap-1 pt-0.5">
                  <span className="material-symbols-outlined text-[15px]">error</span>
                  <span>{errors.password}</span>
                </p>
              )}
            </div>

            {authError && (
              <div
                role="alert"
                className="rounded-2xl border border-[#F5B5B0] bg-[#FDECEC] px-4 py-3 text-xs text-[#912018] font-medium flex items-start gap-2.5 leading-relaxed"
              >
                <span className="material-symbols-outlined text-[18px] text-[#C93B32] shrink-0 mt-0.5">
                  block
                </span>
                <span>{authError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3.5 rounded-2xl bg-pastel-sage hover:bg-pastel-sage-hover text-[#132216] font-bold text-sm transition-all shadow-xs cursor-pointer flex items-center justify-center gap-2 mt-2 disabled:opacity-60"
            >
              <span>
                {submitting
                  ? 'Đang xác thực...'
                  : needsStaffSetup
                  ? 'Kích hoạt tài khoản Nhân viên'
                  : 'Tiếp tục'}
              </span>
              <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
            </button>

            {mode === 'login' && (
              <p className="text-[11px] text-center text-on-surface-variant pt-1">
                Quầy nhân viên: đăng nhập bằng SĐT{' '}
                <button
                  type="button"
                  onClick={() => {
                    setPhone('0909999999');
                    setPassword('');
                    setErrors({});
                  }}
                  className="font-mono-num font-bold text-primary hover:underline cursor-pointer"
                >
                  0909999999
                </button>{' '}
                để vào Staff Dashboard.
              </p>
            )}
          </form>

          {/* Divider */}
          <div className="relative flex items-center justify-center">
            <div className="border-t border-outline-variant/50 w-full" />
            <span className="px-3 bg-surface-container-lowest text-[11px] font-medium text-on-surface-variant whitespace-nowrap">
              Hoặc đăng nhập bằng
            </span>
            <div className="border-t border-outline-variant/50 w-full" />
          </div>

          {/* Google / Facebook Social Login */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSocialLogin('google')}
              className="py-2.5 px-3 rounded-2xl border border-outline-variant/60 bg-zen-beige/50 hover:bg-zen-beige text-xs font-semibold text-espresso transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M12 10.2v3.9h5.4c-.2 1.2-1.4 3.6-5.4 3.6-3.2 0-5.9-2.7-5.9-6s2.7-6 5.9-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.2 14.6 2.3 12 2.3 6.6 2.3 2.3 6.6 2.3 12S6.6 21.7 12 21.7c6.9 0 9.6-4.8 9.6-7.3 0-.5 0-.9-.1-1.3H12z"
                />
              </svg>
              <span>Google</span>
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSocialLogin('facebook')}
              className="py-2.5 px-3 rounded-2xl border border-outline-variant/60 bg-zen-beige/50 hover:bg-zen-beige text-xs font-semibold text-espresso transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#1877F2"
                  d="M22 12.07C22 6.51 17.52 2 12 2S2 6.51 2 12.07c0 5.02 3.66 9.18 8.44 9.93v-7.03H7.9v-2.9h2.54V9.85c0-2.52 1.49-3.91 3.78-3.91 1.1 0 2.24.2 2.24.2v2.47h-1.26c-1.24 0-1.63.77-1.63 1.56v1.89h2.77l-.44 2.9h-2.33V22c4.78-.75 8.43-4.91 8.43-9.93z"
                />
              </svg>
              <span>Facebook</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
