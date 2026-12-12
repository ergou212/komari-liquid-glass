import { memo, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowDown, ArrowUp, Cpu, HardDrive, Network, Activity, Server, BadgeCheck } from "lucide-react";
import { useLiveData } from "@/contexts/LiveDataContext";
import type { NodeBasicInfo } from "@/contexts/NodeListContext";
import Flag from "@/components/Flag";
import PriceTags from "@/components/PriceTags";
import { PrecisionDial } from "@/components/glass";
import { Meter, meterTone } from "@/components/dashboard/ServerCard";
import { formatBytes, formatSpeed, formatUptime } from "@/utils/unitHelper";
import { computeTrafficQuotaPercent } from "@/utils/trafficQuota";
import { getOSImage, getOSName } from "@/utils";
import { sharedHeroStyle } from "@/lib/sharedElement";
import { useIsMobile } from "@/hooks/use-mobile";

/**
 * 详情页实时分区（单独订阅 LiveDataContext，2 秒刷新只重渲染本组件，不带动下方历史图表）
 * 1 基本信息 · 2 实时 CPU · 3 内存 · 4 磁盘 · 5 网络 · 6 系统负载 · 7 运行时间 · 8 硬件信息 · 10 Agent 状态
 * （9 历史监控记录由页面下方 LoadChart 提供）
 */

function useRelativeTime(ts: string | number | undefined) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => !document.hidden && setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  if (!ts) return null;
  const t = typeof ts === "number" ? ts : Date.parse(ts);
  if (!Number.isFinite(t) || t <= 0) return null;
  return Math.max(0, Math.round((now - t) / 1000));
}

/** agent 在没有 GPU 时上报 "None" */
const hasGpu = (name?: string) => !!name && name.trim() !== "" && name !== "None";

export const LiveSections = memo(function LiveSections({
  uuid,
  node,
  nodeLoading,
  isSharedHero,
}: {
  uuid: string;
  node: NodeBasicInfo | undefined;
  nodeLoading: boolean;
  isSharedHero: boolean;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const { live_data } = useLiveData();
  const online = !!live_data?.data.online.includes(uuid);
  const live = live_data?.data.data[uuid];
  const has = online && !!live;
  const liveReady = !!live_data;
  const ago = useRelativeTime(live?.updated_at);
  const memPct = has && node?.mem_total ? (live!.ram.used / node.mem_total) * 100 : null;
  const diskPct = has && node?.disk_total ? (live!.disk.used / node.disk_total) * 100 : null;
  const swapPct = has && node?.swap_total ? (live!.swap.used / node.swap_total) * 100 : null;
  const quota =
    has && node && node.traffic_limit > 0
      ? computeTrafficQuotaPercent(live!.network.totalUp, live!.network.totalDown, node.traffic_limit, node.traffic_limit_type)
      : null;
  const dialSize = isMobile ? 104 : 136;

  return (
    <>
      {/* 1 基本信息 */}
      <section className="lg-card lg-detail-hero">
        <div className="min-w-0">
          <div className="lg-detail-title">
            <Flag flag={node?.region ?? ""} />
            <h1 className="lg-detail-name truncate" style={sharedHeroStyle(isSharedHero)}>
              {node?.name ?? (nodeLoading ? "…" : uuid)}
            </h1>
            <span className="lg-pill" data-tone={!liveReady ? undefined : online ? "online" : "offline"}>
              <span className="lg-dot" data-status={!liveReady ? "idle" : online ? "online" : "offline"} data-pulse={online ? "true" : undefined} />
              {!liveReady ? "…" : online ? t("nodeCard.online") : t("nodeCard.offline")}
            </span>
          </div>
          <div className="lg-detail-meta">
            {node?.os && (
              <span className="inline-flex items-center gap-1.5">
                <img src={getOSImage(node.os)} alt="" className="w-4 h-4" />
                {getOSName(node.os)} {node.arch && `· ${node.arch}`}
              </span>
            )}
            {(node?.ipv4 || node?.ipv6) && <span className="lg-mono">{[node?.ipv4, node?.ipv6].filter(Boolean).join(" · ")}</span>}
            {node?.group && <span>{node.group}</span>}
            <span className="lg-mono" style={{ opacity: 0.7 }}>
              {uuid}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="lg-pill lg-num">
            {t("lg.uptime", "运行时间")} · {has ? formatUptime(live!.uptime, t) : "—"}
          </span>
        </div>
      </section>

      <div className="lg-detail-grid">
        {/* 2/3/4 实时 CPU · 内存 · 磁盘 */}
        <section className="lg-card lg-section lg-span-8">
          <div className="lg-section-head">
            <h2>
              <Cpu size={15} className="inline mr-1.5 -mt-0.5" />
              {t("lg.section.resources", "实时资源")}
            </h2>
            <span className="lg-caption lg-num">{ago != null && has ? t("lg.updatedAgo", { defaultValue: "{{s}} 秒前更新", s: ago }) : ""}</span>
          </div>
          <div className="lg-dials">
            <PrecisionDial
              size={dialSize}
              label="CPU"
              value={has ? live!.cpu.usage / 100 : null}
              caption={node?.cpu_cores ? t("lg.coresN", { defaultValue: "{{n}} 核", n: node.cpu_cores }) : undefined}
            />
            <PrecisionDial
              size={dialSize}
              label={t("nodeCard.ram", "内存")}
              value={memPct != null ? memPct / 100 : null}
              caption={has && node ? `${formatBytes(live!.ram.used)} / ${formatBytes(node.mem_total)}` : undefined}
            />
            <PrecisionDial
              size={dialSize}
              label={t("nodeCard.disk", "磁盘")}
              value={diskPct != null ? diskPct / 100 : null}
              caption={has && node ? `${formatBytes(live!.disk.used)} / ${formatBytes(node.disk_total)}` : undefined}
            />
          </div>
          <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", marginTop: 14 }}>
            <Meter
              label="Swap"
              percent={node?.swap_total ? swapPct : null}
              detail={node?.swap_total ? `${has ? formatBytes(live!.swap.used) : "—"} / ${formatBytes(node.swap_total)}` : t("lg.none", "未配置")}
            />
            {live?.gpu && hasGpu(node?.gpu_name) && (
              <Meter label="GPU" percent={has ? live.gpu.average_usage : null} detail={node?.gpu_name || undefined} />
            )}
          </div>
        </section>

        {/* 5 网络 */}
        <section className="lg-card lg-section lg-span-4">
          <div className="lg-section-head">
            <h2>
              <Network size={15} className="inline mr-1.5 -mt-0.5" />
              {t("lg.section.network", "网络")}
            </h2>
          </div>
          <div className="lg-big-pair">
            <div>
              <div className="lg-stat-label">
                <ArrowUp size={13} className="lg-net-up" /> {t("lg.chart.up", "上行")}
              </div>
              <div className="lg-stat-value lg-num">{has ? formatSpeed(live!.network.up) : "—"}</div>
            </div>
            <div>
              <div className="lg-stat-label">
                <ArrowDown size={13} className="lg-net-down" /> {t("lg.chart.down", "下行")}
              </div>
              <div className="lg-stat-value lg-num">{has ? formatSpeed(live!.network.down) : "—"}</div>
            </div>
          </div>
          <dl className="lg-kv" style={{ marginTop: 14 }}>
            <dt>{t("lg.totalTraffic", "累计流量 ↑ / ↓")}</dt>
            <dd className="lg-num">{live ? `${formatBytes(live.network.totalUp)} / ${formatBytes(live.network.totalDown)}` : "—"}</dd>
            <dt>{t("lg.connections", "连接 TCP / UDP")}</dt>
            <dd className="lg-num">{has ? `${live!.connections.tcp} / ${live!.connections.udp}` : "—"}</dd>
            {node && node.traffic_limit > 0 && (
              <>
                <dt>{t("lg.quota", "流量配额")}</dt>
                <dd className="lg-num">
                  {formatBytes(node.traffic_limit)} {node.traffic_limit_type ? `(${node.traffic_limit_type})` : ""}
                </dd>
              </>
            )}
          </dl>
          {quota != null && (
            <div className="lg-meter" style={{ marginTop: 10 }}>
              <span style={{ ["--lg-meter" as string]: Math.min(1, quota / 100), ["--lg-meter-color" as string]: meterTone(quota) }} />
            </div>
          )}
        </section>

        {/* 6 系统负载 / 7 运行时间 */}
        <section className="lg-card lg-section lg-span-4">
          <div className="lg-section-head">
            <h2>
              <Activity size={15} className="inline mr-1.5 -mt-0.5" />
              {t("lg.section.load", "系统负载")}
            </h2>
          </div>
          <div className="lg-big-pair" style={{ gridTemplateColumns: "1fr 1fr 1fr" }}>
            {(["load1", "load5", "load15"] as const).map((k, i) => (
              <div key={k}>
                <div className="lg-stat-label">{[1, 5, 15][i]} min</div>
                <div className="lg-stat-value lg-num" style={{ fontSize: 22 }}>
                  {has ? live!.load[k].toFixed(2) : "—"}
                </div>
              </div>
            ))}
          </div>
          <dl className="lg-kv" style={{ marginTop: 14 }}>
            <dt>{t("lg.processes", "进程")}</dt>
            <dd className="lg-num">{has ? live!.process : "—"}</dd>
            <dt>{t("lg.uptime", "运行时间")}</dt>
            <dd className="lg-num">{has ? formatUptime(live!.uptime, t) : "—"}</dd>
          </dl>
        </section>

        {/* 8 硬件信息 */}
        <section className="lg-card lg-section lg-span-4">
          <div className="lg-section-head">
            <h2>
              <HardDrive size={15} className="inline mr-1.5 -mt-0.5" />
              {t("lg.section.hardware", "硬件信息")}
            </h2>
          </div>
          <dl className="lg-kv">
            <dt>CPU</dt>
            <dd>{node?.cpu_name || "—"}</dd>
            <dt>{t("lg.cores", "核心")}</dt>
            <dd className="lg-num">{node?.cpu_cores || "—"}</dd>
            <dt>{t("lg.arch", "架构")}</dt>
            <dd>{node?.arch || "—"}</dd>
            <dt>{t("lg.virtualization", "虚拟化")}</dt>
            <dd>{node?.virtualization || "—"}</dd>
            <dt>{t("nodeCard.ram", "内存")}</dt>
            <dd className="lg-num">{node ? formatBytes(node.mem_total) : "—"}</dd>
            <dt>{t("nodeCard.disk", "磁盘")}</dt>
            <dd className="lg-num">{node ? formatBytes(node.disk_total) : "—"}</dd>
            {hasGpu(node?.gpu_name) && (
              <>
                <dt>GPU</dt>
                <dd>{node?.gpu_name}</dd>
              </>
            )}
            <dt>{t("lg.kernel", "内核")}</dt>
            <dd>{node?.kernel_version || "—"}</dd>
          </dl>
        </section>

        {/* 10 Agent 状态 */}
        <section className="lg-card lg-section lg-span-4">
          <div className="lg-section-head">
            <h2>
              <Server size={15} className="inline mr-1.5 -mt-0.5" />
              {t("lg.section.agent", "Agent 状态")}
            </h2>
            {has && <BadgeCheck size={16} style={{ color: "var(--lg-green)" }} />}
          </div>
          <dl className="lg-kv">
            <dt>{t("lg.agent.connection", "连接")}</dt>
            <dd>
              <span className="inline-flex items-center gap-1.5">
                <span className="lg-dot" data-status={!liveReady ? "idle" : online ? "online" : "offline"} />
                {!liveReady ? "…" : online ? t("lg.agent.reporting", "正在上报") : t("lg.agent.lost", "未连接")}
              </span>
            </dd>
            <dt>{t("lg.agent.lastReport", "最近上报")}</dt>
            <dd className="lg-num">
              {live?.updated_at ? new Date(live.updated_at).toLocaleString() : "—"}
              {ago != null && online ? ` (${ago}s)` : ""}
            </dd>
            <dt>{t("lg.agent.version", "Agent 版本")}</dt>
            <dd className="lg-mono">{node?.version || "—"}</dd>
            <dt>{t("lg.agent.created", "加入时间")}</dt>
            <dd className="lg-num">{node?.created_at ? new Date(node.created_at).toLocaleDateString() : "—"}</dd>
          </dl>
          {node && (node.price !== 0 || node.tags) && (
            <div style={{ marginTop: 12 }}>
              <PriceTags
                price={node.price}
                billing_cycle={node.billing_cycle}
                expired_at={node.expired_at}
                currency={node.currency}
                tags={node.tags}
              />
            </div>
          )}
        </section>
      </div>
    </>
  );
});

export default LiveSections;
