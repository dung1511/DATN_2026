import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  FlaskConical,
  KeyRound,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import {
  ABAlgorithmType,
  ABTestingConfig,
  ABTestingStatsResponse,
} from '../../types';
import { ADMIN_CREDENTIALS } from '../../data/adminConfig';
import { formatVnd } from '../../data/dauData';
import { ABConfigPanel } from './ABConfigPanel';
import { ABStatsCard } from './ABStatsCard';
import { ABComparisonChart } from './ABComparisonChart';

interface ABTestingDashboardProps {
  adminToken: string | null;
  onAdminAuthenticated?: (
    user: { id: string; name: string; phone: string; role: 'staff' | 'admin' },
    token: string
  ) => void;
  onClearAdminToken?: () => void;
  onNotify: (msg: string) => void;
}

const DEFAULT_AB_CONFIG: ABTestingConfig = {
  isActive: false,
  groupAAlgorithm: 'hybrid',
  groupBAlgorithm: 'bestseller_only',
  splitRatio: 50,
};

type ABPeriod = '7d' | '30d' | 'all';

const PERIOD_OPTIONS: Array<{ id: ABPeriod; label: string }> = [
  { id: '7d', label: '7 ngày' },
  { id: '30d', label: '30 ngày' },
  { id: 'all', label: 'Toàn thời gian' },
];

export const ABTestingDashboard: React.FC<ABTestingDashboardProps> = ({
  adminToken,
  onAdminAuthenticated,
  onClearAdminToken,
  onNotify,
}) => {
  const [period, setPeriod] = useState<ABPeriod>('7d');
  const [config, setConfig] = useState<ABTestingConfig>(DEFAULT_AB_CONFIG);
  const [assignmentCounts, setAssignmentCounts] = useState<{
    A: number;
    B: number;
    control: number;
  }>({ A: 0, B: 0, control: 0 });
  const [stats, setStats] = useState<ABTestingStatsResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastUpdatedLabel, setLastUpdatedLabel] = useState<string>('');

  // Inline passcode unlock fallback when adminToken is missing / expired
  const [unlockPasscode, setUnlockPasscode] = useState<string>(ADMIN_CREDENTIALS.password);
  const [unlocking, setUnlocking] = useState<boolean>(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);

  const fetchABData = useCallback(
    async (silent = false) => {
      if (!adminToken) {
        setLoading(false);
        return;
      }
      if (!silent) setLoading(true);
      setErrorMsg(null);
      try {
        const headers = { Authorization: `Bearer ${adminToken}` };
        const [cfgRes, statsRes] = await Promise.all([
          fetch('/api/admin/ab-testing/config', { headers }),
          fetch(`/api/admin/ab-testing/stats?period=${period}`, { headers }),
        ]);

        if (cfgRes.status === 401 || cfgRes.status === 403 || statsRes.status === 401 || statsRes.status === 403) {
          onClearAdminToken?.();
          setErrorMsg('Phiên xác thực Quản trị viên đã hết hạn. Vui lòng nhập mật khẩu để mở khóa.');
          return;
        }

        if (!cfgRes.ok || !statsRes.ok) {
          throw new Error('Không thể tải dữ liệu đo lường A/B Testing.');
        }

        const cfgJson = await cfgRes.json();
        const statsJson: ABTestingStatsResponse = await statsRes.json();

        if (cfgJson.config) setConfig(cfgJson.config);
        if (cfgJson.assignmentCounts) setAssignmentCounts(cfgJson.assignmentCounts);
        setStats(statsJson);
        setLastUpdatedLabel(new Date().toLocaleTimeString('vi-VN'));
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Lỗi kết nối máy chủ khi tải dữ liệu A/B.'
        );
      } finally {
        setLoading(false);
      }
    },
    [adminToken, onClearAdminToken, period]
  );

  useEffect(() => {
    void fetchABData(false);
  }, [fetchABData]);

  // Realtime polling mỗi 10 giây khi tab A/B Testing đang mở
  useEffect(() => {
    if (!adminToken) return;
    const timer = window.setInterval(() => {
      void fetchABData(true);
    }, 10000);
    return () => window.clearInterval(timer);
  }, [adminToken, fetchABData]);

  const handleToggleActive = async () => {
    if (!adminToken || saving) return;
    const nextIsActive = !config.isActive;
    setSaving(true);
    try {
      const res = await fetch('/api/admin/ab-testing/config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          isActive: nextIsActive,
          groupAAlgorithm: config.groupAAlgorithm,
          groupBAlgorithm: config.groupBAlgorithm,
          splitRatio: config.splitRatio,
        }),
      });
      if (res.status === 401 || res.status === 403) {
        onClearAdminToken?.();
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Không thể bật/tắt A/B Testing.');

      setConfig(data.config);
      if (data.assignmentCounts) setAssignmentCounts(data.assignmentCounts);
      onNotify(
        nextIsActive
          ? `Đã bật A/B Testing! Đã phân bổ ${data.assignedUsersCount || 0} người dùng vào Nhóm A/B.`
          : 'Đã tạm tắt A/B Testing.'
      );
      await fetchABData(true);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể cập nhật trạng thái A/B.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveConfig = async (payload: {
    groupAAlgorithm: ABAlgorithmType;
    groupBAlgorithm: ABAlgorithmType;
    splitRatio: number;
    reassignAll: boolean;
  }) => {
    if (!adminToken) return;
    setSaving(true);
    try {
      const res = await fetch('/api/admin/ab-testing/config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          isActive: config.isActive,
          ...payload,
        }),
      });
      if (res.status === 401 || res.status === 403) {
        onClearAdminToken?.();
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Lưu cấu hình A/B Testing thất bại.');

      setConfig(data.config);
      if (data.assignmentCounts) setAssignmentCounts(data.assignmentCounts);
      onNotify(
        payload.reassignAll
          ? `Đã lưu cấu hình và chia lại ${data.assignedUsersCount || 0} người dùng theo tỷ lệ ${payload.splitRatio}/${100 - payload.splitRatio}.`
          : 'Đã lưu cấu hình A/B Testing thành công.'
      );
      await fetchABData(true);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể lưu cấu hình A/B Testing.');
    } finally {
      setSaving(false);
    }
  };

  const handleUnlockAdminSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setUnlocking(true);
    setUnlockError(null);
    try {
      let res = await fetch('/api/auth/admin-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: ADMIN_CREDENTIALS.phone,
          password: unlockPasscode,
        }),
      });
      let data = await res.json();
      if (res.status === 428 && data.needsSetup) {
        res = await fetch('/api/auth/admin-setup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            phone: ADMIN_CREDENTIALS.phone,
            password: unlockPasscode,
          }),
        });
        data = await res.json();
      }
      if (!res.ok || !data.token || !data.user) {
        setUnlockError(data.error || 'Mật khẩu quản trị không chính xác.');
        return;
      }
      onAdminAuthenticated?.(data.user, data.token);
      onNotify('Đã xác thực phiên Quản trị viên cho bảng A/B Testing.');
    } catch {
      setUnlockError('Không thể kết nối máy chủ xác thực.');
    } finally {
      setUnlocking(false);
    }
  };

  if (!adminToken) {
    return (
      <div className="bg-white border border-[#E4DDD0] rounded-2xl p-6 sm:p-8 max-w-lg mx-auto space-y-5">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#F2F7F3] border border-[#C7D8CB] flex items-center justify-center text-[#2C4C35] shrink-0">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-lg font-bold text-espresso">
              Xác thực phiên Quản trị cho A/B Testing
            </h2>
            <p className="text-xs text-on-surface-variant mt-1">
              API đo lường yêu cầu chữ ký phiên Quản trị viên. Nhập mật khẩu Admin (SĐT{' '}
              <span className="font-mono-num font-semibold text-espresso">
                {ADMIN_CREDENTIALS.phone}
              </span>
              ) để đồng bộ dữ liệu trực tiếp từ máy chủ.
            </p>
          </div>
        </div>

        <form onSubmit={handleUnlockAdminSession} className="space-y-3">
          <div>
            <label
              htmlFor="ab-admin-unlock-pass"
              className="block text-xs font-semibold text-espresso mb-1.5"
            >
              Mật khẩu Quản trị viên
            </label>
            <input
              id="ab-admin-unlock-pass"
              type="password"
              value={unlockPasscode}
              onChange={(e) => setUnlockPasscode(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF7F2] border border-[#DFD7C8] text-sm font-mono-num text-espresso focus:outline-none focus:border-[#2C4C35]"
              placeholder="Nhập mật khẩu quản trị..."
              required
            />
          </div>

          {unlockError && (
            <p className="text-xs font-medium text-[#9E2A2B]">{unlockError}</p>
          )}

          <button
            type="submit"
            disabled={unlocking}
            className="w-full min-h-[42px] px-4 py-2.5 rounded-xl bg-[#2C4C35] hover:bg-[#1f3726] disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            {unlocking && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>Mở khóa A/B Testing Dashboard</span>
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* HEADER BAR + TOGGLE + TIME FILTER */}
      <div className="bg-white border border-[#E4DDD0] rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#2C4C35] text-white flex items-center justify-center shrink-0">
                <FlaskConical className="w-4 h-4" />
              </div>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-espresso">
                Đo lường hiệu quả thuật toán (A/B Testing)
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-on-surface-variant">
              So sánh trực tiếp tỷ lệ nhấp (CTR), tỷ lệ chuyển đổi (CR) và doanh thu giữa các chiến lược gợi ý trên MySQL.
            </p>
          </div>

          {/* Toggle Bật/Tắt A/B Testing */}
          <div className="flex items-center gap-3 px-4 py-2.5 rounded-xl bg-[#FAF7F2] border border-[#E4DDD0]">
            <div className="text-right">
              <p className="text-xs font-bold text-espresso">
                {config.isActive ? 'Đang chạy thử nghiệm' : 'Đang tạm tắt'}
              </p>
              <p className="text-[11px] text-on-surface-variant">
                {config.isActive ? 'Chia nhóm A/B tự động' : 'Toàn bộ dùng Hybrid chuẩn'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={config.isActive}
              aria-label="Bật hoặc tắt A/B Testing"
              disabled={saving}
              onClick={handleToggleActive}
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors cursor-pointer disabled:opacity-60 ${
                config.isActive
                  ? 'bg-[#2C4C35] border-[#2C4C35]'
                  : 'bg-[#D6CFC2] border-[#C5BCAE]'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                  config.isActive ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </div>

        <div className="pt-3 border-t border-[#F0EAE0] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold text-on-surface-variant mr-1">
              Khoảng thời gian:
            </span>
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPeriod(opt.id)}
                className={`px-3.5 py-2 min-h-[38px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  period === opt.id
                    ? 'bg-[#2C4C35] text-white'
                    : 'bg-[#F4EEE3] text-espresso hover:bg-[#EAE1D2]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3">
            {lastUpdatedLabel && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-mono-num text-on-surface-variant">
                <Activity className="w-3.5 h-3.5 text-[#2C4C35]" />
                Tự làm mới 10s · {lastUpdatedLabel}
              </span>
            )}
            <button
              type="button"
              onClick={() => fetchABData(false)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DFD7C8] bg-white hover:bg-[#FAF7F2] text-xs font-semibold text-espresso cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Làm mới</span>
            </button>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-xl bg-[#FAF0ED] border border-[#E6C9C2] text-xs sm:text-sm text-[#9E2A2B] flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* CONFIGURATION PANEL */}
      <ABConfigPanel
        config={config}
        assignmentCounts={assignmentCounts}
        saving={saving}
        onSaveConfig={handleSaveConfig}
      />

      {/* LOADING / EMPTY STATE / STATS + CHARTS */}
      {loading && !stats ? (
        <div className="bg-white border border-[#E4DDD0] rounded-2xl p-10 flex flex-col items-center justify-center gap-3 text-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#2C4C35]" />
          <p className="text-sm text-on-surface-variant">
            Đang tổng hợp dữ liệu A/B Testing từ MySQL...
          </p>
        </div>
      ) : !stats || !stats.hasEnoughData ? (
        <div className="bg-[#FAF7F2] border border-[#E4DDD0] rounded-2xl p-8 sm:p-10 text-center space-y-2">
          <p className="font-display text-base sm:text-lg font-bold text-espresso">
            Chưa có đủ dữ liệu để so sánh. Hãy bật A/B Testing và chờ thêm.
          </p>
          <p className="text-xs text-on-surface-variant max-w-xl mx-auto">
            Khi khách hàng truy cập Trang chủ, Thực đơn hoặc trang Dành riêng cho bạn, hệ thống sẽ ghi nhận lượt hiển thị, lượt click và đơn hàng tương ứng cho Nhóm A và Nhóm B.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* KPI COMPARISON CARDS */}
          <ABStatsCard
            groupA={stats.groupA}
            groupB={stats.groupB}
            groupAAlgorithm={stats.config.groupAAlgorithm}
            groupBAlgorithm={stats.config.groupBAlgorithm}
            deltas={stats.deltas}
          />

          {/* RECHARTS VISUALIZATIONS (Bar, Pie, Line) */}
          <ABComparisonChart
            groupA={stats.groupA}
            groupB={stats.groupB}
            dailyTrend={stats.dailyTrend}
          />

          {/* DETAILED COMPARISON TABLE */}
          <div className="bg-white border border-[#E4DDD0] rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#EFE9DD] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="font-display text-base font-bold text-espresso">
                  Bảng chi tiết chỉ số Nhóm A vs Nhóm B
                </h4>
                <p className="text-xs text-on-surface-variant">
                  Đối chiếu trực tiếp từng chỉ số đo lường hiệu quả trong kỳ đã chọn
                </p>
              </div>
              <span className="font-mono-num text-xs text-on-surface-variant">
                Tổng hiển thị: {(stats.groupA.impressions + stats.groupB.impressions).toLocaleString('vi-VN')}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#EFE9DD] bg-[#FAF7F2] text-xs font-semibold text-on-surface-variant">
                    <th className="py-3 px-5">Chỉ số</th>
                    <th className="py-3 px-5 text-right text-[#2C4C35]">Nhóm A</th>
                    <th className="py-3 px-5 text-right text-[#57534E]">Nhóm B</th>
                    <th className="py-3 px-5 text-right">Chênh lệch (A vs B)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EAE0] text-xs sm:text-sm">
                  <tr className="hover:bg-[#FAF7F2]/70">
                    <td className="py-3 px-5 font-semibold text-espresso">Lượt hiển thị (Impressions)</td>
                    <td className="py-3 px-5 text-right font-mono-num font-semibold text-espresso">
                      {stats.groupA.impressions.toLocaleString('vi-VN')}
                    </td>
                    <td className="py-3 px-5 text-right font-mono-num text-espresso">
                      {stats.groupB.impressions.toLocaleString('vi-VN')}
                    </td>
                    <td className="py-3 px-5 text-right font-mono-num text-on-surface-variant">
                      {stats.groupA.impressions - stats.groupB.impressions >= 0 ? '+' : ''}
                      {(stats.groupA.impressions - stats.groupB.impressions).toLocaleString('vi-VN')}
                    </td>
                  </tr>
                  <tr className="hover:bg-[#FAF7F2]/70">
                    <td className="py-3 px-5 font-semibold text-espresso">Lượt click (Clicks)</td>
                    <td className="py-3 px-5 text-right font-mono-num font-semibold text-espresso">
                      {stats.groupA.clicks.toLocaleString('vi-VN')}
                    </td>
                    <td className="py-3 px-5 text-right font-mono-num text-espresso">
                      {stats.groupB.clicks.toLocaleString('vi-VN')}
                    </td>
                    <td className="py-3 px-5 text-right font-mono-num text-on-surface-variant">
                      {stats.groupA.clicks - stats.groupB.clicks >= 0 ? '+' : ''}
                      {(stats.groupA.clicks - stats.groupB.clicks).toLocaleString('vi-VN')}
                    </td>
                  </tr>
                  <tr className="hover:bg-[#FAF7F2]/70">
                    <td className="py-3 px-5 font-semibold text-espresso">Đơn hàng từ gợi ý</td>
                    <td className="py-3 px-5 text-right font-mono-num font-semibold text-[#2C4C35]">
                      {stats.groupA.conversions.toLocaleString('vi-VN')}
                    </td>
                    <td className="py-3 px-5 text-right font-mono-num text-espresso">
                      {stats.groupB.conversions.toLocaleString('vi-VN')}
                    </td>
                    <td className="py-3 px-5 text-right font-mono-num text-on-surface-variant">
                      {stats.groupA.conversions - stats.groupB.conversions >= 0 ? '+' : ''}
                      {(stats.groupA.conversions - stats.groupB.conversions).toLocaleString('vi-VN')}
                    </td>
                  </tr>
                  <tr className="hover:bg-[#FAF7F2]/70">
                    <td className="py-3 px-5 font-semibold text-espresso">CTR (Tỷ lệ nhấp)</td>
                    <td className="py-3 px-5 text-right font-mono-num font-bold text-[#2C4C35]">
                      {stats.groupA.ctr.toFixed(2)}%
                    </td>
                    <td className="py-3 px-5 text-right font-mono-num font-semibold text-[#57534E]">
                      {stats.groupB.ctr.toFixed(2)}%
                    </td>
                    <td className="py-3 px-5 text-right font-mono-num font-bold text-[#2C4C35]">
                      {stats.deltas.ctrPercentDiff >= 0 ? '+' : ''}
                      {stats.deltas.ctrPercentDiff.toFixed(1)}%
                    </td>
                  </tr>
                  <tr className="hover:bg-[#FAF7F2]/70">
                    <td className="py-3 px-5 font-semibold text-espresso">Conversion Rate (CR)</td>
                    <td className="py-3 px-5 text-right font-mono-num font-bold text-[#2C4C35]">
                      {stats.groupA.conversionRate.toFixed(2)}%
                    </td>
                    <td className="py-3 px-5 text-right font-mono-num font-semibold text-[#57534E]">
                      {stats.groupB.conversionRate.toFixed(2)}%
                    </td>
                    <td className="py-3 px-5 text-right font-mono-num font-bold text-[#2C4C35]">
                      {stats.deltas.conversionPercentDiff >= 0 ? '+' : ''}
                      {stats.deltas.conversionPercentDiff.toFixed(1)}%
                    </td>
                  </tr>
                  <tr className="hover:bg-[#FAF7F2]/70">
                    <td className="py-3 px-5 font-semibold text-espresso">Doanh thu phát sinh</td>
                    <td className="py-3 px-5 text-right font-mono-num font-bold text-espresso">
                      {formatVnd(stats.groupA.revenue)}
                    </td>
                    <td className="py-3 px-5 text-right font-mono-num font-semibold text-espresso">
                      {formatVnd(stats.groupB.revenue)}
                    </td>
                    <td className="py-3 px-5 text-right font-mono-num font-bold text-[#B45309]">
                      {stats.deltas.revenuePercentDiff >= 0 ? '+' : ''}
                      {stats.deltas.revenuePercentDiff.toFixed(1)}%
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* CONCLUSION BANNER */}
          <div className="bg-[#F2F7F3] border border-[#C7D8CB] rounded-2xl p-5 flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#2C4C35] text-white flex items-center justify-center shrink-0 mt-0.5">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h4 className="font-display text-sm sm:text-base font-bold text-[#1D3524]">
                Kết luận &amp; Đề xuất vận hành
              </h4>
              <p className="text-xs sm:text-sm text-[#2C4C35] leading-relaxed">
                {stats.conclusion}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
