import { memo, useId, useMemo } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

/**
 * Apple Health / macOS 活动监视器风格的监控图表（Recharts）
 * - 1.5px 细线 + 自上而下淡出的面积填充
 * - 只有水平虚线网格（3 条），无竖线、无边框
 * - 等宽数字刻度；玻璃材质悬停提示
 * - 数据刷新不播放入场动画（isAnimationActive=false），避免实时刷新闪烁
 */

export type ChartSeries = {
  key: string;
  label: string;
  color: string;
  /** 面积填充（默认 true） */
  fill?: boolean;
};

export type ChartPoint = { t: number } & Record<string, number | null>;

type Props = {
  data: ChartPoint[];
  series: ChartSeries[];
  height?: number;
  yDomain?: [number | "auto" | "dataMin" | "dataMax", number | "auto" | "dataMin" | "dataMax"];
  formatValue: (v: number) => string;
  /** 横轴时间格式：跨度 > 24h 显示日期 */
  spanHours?: number;
  syncId?: string;
  emptyText?: string;
};

function fmtTime(t: number, spanHours: number) {
  const d = new Date(t);
  if (spanHours > 24) return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:00`;
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}${
    spanHours < 0.5 ? `:${String(d.getSeconds()).padStart(2, "0")}` : ""
  }`;
}

const GlassTooltip = ({
  active,
  payload,
  label,
  series,
  formatValue,
  spanHours,
}: {
  active?: boolean;
  payload?: { dataKey: string; value: number | null }[];
  label?: number;
  series: ChartSeries[];
  formatValue: (v: number) => string;
  spanHours: number;
}) => {
  if (!active || !payload?.length || label == null) return null;
  const d = new Date(label);
  return (
    <div className="lg-chart-tip lg-glass lg-glass-strong">
      <div className="lg-chart-tip-time lg-num">
        {spanHours > 24 ? `${d.toLocaleDateString()} ` : ""}
        {d.toLocaleTimeString()}
      </div>
      {series.map((s) => {
        const p = payload.find((x) => x.dataKey === s.key);
        return (
          <div key={s.key} className="lg-chart-tip-row">
            <span className="lg-chart-tip-dot" style={{ background: s.color }} />
            <span className="flex-1">{s.label}</span>
            <span className="lg-num font-semibold">{p?.value == null ? "—" : formatValue(p.value)}</span>
          </div>
        );
      })}
    </div>
  );
};

export const MonitoringChart = memo(function MonitoringChart({
  data,
  series,
  height = 220,
  yDomain = [0, "auto"],
  formatValue,
  spanHours = 1,
  syncId,
  emptyText,
}: Props) {
  const gid = useId().replace(/:/g, "");
  const hasData = useMemo(
    () => data.some((p) => series.some((s) => p[s.key] != null && Number.isFinite(p[s.key] as number))),
    [data, series],
  );
  return (
    <div className="lg-chart" style={{ height }}>
      {!hasData && emptyText && <div className="lg-chart-empty">{emptyText}</div>}
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} syncId={syncId}>
          <defs>
            {series.map((s) => (
              <linearGradient key={s.key} id={`${gid}-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={s.color} stopOpacity={0.22} />
                <stop offset="100%" stopColor={s.color} stopOpacity={0} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid vertical={false} strokeDasharray="2 4" stroke="var(--lg-chart-grid)" />
          <XAxis
            dataKey="t"
            type="number"
            scale="time"
            domain={["dataMin", "dataMax"]}
            tickFormatter={(t) => fmtTime(t, spanHours)}
            tick={{ fontSize: 11, fill: "var(--lg-chart-axis)" }}
            tickLine={false}
            axisLine={false}
            minTickGap={48}
            className="lg-num"
          />
          <YAxis
            domain={yDomain}
            width={56}
            tickCount={4}
            tickFormatter={(v) => formatValue(v)}
            tick={{ fontSize: 11, fill: "var(--lg-chart-axis)" }}
            tickLine={false}
            axisLine={false}
            className="lg-num"
          />
          <Tooltip
            cursor={{ stroke: "var(--lg-text-3)", strokeWidth: 1, strokeDasharray: "3 3" }}
            content={<GlassTooltip series={series} formatValue={formatValue} spanHours={spanHours} />}
            isAnimationActive={false}
          />
          {series.map((s) => (
            <Area
              key={s.key}
              type="monotone"
              dataKey={s.key}
              name={s.label}
              stroke={s.color}
              strokeWidth={1.6}
              fill={s.fill === false ? "transparent" : `url(#${gid}-${s.key})`}
              dot={false}
              activeDot={{ r: 3.5, strokeWidth: 2, stroke: "var(--lg-content)" }}
              isAnimationActive={false}
              connectNulls={false}
            />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
});

export default MonitoringChart;
