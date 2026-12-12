import React, { memo, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ChevronDown, TrendingUp, ArrowUp, ArrowDown } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import type { NodeBasicInfo } from "@/contexts/NodeListContext";
import type { Record as LiveRecord } from "@/types/LiveData";
import Flag from "@/components/Flag";
import PriceTags from "@/components/PriceTags";
import MiniPingChartFloat from "@/components/MiniPingChartFloat";
import Tips from "@/components/ui/tips";
import { getOSImage, getOSName } from "@/utils";
import { formatBytes, formatSpeed, formatUptimeCompact } from "@/utils/unitHelper";
import { computeTrafficQuotaPercent } from "@/utils/trafficQuota";
import { preloadInstancePage } from "@/components/preloadInstancePage";
import { MOTION_SPRING } from "@/lib/motion";

/**
 * Apple 风格服务器卡片
 * - 内容面不透明（数据清晰），只用极细描边 + 环境阴影
 * - 在线绿点 / 离线红点；数值全部等宽数字，实时刷新不抖动
 * - 展开：CPU 型号、核心、负载、连接、进程、Swap、累计流量、计费标签
 * - IP 只显示后端已按权限脱敏后的值（访客：a.*.*.* 或不下发）
 */

export function meterTone(p: number) {
  if (p >= 90) return "var(--lg-red)";
  if (p >= 75) return "var(--lg-orange)";
  return "var(--lg-blue)";
}

export const Meter = ({ label, percent, detail }: { label: string; percent: number | null; detail?: string }) => (
  <div className="lg-metric">
    <div className="lg-metric-head">
      <span className="lg-metric-label">{label}</span>
      <span className="lg-metric-value lg-num">{percent == null ? "—" : `${percent.toFixed(1)}%`}</span>
    </div>
    <div className="lg-meter">
      <span
        style={{
          ["--lg-meter" as string]: percent == null ? 0 : Math.min(1, Math.max(0, percent / 100)),
          ["--lg-meter-color" as string]: meterTone(percent ?? 0),
        }}
      />
    </div>
    {detail && <div className="lg-metric-detail lg-num">{detail}</div>}
  </div>
);

type Props = {
  node: NodeBasicInfo;
  live: LiveRecord | undefined;
  online: boolean;
  liveLoading: boolean;
  showIp: boolean;
};

export const ServerCard = memo(function ServerCard({ node, live, online, liveLoading, showIp }: Props) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const osImage = useMemo(() => getOSImage(node.os), [node.os]);
  const osName = useMemo(() => getOSName(node.os), [node.os]);
  const has = online && !!live && !liveLoading;
  const mem = has && node.mem_total ? (live!.ram.used / node.mem_total) * 100 : null;
  const disk = has && node.disk_total ? (live!.disk.used / node.disk_total) * 100 : null;
  const cpu = has ? live!.cpu.usage : null;
  const quota =
    has && node.traffic_limit > 0
      ? computeTrafficQuotaPercent(live!.network.totalUp, live!.network.totalDown, node.traffic_limit, node.traffic_limit_type)
      : null;
  const ip = showIp ? node.ipv4 || node.ipv6 : undefined;
  const status = liveLoading ? "idle" : online ? "online" : "offline";

  return (
    <article
      className="lg-card lg-server-card"
      data-offline={!online && !liveLoading ? "true" : undefined}
      onPointerEnter={preloadInstancePage}
    >
      <Link to={`/instance/${node.uuid}`} className="lg-server-link" aria-label={node.name}>
        <header className="lg-server-head">
          <Flag flag={node.region} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <h3 className="lg-server-name truncate">{node.name}</h3>
              <span
                className="lg-dot"
                data-status={status}
                data-pulse={status === "online" ? "true" : undefined}
                title={status === "online" ? t("nodeCard.online") : status === "offline" ? t("nodeCard.offline") : ""}
              />
            </div>
            <div className="lg-server-sub">
              <img src={osImage} alt="" className="lg-server-os" loading="lazy" decoding="async" />
              <span className="truncate">
                {osName}
                {node.arch ? ` · ${node.arch}` : ""}
              </span>
              {ip && <span className="lg-server-ip lg-mono truncate">{ip}</span>}
            </div>
          </div>
          <div className="lg-server-status">
            <span className="lg-caption">
              {liveLoading ? "…" : online ? t("nodeCard.online") : t("nodeCard.offline")}
            </span>
            <span className="lg-num lg-server-uptime">
              {has ? formatUptimeCompact(live!.uptime, t) : "—"}
            </span>
          </div>
        </header>

        <div className="lg-server-metrics">
          <Meter label="CPU" percent={cpu} />
          <Meter
            label={t("nodeCard.ram", "内存")}
            percent={mem}
            detail={has ? `${formatBytes(live!.ram.used)} / ${formatBytes(node.mem_total)}` : formatBytes(node.mem_total)}
          />
          <Meter
            label={t("nodeCard.disk", "磁盘")}
            percent={disk}
            detail={has ? `${formatBytes(live!.disk.used)} / ${formatBytes(node.disk_total)}` : formatBytes(node.disk_total)}
          />
        </div>

        <div className="lg-server-net">
          <span className="lg-net">
            <ArrowUp size={13} className="lg-net-up" />
            <span className="lg-num">{has ? formatSpeed(live!.network.up) : "—"}</span>
          </span>
          <span className="lg-net">
            <ArrowDown size={13} className="lg-net-down" />
            <span className="lg-num">{has ? formatSpeed(live!.network.down) : "—"}</span>
          </span>
          {quota != null && (
            <span className="lg-quota lg-num" title={t("nodeCard.trafficLimit", "流量配额")}>
              <span className="lg-meter" style={{ width: 44 }}>
                <span style={{ ["--lg-meter" as string]: Math.min(1, quota / 100), ["--lg-meter-color" as string]: meterTone(quota) }} />
              </span>
              {quota.toFixed(0)}%
            </span>
          )}
        </div>
      </Link>

      <footer className="lg-server-foot">
        {live?.message ? <Tips color="#FF453A">{live.message}</Tips> : null}
        <MiniPingChartFloat
          uuid={node.uuid}
          hours={24}
          trigger={
            <button type="button" className="lg-btn" data-variant="ghost" data-size="sm" aria-label={t("nodeCard.chart", "延迟图表")}>
              <TrendingUp size={13} />
              <span>{t("lg.latency", "延迟")}</span>
            </button>
          }
        />
        <button
          type="button"
          className="lg-btn ml-auto"
          data-variant="ghost"
          data-size="sm"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? t("lg.less", "收起") : t("lg.more", "更多")}
          <ChevronDown size={13} style={{ transform: expanded ? "rotate(180deg)" : undefined, transition: "transform 240ms var(--lg-ease-out)" }} />
        </button>
      </footer>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            key="more"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ height: MOTION_SPRING.soft, opacity: { duration: 0.18 } }}
            style={{ overflow: "hidden" }}
          >
            <dl className="lg-server-more">
              <Row k={t("lg.cpuModel", "CPU 型号")} v={node.cpu_name || "—"} />
              <Row k={t("lg.cores", "核心")} v={node.cpu_cores ? `${node.cpu_cores}` : "—"} />
              <Row
                k={t("lg.load", "负载")}
                v={has ? `${live!.load.load1.toFixed(2)} · ${live!.load.load5.toFixed(2)} · ${live!.load.load15.toFixed(2)}` : "—"}
              />
              <Row k={t("lg.connections", "连接 TCP / UDP")} v={has ? `${live!.connections.tcp} / ${live!.connections.udp}` : "—"} />
              <Row k={t("lg.processes", "进程")} v={has ? `${live!.process}` : "—"} />
              <Row
                k="Swap"
                v={node.swap_total ? `${has ? formatBytes(live!.swap.used) : "—"} / ${formatBytes(node.swap_total)}` : "—"}
              />
              <Row
                k={t("lg.totalTraffic", "累计流量 ↑ / ↓")}
                v={has ? `${formatBytes(live!.network.totalUp)} / ${formatBytes(live!.network.totalDown)}` : "—"}
              />
              <Row k={t("lg.virtualization", "虚拟化")} v={node.virtualization || "—"} />
              <Row k={t("lg.kernel", "内核")} v={node.kernel_version || "—"} />
              {node.gpu_name && node.gpu_name !== "None" && <Row k="GPU" v={node.gpu_name} />}
            </dl>
            <div className="lg-server-tags">
              <PriceTags
                price={node.price}
                billing_cycle={node.billing_cycle}
                expired_at={node.expired_at}
                currency={node.currency}
                tags={node.tags}
                ip4={showIp ? node.ipv4 : undefined}
                ip6={showIp ? node.ipv6 : undefined}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </article>
  );
});

const Row = ({ k, v }: { k: string; v: React.ReactNode }) => (
  <>
    <dt>{k}</dt>
    <dd className="lg-num">{v}</dd>
  </>
);

export default ServerCard;
