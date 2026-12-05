import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ABDailyTrendPoint, ABGroupMetrics } from '../../types';
import { formatVnd } from '../../data/dauData';

interface ABComparisonChartProps {
  groupA: ABGroupMetrics;
  groupB: ABGroupMetrics;
  dailyTrend: ABDailyTrendPoint[];
}

export const ABComparisonChart: React.FC<ABComparisonChartProps> = ({
  groupA,
  groupB,
  dailyTrend,
}) => {
  const rateBarData = [
    {
      metric: 'CTR (%)',
      'Nhóm A': Number(groupA.ctr.toFixed(2)),
      'Nhóm B': Number(groupB.ctr.toFixed(2)),
    },
    {
      metric: 'Conversion Rate (%)',
      'Nhóm A': Number(groupA.conversionRate.toFixed(2)),
      'Nhóm B': Number(groupB.conversionRate.toFixed(2)),
    },
  ];

  const totalConvRate = groupA.conversionRate + groupB.conversionRate;
  const totalConversions = groupA.conversions + groupB.conversions;

  const pieData =
    totalConvRate > 0
      ? [
          {
            name: 'Nhóm A (Conversion Rate)',
            value: Number(groupA.conversionRate.toFixed(2)),
            color: '#2C4C35',
          },
          {
            name: 'Nhóm B (Conversion Rate)',
            value: Number(groupB.conversionRate.toFixed(2)),
            color: '#8C7A6B',
          },
        ]
      : totalConversions > 0
      ? [
          { name: 'Nhóm A (Đơn hàng)', value: groupA.conversions, color: '#2C4C35' },
          { name: 'Nhóm B (Đơn hàng)', value: groupB.conversions, color: '#8C7A6B' },
        ]
      : [];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* 1. BAR CHART: SO SÁNH CTR VÀ CONVERSION RATE */}
        <div className="bg-white border border-[#E4DDD0] rounded-2xl p-5 space-y-3">
          <div>
            <h4 className="font-display text-base font-bold text-espresso">
              Biểu đồ cột: So sánh CTR &amp; Conversion Rate (%)
            </h4>
            <p className="text-xs text-on-surface-variant">
              Đo lường tỷ lệ nhấp vào món gợi ý và tỷ lệ chuyển đổi mua hàng giữa Nhóm A và Nhóm B
            </p>
          </div>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={rateBarData}
                margin={{ top: 10, right: 16, left: 0, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#EFE9DD" />
                <XAxis
                  dataKey="metric"
                  tick={{ fill: '#2B2118', fontSize: 12 }}
                  axisLine={{ stroke: '#DFD7C8' }}
                />
                <YAxis
                  tick={{ fill: '#57534E', fontSize: 11 }}
                  axisLine={{ stroke: '#DFD7C8' }}
                  unit="%"
                />
                <Tooltip
                  formatter={(value: unknown) => `${Number(value ?? 0).toFixed(2)}%`}
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #E4DDD0',
                    backgroundColor: '#FFFFFF',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar
                  dataKey="Nhóm A"
                  fill="#2C4C35"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={56}
                />
                <Bar
                  dataKey="Nhóm B"
                  fill="#8C7A6B"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={56}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 2. PIE CHART: TỶ LỆ CHUYỂN ĐỔI GIỮA NHÓM A VÀ NHÓM B */}
        <div className="bg-white border border-[#E4DDD0] rounded-2xl p-5 space-y-3">
          <div>
            <h4 className="font-display text-base font-bold text-espresso">
              Biểu đồ tròn: So sánh Conversion Rate Nhóm A vs Nhóm B
            </h4>
            <p className="text-xs text-on-surface-variant">
              Tỷ trọng đóng góp hiệu quả chuyển đổi giữa hai nhóm thử nghiệm
            </p>
          </div>
          {pieData.length === 0 ? (
            <div className="h-[260px] flex items-center justify-center rounded-xl bg-[#FAF7F2] border border-[#EFE9DD] text-xs text-on-surface-variant px-4 text-center">
              Chưa phát sinh lượt chuyển đổi mua hàng trong kỳ thống kê này.
            </div>
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="48%"
                    innerRadius={52}
                    outerRadius={88}
                    paddingAngle={3}
                    label={({ value }) =>
                      totalConvRate > 0 ? `${Number(value).toFixed(2)}%` : `${value}`
                    }
                  >
                    {pieData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value: unknown) =>
                      totalConvRate > 0 ? `${Number(value ?? 0).toFixed(2)}%` : `${value} đơn`
                    }
                    contentStyle={{
                      borderRadius: '12px',
                      border: '1px solid #E4DDD0',
                      backgroundColor: '#FFFFFF',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* 3. LINE CHART: XU HƯỚNG DOANH THU THEO NGÀY */}
      <div className="bg-white border border-[#E4DDD0] rounded-2xl p-5 space-y-3">
        <div>
          <h4 className="font-display text-base font-bold text-espresso">
            Biểu đồ đường: Xu hướng doanh thu theo ngày (Nhóm A vs Nhóm B)
          </h4>
          <p className="text-xs text-on-surface-variant">
            Theo dõi giá trị đơn hàng phát sinh từ người dùng thuộc từng nhóm theo từng ngày
          </p>
        </div>
        <div className="h-[270px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={dailyTrend}
              margin={{ top: 10, right: 16, left: 10, bottom: 4 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#EFE9DD" />
              <XAxis
                dataKey="date"
                tick={{ fill: '#57534E', fontSize: 11 }}
                axisLine={{ stroke: '#DFD7C8' }}
              />
              <YAxis
                tick={{ fill: '#57534E', fontSize: 11 }}
                axisLine={{ stroke: '#DFD7C8' }}
                tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`}
              />
              <Tooltip
                formatter={(value: unknown) => formatVnd(Number(value ?? 0))}
                contentStyle={{
                  borderRadius: '12px',
                  border: '1px solid #E4DDD0',
                  backgroundColor: '#FFFFFF',
                  fontSize: '12px',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Line
                type="monotone"
                dataKey="revenueA"
                name="Doanh thu Nhóm A"
                stroke="#2C4C35"
                strokeWidth={2.5}
                dot={{ r: 3.5, fill: '#2C4C35' }}
                activeDot={{ r: 5 }}
              />
              <Line
                type="monotone"
                dataKey="revenueB"
                name="Doanh thu Nhóm B"
                stroke="#C78B4E"
                strokeWidth={2.5}
                dot={{ r: 3.5, fill: '#C78B4E' }}
                activeDot={{ r: 5 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};
