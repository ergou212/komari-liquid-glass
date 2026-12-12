import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { useRPC2Call } from "@/contexts/RPC2Context";
import { useNodeList } from "@/contexts/NodeListContext";
import { useLiveDataMeta } from "@/contexts/LiveDataContext";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import type { QueryMetricsResponse } from "@/types/metrics";
import Flag from "@/components/Flag";
import { GlassSegmentedControl, VernierScrubber } from "@/components/glass";
import { MonitoringChart, type ChartPoint, type ChartSeries } from "@/components/dashboard/MonitoringChart";
import { formatBytes, formatSpeed } from "@/utils/unitHelper";
import { useNodeListPolling } from "@/hooks/useNodeListPolling";
import "@/components/dashboard/dashboard.css";

/**
 * 历史记录：按节点对比服务端历史指标（public:queryMetrics，entity_ids = 选中的节点）。
 * - 时间窗：Magnetic Vernier Scrubber（Dinggao 08），1 小时 ~ 30 天
 * - 指标：CPU / 内存 / 磁盘 / 下行 / 上行 / 负载 / 连接数
 * 全部为真实数据；服务端没有数据的时段不补点（fill_empty=false）。
 */

type Metric = "cpu" | "mem" | "disk" | "in" | "out" | "load" | "tcp";
const METRIC_KEY: Record<Metric, string> = {
  cpu: "cpu.usage",
  mem: "memory.used",
  disk: "disk.used",
  in: "net.in.rate",
  out: "net.out.rate",
  load: "load.average",
  tcp: "connections.tcp",
};
const HOUR_STOPS = [1, 3, 6, 12, 24, 72, 168, 336, 720];
const MAX_SELECTED = 8;
const MAX_POINTS = 160;
const PALETTE = [
  "var(--lg-chart-1)",
  "var(--lg-chart-2)",
  "var(--lg-chart-3)",
  "var(--lg-chart-4)",
  "var(--lg-chart-5)",
  "var(--lg-chart-6)",
  "var(--lg-blue)",
  "var(--lg-orange)",
];

function fmtHours(h: number, t: TFunction) {
  if (h < 24) return t("lg.history.hours", { defaultValue: "{{n}} 小时", n: h });
  return t("lg.history.days", { defaultValue: "{{n}} 天", n: h / 24 });
}

export default function HistoryPage() {
  const { t } = useTranslation();
  const { call } = useRPC2Call();
  const { nodeList } = useNodeList();
  const { online } = useLiveDataMeta();
  useNodeListPolling();
  const [hours, setHours] = useLocalStorage<number>("lg.history.hours", 24);
  const [metric, setMetric] = useLocalStorage<Metric>("lg.history.metric", "cpu");
  const [picked, setPicked] = useLocalStorage<string[]>("lg.history.nodes", []);

  // 选中列表里剔除已不存在的节点；为空时默认取前 4 台（在线优先）
  const selected = useMemo(() => {
    if (!nodeList) return [] as string[];
    const exists = new Set(nodeList.map((n) => n.uuid));
    const valid = picked.filter((u) => exists.has(u));
    if (valid.length) return valid;
    const onlineSet = new Set(online ?? []);
    return [...nodeList]
      .sort((a, b) => Number(onlineSet.has(b.uuid)) - Number(onlineSet.has(a.uuid)) || a.weight - b.weight)
      .slice(0, 4)
      .map((n) => n.uuid);
  }, [nodeList, picked, online]);

  const toggle = (uuid: string) => {
    const cur = selected;
    if (cur.includes(uuid)) setPicked(cur.filter((u) => u !== uuid));
    else if (cur.length < MAX_SELECTED) setPicked([...cur, uuid]);
  };

  const [result, setResult] = useState<{ key: string; res: QueryMetricsResponse | null; error: string | null } | null>(null);
  const reqKey = `${metric}|${hours}|${selected.join(",")}`;
  useEffect(() => {
    if (!selected.length) return;
    let active = true;
    const end = new Date();
    const start = new Date(end.getTime() - hours * 3600 * 1000);
    call<unknown, QueryMetricsResponse>(
      "public:queryMetrics",
      {
        metric_keys: [METRIC_KEY[metric]],
        entity_ids: selected,
        start: start.toISOString(),
        end: end.toISOString(),
        max_points: MAX_POINTS,
        aggregation: "avg",
        fill_empty: false,
      },
      { timeout: 30000 },
    )
      .then((res) => active && setResult({ key: reqKey, res, error: null }))
      .catch((e) => active && setResult({ key: reqKey, res: null, error: e?.message || "Error" }));
    return () => {
      active = false;
    };
    // reqKey 已包含 metric / hours / selected
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [call, reqKey]);

  const nodeMap = useMemo(() => new Map((nodeList ?? []).map((n) => [n.uuid, n])), [nodeList]);
  const loading = selected.length > 0 && result?.key !== reqKey;
  const res = result?.key === reqKey ? result.res : null;
  const error = result?.key === reqKey ? result.error : null;

  const { data, series } = useMemo(() => {
    const bucketMs = Math.max(1000, (hours * 3600 * 1000) / MAX_POINTS);
    const rows = new Map<number, ChartPoint>();
    const series: ChartSeries[] = selected.map((uuid, i) => ({
      key: uuid,
      label: nodeMap.get(uuid)?.name ?? uuid.slice(0, 8),
      color: PALETTE[i % PALETTE.length],
      fill: selected.length <= 2,
    }));
    for (const s of res?.series ?? []) {
      const node = nodeMap.get(s.entity_id);
      for (const p of s.points ?? []) {
        if (p.value == null || !Number.isFinite(p.value)) continue;
        let v = p.value;
        if (metric === "mem") {
          if (!node?.mem_total) continue;
          v = (v / node.mem_total) * 100;
        } else if (metric === "disk") {
          if (!node?.disk_total) continue;
          v = (v / node.disk_total) * 100;
        }
        const k = Math.round(Date.parse(p.time) / bucketMs) * bucketMs;
        let row = rows.get(k);
        if (!row) {
          row = { t: k } as ChartPoint;
          rows.set(k, row);
        }
        row[s.entity_id] = v;
      }
    }
    const data = [...rows.values()].sort((a, b) => a.t - b.t);
    // 缺失值显式置 null，让曲线断开而不是连到 0
    for (const row of data) for (const u of selected) if (!(u in row)) row[u] = null;
    return { data, series };
  }, [res, selected, nodeMap, metric, hours]);

  const fmt: Record<Metric, (v: number) => string> = {
    cpu: (v) => `${v.toFixed(1)}%`,
    mem: (v) => `${v.toFixed(1)}%`,
    disk: (v) => `${v.toFixed(1)}%`,
    in: (v) => formatSpeed(Math.max(0, v)),
    out: (v) => formatSpeed(Math.max(0, v)),
    load: (v) => v.toFixed(2),
    tcp: (v) => Math.round(v).toString(),
  };
  const pctMetric = metric === "cpu" || metric === "mem" || metric === "disk";

  // 每台节点在窗口内的均值 / 峰值，表格对照
  const stats = useMemo(
    () =>
      selected.map((uuid) => {
        const vals = data.map((r) => r[uuid]).filter((v): v is number => v != null);
        const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
        const max = vals.length ? Math.max(...vals) : null;
        return { uuid, avg, max, n: vals.length };
      }),
    [data, selected],
  );

  return (
    <div className="lg-page">
      <div className="lg-page-head">
        <div>
          <h1 className="lg-page-title">{t("lg.nav.history", "历史记录")}</h1>
          <p className="lg-page-sub">
            {t("lg.history.desc", "对比各服务器的历史指标，数据来自服务端指标存储（按保留策略降采样）。")}
          </p>
        </div>
      </div>

      <section className="lg-card lg-history-controls">
        <div>
          <div className="lg-eyebrow">{t("lg.history.window", "时间窗")}</div>
          <div className="lg-window-readout lg-num">{fmtHours(hours, t)}</div>
        </div>
        <VernierScrubber
          stops={HOUR_STOPS}
          value={HOUR_STOPS.includes(hours) ? hours : 24}
          onChange={setHours}
          format={(h) => (h < 24 ? `${h}h` : `${h / 24}d`)}
          aria-label={t("lg.history.window", "时间窗")}
        />
      </section>

      <section className="lg-card lg-section">
        <div className="lg-section-head">
          <h2>{t("lg.history.nodes", "服务器")}</h2>
          <span className="lg-caption lg-num">
            {selected.length}/{MAX_SELECTED}
          </span>
        </div>
        <div className="lg-chip-list" role="group" aria-label={t("lg.history.nodes", "服务器")}>
          {(nodeList ?? []).map((n) => {
            const on = selected.includes(n.uuid);
            return (
              <button
                key={n.uuid}
                type="button"
                className="lg-chip"
                aria-pressed={on}
                onClick={() => toggle(n.uuid)}
                disabled={!on && selected.length >= MAX_SELECTED}
              >
                <Flag flag={n.region} size="4" />
                {n.name}
              </button>
            );
          })}
          {!nodeList?.length && <span className="lg-caption">{t("lg.history.noNodes", "暂无服务器")}</span>}
        </div>
      </section>

      <section className="lg-card lg-chart-card">
        <div className="lg-chart-head">
          <div className="lg-eyebrow">{t("lg.history.metric", "指标")}</div>
          <GlassSegmentedControl
            size="sm"
            aria-label={t("lg.history.metric", "指标")}
            value={metric}
            onChange={setMetric}
            options={[
              { value: "cpu", label: "CPU" },
              { value: "mem", label: t("nodeCard.ram", "内存") },
              { value: "disk", label: t("nodeCard.disk", "磁盘") },
              { value: "in", label: t("lg.chart.down", "下行") },
              { value: "out", label: t("lg.chart.up", "上行") },
              { value: "load", label: t("lg.chart.loadShort", "负载") },
              { value: "tcp", label: "TCP" },
            ]}
          />
        </div>
        <MonitoringChart
          data={data}
          series={series}
          formatValue={fmt[metric]}
          yDomain={pctMetric ? [0, 100] : [0, "auto"]}
          spanHours={hours}
          height={320}
          syncId="lg-history"
          emptyText={
            !selected.length
              ? t("lg.history.pick", "请选择至少一台服务器")
              : error
                ? `${t("lg.chart.error", "加载失败")}: ${error}`
                : loading
                  ? t("lg.chart.loading", "正在加载历史数据…")
                  : t("lg.chart.noData", "该时间范围内没有数据")
          }
        />
      </section>

      {selected.length > 0 && (
        <section className="lg-card lg-section">
          <div className="lg-section-head">
            <h2>{t("lg.history.summary", "窗口统计")}</h2>
          </div>
          <dl className="lg-kv">
            {stats.map((s, i) => {
              const node = nodeMap.get(s.uuid);
              return (
                <div key={s.uuid} style={{ display: "contents" }}>
                  <dt>
                    <span className="lg-chart-tip-dot" style={{ background: PALETTE[i % PALETTE.length] }} />{" "}
                    {node?.name ?? s.uuid}
                  </dt>
                  <dd className="lg-num">
                    {t("lg.history.avg", "均值")} {s.avg == null ? "—" : fmt[metric](s.avg)} · {t("lg.history.peak", "峰值")}{" "}
                    {s.max == null ? "—" : fmt[metric](s.max)}
                    {metric === "mem" && node?.mem_total ? ` / ${formatBytes(node.mem_total)}` : ""}
                    {metric === "disk" && node?.disk_total ? ` / ${formatBytes(node.disk_total)}` : ""}
                  </dd>
                </div>
              );
            })}
          </dl>
        </section>
      )}
    </div>
  );
}
