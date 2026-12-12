import { useEffect, useMemo, useRef, useState } from "react";
import { useLiveData, useLiveDataMeta } from "@/contexts/LiveDataContext";
import { useNodeList, type NodeBasicInfo } from "@/contexts/NodeListContext";
import type { Record as LiveRecord } from "@/types/LiveData";
import { computeTrafficQuotaPercent } from "@/utils/trafficQuota";

/**
 * 舰队级派生数据（全部来自真实接口：common:getNodes + common:getNodesLatestStatus）
 * 不做任何填充：没有数据时返回 null，界面显示「—」或骨架。
 */

export type FleetSummary = {
  total: number;
  online: number;
  offline: number;
  /** 在线节点 CPU 使用率均值（0..100） */
  cpuAvg: number | null;
  /** 在线节点内存：已用 / 总量（字节） */
  memUsed: number;
  memTotal: number;
  diskUsed: number;
  diskTotal: number;
  /** 实时总吞吐（字节/秒） */
  netUp: number;
  netDown: number;
  /** 累计流量（字节） */
  totalUp: number;
  totalDown: number;
  /** 在线节点运行时间之和 / 最长（秒） */
  uptimeSum: number;
  uptimeMax: number;
  /** 在线节点 1 分钟负载均值 */
  loadAvg: number | null;
  regions: number;
};

export function summarizeFleet(
  nodes: NodeBasicInfo[] | null,
  online: ReadonlySet<string>,
  data: { [uuid: string]: LiveRecord } | undefined,
): FleetSummary | null {
  if (!nodes) return null;
  let cpuSum = 0;
  let cpuN = 0;
  let loadSum = 0;
  const s: FleetSummary = {
    total: nodes.length,
    online: 0,
    offline: 0,
    cpuAvg: null,
    memUsed: 0,
    memTotal: 0,
    diskUsed: 0,
    diskTotal: 0,
    netUp: 0,
    netDown: 0,
    totalUp: 0,
    totalDown: 0,
    uptimeSum: 0,
    uptimeMax: 0,
    loadAvg: null,
    regions: 0,
  };
  const regions = new Set<string>();
  for (const n of nodes) {
    const isOnline = online.has(n.uuid);
    if (!isOnline) {
      s.offline++;
      continue;
    }
    s.online++;
    if (n.region) regions.add(n.region);
    const r = data?.[n.uuid];
    if (!r) continue;
    cpuSum += r.cpu.usage;
    loadSum += r.load.load1;
    cpuN++;
    s.memUsed += r.ram.used;
    s.memTotal += n.mem_total || 0;
    s.diskUsed += r.disk.used;
    s.diskTotal += n.disk_total || 0;
    s.netUp += r.network.up;
    s.netDown += r.network.down;
    s.totalUp += r.network.totalUp;
    s.totalDown += r.network.totalDown;
    s.uptimeSum += r.uptime || 0;
    s.uptimeMax = Math.max(s.uptimeMax, r.uptime || 0);
  }
  s.cpuAvg = cpuN ? cpuSum / cpuN : null;
  s.loadAvg = cpuN ? loadSum / cpuN : null;
  s.regions = regions.size;
  return s;
}

export function useFleetSummary() {
  const { live_data } = useLiveData();
  const { nodeList } = useNodeList();
  return useMemo(() => {
    const onlineSet = new Set(live_data?.data.online ?? []);
    return {
      summary: live_data ? summarizeFleet(nodeList, onlineSet, live_data.data.data) : null,
      onlineSet,
      liveReady: !!live_data,
    };
  }, [live_data, nodeList]);
}

/* ─────────────── 告警（由实时数据派生） ─────────────── */

export type AlertSeverity = "critical" | "warning" | "info";
export type FleetAlert = {
  id: string;
  uuid: string;
  name: string;
  region: string;
  kind: "offline" | "cpu" | "memory" | "disk" | "traffic" | "expiry" | "expired";
  severity: AlertSeverity;
  /** 用于展示的数值（百分比 / 天数） */
  value?: number;
};

export const ALERT_THRESHOLDS = {
  cpuWarn: 85,
  cpuCritical: 95,
  memWarn: 85,
  memCritical: 95,
  diskWarn: 85,
  diskCritical: 95,
  trafficWarn: 80,
  trafficCritical: 100,
  expiryDays: 7,
};

function parseExpiry(v: string): number | null {
  if (!v) return null;
  const t = Date.parse(v);
  if (!Number.isFinite(t)) return null;
  if (new Date(t).getUTCFullYear() < 2000) return null;
  return t;
}

export function deriveAlerts(
  nodes: NodeBasicInfo[] | null,
  online: ReadonlySet<string>,
  data: { [uuid: string]: LiveRecord } | undefined,
  liveReady: boolean,
): FleetAlert[] {
  if (!nodes || !liveReady) return [];
  const T = ALERT_THRESHOLDS;
  const out: FleetAlert[] = [];
  const now = Date.now();
  for (const n of nodes) {
    const base = { uuid: n.uuid, name: n.name, region: n.region };
    if (!online.has(n.uuid)) {
      out.push({ ...base, id: `${n.uuid}:offline`, kind: "offline", severity: "critical" });
    } else {
      const r = data?.[n.uuid];
      if (r) {
        const cpu = r.cpu.usage;
        if (cpu >= T.cpuWarn)
          out.push({ ...base, id: `${n.uuid}:cpu`, kind: "cpu", severity: cpu >= T.cpuCritical ? "critical" : "warning", value: cpu });
        if (n.mem_total > 0) {
          const m = (r.ram.used / n.mem_total) * 100;
          if (m >= T.memWarn)
            out.push({ ...base, id: `${n.uuid}:mem`, kind: "memory", severity: m >= T.memCritical ? "critical" : "warning", value: m });
        }
        if (n.disk_total > 0) {
          const d = (r.disk.used / n.disk_total) * 100;
          if (d >= T.diskWarn)
            out.push({ ...base, id: `${n.uuid}:disk`, kind: "disk", severity: d >= T.diskCritical ? "critical" : "warning", value: d });
        }
        if (n.traffic_limit > 0) {
          const p = computeTrafficQuotaPercent(r.network.totalUp, r.network.totalDown, n.traffic_limit, n.traffic_limit_type);
          if (p >= T.trafficWarn)
            out.push({ ...base, id: `${n.uuid}:traffic`, kind: "traffic", severity: p >= T.trafficCritical ? "critical" : "warning", value: p });
        }
      }
    }
    const exp = parseExpiry(n.expired_at);
    if (exp != null) {
      const days = Math.ceil((exp - now) / 86400000);
      if (days <= 0 && days > -3650)
        out.push({ ...base, id: `${n.uuid}:expired`, kind: "expired", severity: "critical", value: days });
      else if (days > 0 && days <= T.expiryDays)
        out.push({ ...base, id: `${n.uuid}:expiry`, kind: "expiry", severity: "warning", value: days });
    }
  }
  const rank = { critical: 0, warning: 1, info: 2 };
  return out.sort((a, b) => rank[a.severity] - rank[b.severity] || a.name.localeCompare(b.name));
}

export function useFleetAlerts() {
  const { live_data } = useLiveData();
  const { nodeList } = useNodeList();
  return useMemo(() => {
    const onlineSet = new Set(live_data?.data.online ?? []);
    return deriveAlerts(nodeList, onlineSet, live_data?.data.data, !!live_data);
  }, [live_data, nodeList]);
}

/* ─────────────── 上下线事件（驱动灵动岛） ─────────────── */

export type OnlineEvent = { id: number; uuid: string; name: string; online: boolean };

export function useOnlineEvents() {
  const { online } = useLiveDataMeta();
  const { nodeList } = useNodeList();
  const prev = useRef<Set<string> | null>(null);
  const seq = useRef(0);
  const [event, setEvent] = useState<OnlineEvent | null>(null);
  useEffect(() => {
    if (!online || !nodeList) return;
    const cur = new Set(online);
    const before = prev.current;
    prev.current = cur;
    if (!before) return; // 首次加载不算事件
    const names = new Map(nodeList.map((n) => [n.uuid, n.name]));
    for (const uuid of cur) {
      if (!before.has(uuid) && names.has(uuid)) {
        setEvent({ id: ++seq.current, uuid, name: names.get(uuid)!, online: true });
        return;
      }
    }
    for (const uuid of before) {
      if (!cur.has(uuid) && names.has(uuid)) {
        setEvent({ id: ++seq.current, uuid, name: names.get(uuid)!, online: false });
        return;
      }
    }
  }, [online, nodeList]);
  return event;
}
