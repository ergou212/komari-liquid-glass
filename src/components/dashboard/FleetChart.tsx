import { useState } from "react";
import { useTranslation } from "react-i18next";
import { GlassSegmentedControl } from "@/components/glass";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import { formatSpeed } from "@/utils/unitHelper";
import { MonitoringChart, type ChartSeries } from "./MonitoringChart";
import { useFleetHistory, type FleetRange } from "./useFleetHistory";

/**
 * 舰队趋势图：CPU / 内存 / 网络 / 负载 × 时间范围（实时 · 1h · 6h · 24h · 7d）
 * 时间切换使用 Liquid Glass Segmented Capsule（Dinggao 03）。
 */

type Metric = "cpu" | "mem" | "net" | "load";

export function FleetChart() {
  const { t } = useTranslation();
  const [range, setRange] = useLocalStorage<FleetRange>("lg.fleetRange", "live");
  const [metric, setMetric] = useState<Metric>("cpu");
  const { points, loading, error, spanHours } = useFleetHistory(range);

  const series: Record<Metric, ChartSeries[]> = {
    cpu: [{ key: "cpu", label: t("lg.chart.cpuAvg", "平均 CPU"), color: "var(--lg-chart-1)" }],
    mem: [{ key: "mem", label: t("lg.chart.memory", "内存使用率"), color: "var(--lg-chart-4)" }],
    net: [
      { key: "down", label: t("lg.chart.down", "下行"), color: "var(--lg-chart-2)" },
      { key: "up", label: t("lg.chart.up", "上行"), color: "var(--lg-chart-1)" },
    ],
    load: [{ key: "load", label: t("lg.chart.load", "平均负载"), color: "var(--lg-chart-3)" }],
  };
  const fmt: Record<Metric, (v: number) => string> = {
    cpu: (v) => `${v.toFixed(v < 10 ? 1 : 0)}%`,
    mem: (v) => `${v.toFixed(v < 10 ? 1 : 0)}%`,
    net: (v) => formatSpeed(Math.max(0, v)),
    load: (v) => v.toFixed(2),
  };
  const domain: Record<Metric, [number, number | "auto"]> = {
    cpu: [0, 100],
    mem: [0, 100],
    net: [0, "auto"],
    load: [0, "auto"],
  };
  const latest = points.length ? points[points.length - 1] : null;
  const headline = (() => {
    if (!latest) return "—";
    if (metric === "net") return `↑ ${formatSpeed(latest.up ?? 0)}  ↓ ${formatSpeed(latest.down ?? 0)}`;
    const v = latest[metric];
    return v == null ? "—" : fmt[metric](v);
  })();

  return (
    <section className="lg-card lg-chart-card">
      <div className="lg-chart-head">
        <div>
          <div className="lg-eyebrow">{t("lg.chart.fleet", "全部服务器 · 趋势")}</div>
          <div className="lg-chart-headline lg-num">{headline}</div>
        </div>
        <div className="lg-chart-controls">
          <GlassSegmentedControl
            size="sm"
            aria-label={t("lg.chart.metric", "指标")}
            value={metric}
            onChange={setMetric}
            options={[
              { value: "cpu", label: "CPU" },
              { value: "mem", label: t("nodeCard.ram", "内存") },
              { value: "net", label: t("lg.chart.network", "网络") },
              { value: "load", label: t("lg.chart.loadShort", "负载") },
            ]}
          />
          <GlassSegmentedControl
            size="sm"
            aria-label={t("lg.chart.range", "时间范围")}
            value={range}
            onChange={setRange}
            options={[
              { value: "live", label: t("lg.range.live", "实时") },
              { value: "1h", label: "1h" },
              { value: "6h", label: "6h" },
              { value: "24h", label: "24h" },
              { value: "7d", label: "7d" },
            ]}
          />
        </div>
      </div>
      <MonitoringChart
        data={points}
        series={series[metric]}
        formatValue={fmt[metric]}
        yDomain={domain[metric]}
        spanHours={spanHours}
        height={240}
        emptyText={
          error
            ? `${t("lg.chart.error", "加载失败")}: ${error}`
            : loading
              ? t("lg.chart.loading", "正在加载历史数据…")
              : range === "live"
                ? t("lg.chart.collecting", "正在收集实时数据（每 2 秒一个点）…")
                : t("lg.chart.noData", "该时间范围内没有数据")
        }
      />
      {range === "live" && (
        <div className="lg-caption" style={{ marginTop: 6 }}>
          {t("lg.chart.liveNote", "实时曲线从打开页面起记录；更长的范围来自服务端历史指标。")}
        </div>
      )}
    </section>
  );
}

export default FleetChart;
