import { useEffect, useRef, useState } from "react";
import { useRPC2Call } from "@/contexts/RPC2Context";
import { useLiveData } from "@/contexts/LiveDataContext";
import { useNodeList, type NodeBasicInfo } from "@/contexts/NodeListContext";
import type { QueryMetricsResponse } from "@/types/metrics";
import { summarizeFleet } from "@/hooks/useFleet";
import type { ChartPoint } from "./MonitoringChart";

/**
 * 舰队趋势数据：
 * - "live"：本次会话内每次实时刷新（2s）追加一个点，最多 180 点（约 6 分钟），不伪造历史
 * - 其余档位：public:queryMetrics（不传 entity_ids = 全部可见节点），按时间桶聚合
 *   cpu = 节点均值；mem% = Σused / Σmem_total；net = Σ速率
 */

export type FleetRange = "live" | "1h" | "6h" | "24h" | "7d";
export const FLEET_RANGE_HOURS: Record<Exclude<FleetRange, "live">, number> = {
  "1h": 1,
  "6h": 6,
  "24h": 24,
  "7d": 168,
};
const MAX_POINTS = 120;
const LIVE_MAX = 180;
const METRICS = ["cpu.usage", "memory.used", "net.in.rate", "net.out.rate", "load.average"];

export type FleetPoint = ChartPoint & { cpu: number | null; mem: number | null; up: number | null; down: number | null; load: number | null };

export function aggregateFleetSeries(
  res: QueryMetricsResponse | null,
  nodes: NodeBasicInfo[],
  hours: number,
): FleetPoint[] {
  if (!res?.series?.length) return [];
  const bucketMs = Math.max(1000, (hours * 3600 * 1000) / MAX_POINTS);
  const memTotal = new Map(nodes.map((n) => [n.uuid, n.mem_total || 0]));
  type B = { cpuS: number; cpuN: number; memU: number; memT: number; up: number; upN: number; down: number; downN: number; loadS: number; loadN: number };
  const buckets = new Map<number, B>();
  const get = (k: number) => {
    let b = buckets.get(k);
    if (!b) {
      b = { cpuS: 0, cpuN: 0, memU: 0, memT: 0, up: 0, upN: 0, down: 0, downN: 0, loadS: 0, loadN: 0 };
      buckets.set(k, b);
    }
    return b;
  };
  for (const s of res.series) {
    for (const p of s.points ?? []) {
      if (p.value == null || !Number.isFinite(p.value)) continue;
      const k = Math.round(Date.parse(p.time) / bucketMs);
      const b = get(k);
      switch (s.metric_key) {
        case "cpu.usage":
          b.cpuS += p.value;
          b.cpuN++;
          break;
        case "memory.used": {
          const tot = memTotal.get(s.entity_id) ?? 0;
          if (tot > 0) {
            b.memU += p.value;
            b.memT += tot;
          }
          break;
        }
        case "net.in.rate":
          b.down += p.value;
          b.downN++;
          break;
        case "net.out.rate":
          b.up += p.value;
          b.upN++;
          break;
        case "load.average":
          b.loadS += p.value;
          b.loadN++;
          break;
      }
    }
  }
  return [...buckets.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([k, b]) => ({
      t: k * bucketMs,
      cpu: b.cpuN ? b.cpuS / b.cpuN : null,
      mem: b.memT > 0 ? (b.memU / b.memT) * 100 : null,
      up: b.upN ? b.up : null,
      down: b.downN ? b.down : null,
      load: b.loadN ? b.loadS / b.loadN : null,
    }));
}

export function useFleetHistory(range: FleetRange) {
  const { call } = useRPC2Call();
  const { nodeList } = useNodeList();
  const { onRefresh, live_data } = useLiveData();
  const [history, setHistory] = useState<{ key: string; points: FleetPoint[]; error: string | null } | null>(null);
  const [live, setLive] = useState<FleetPoint[]>([]);
  const nodesRef = useRef(nodeList);
  nodesRef.current = nodeList;

  // 实时：每次刷新追加（与 LiveDataContext 2s 轮询同步）
  useEffect(() => {
    return onRefresh((resp) => {
      const nodes = nodesRef.current;
      const s = summarizeFleet(nodes, new Set(resp.data.online), resp.data.data);
      if (!s) return;
      const pt: FleetPoint = {
        t: Date.now(),
        cpu: s.cpuAvg,
        mem: s.memTotal > 0 ? (s.memUsed / s.memTotal) * 100 : null,
        up: s.netUp,
        down: s.netDown,
        load: s.loadAvg,
      };
      setLive((prev) => [...prev, pt].slice(-LIVE_MAX));
    });
  }, [onRefresh]);

  // 首个实时点：页面打开时已有的最新数据
  useEffect(() => {
    if (!live_data || !nodeList) return;
    setLive((prev) => {
      if (prev.length) return prev;
      const s = summarizeFleet(nodeList, new Set(live_data.data.online), live_data.data.data);
      if (!s) return prev;
      return [
        {
          t: Date.now(),
          cpu: s.cpuAvg,
          mem: s.memTotal > 0 ? (s.memUsed / s.memTotal) * 100 : null,
          up: s.netUp,
          down: s.netDown,
          load: s.loadAvg,
        },
      ];
    });
  }, [live_data, nodeList]);

  const nodeCount = nodeList?.length ?? 0;
  useEffect(() => {
    if (range === "live" || !nodeList) return;
    const hours = FLEET_RANGE_HOURS[range];
    const key = `${range}:${nodeCount}`;
    let active = true;
    const load = () => {
      const end = new Date();
      const start = new Date(end.getTime() - hours * 3600 * 1000);
      call<unknown, QueryMetricsResponse>(
        "public:queryMetrics",
        {
          metric_keys: METRICS,
          start: start.toISOString(),
          end: end.toISOString(),
          max_points: MAX_POINTS,
          aggregation: "avg",
          fill_empty: false,
        },
        { timeout: 30000 },
      )
        .then((res) => {
          if (active) setHistory({ key, points: aggregateFleetSeries(res, nodesRef.current ?? [], hours), error: null });
        })
        .catch((e) => {
          if (active) setHistory({ key, points: [], error: e?.message || "Error" });
        });
    };
    load();
    // 历史档位每分钟刷新一次（与降采样粒度相当）
    const id = window.setInterval(() => !document.hidden && load(), 60000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [call, range, nodeCount, nodeList]);

  if (range === "live") return { points: live, loading: false, error: null, spanHours: (LIVE_MAX * 2) / 3600 };
  const key = `${range}:${nodeCount}`;
  const ready = history?.key === key;
  return {
    points: ready ? history!.points : [],
    loading: !ready,
    error: ready ? history!.error : null,
    spanHours: FLEET_RANGE_HOURS[range],
  };
}
