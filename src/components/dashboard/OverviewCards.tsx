import { memo } from "react";
import { useTranslation } from "react-i18next";
import { ArrowDown, ArrowUp } from "lucide-react";
import { AnimatedNumber } from "@/components/motion";
import { HarmonicWave } from "@/components/glass";
import type { FleetSummary } from "@/hooks/useFleet";
import { formatBytes, formatSpeed, formatUptimeCompact } from "@/utils/unitHelper";
import { meterTone } from "./ServerCard";

/**
 * 总体监控数据（6 张）：在线 / 离线 / 平均 CPU / 总内存 / 实时网络吞吐 / 累计运行时间
 * 大号等宽数字 + 克制的状态指示；数字变化用 AnimatedNumber 平滑滚动。
 * 网络卡背景为 Dinggao 12 谐振波场，振幅由真实总吞吐量驱动（对数映射，100 MB/s ≈ 满幅）。
 */

type Props = { summary: FleetSummary | null; loading: boolean };

const Big = ({ children }: { children: React.ReactNode }) => <div className="lg-stat-value lg-num">{children}</div>;

function throughputIntensity(bytesPerSec: number) {
  if (bytesPerSec <= 0) return 0;
  // 1 KB/s → 0，100 MB/s → 1（对数）
  return Math.max(0, Math.min(1, (Math.log10(bytesPerSec) - 3) / 5));
}

export const OverviewCards = memo(function OverviewCards({ summary: s, loading }: Props) {
  const { t } = useTranslation();
  const dash = loading || !s;
  const memPct = s && s.memTotal > 0 ? (s.memUsed / s.memTotal) * 100 : null;
  const diskPct = s && s.diskTotal > 0 ? (s.diskUsed / s.diskTotal) * 100 : null;
  const net = s ? s.netUp + s.netDown : 0;

  return (
    <div className="lg-stats">
      <div className="lg-card lg-stat">
        <div className="lg-stat-label">
          <span className="lg-dot" data-status="online" data-pulse={s && s.online > 0 ? "true" : undefined} />
          {t("lg.stat.online", "在线服务器")}
        </div>
        <Big>{dash ? "—" : <AnimatedNumber value={s!.online} />}</Big>
        <div className="lg-stat-foot lg-num">
          {dash ? " " : s!.regions > 0
                ? t("lg.stat.ofTotal", { defaultValue: "共 {{n}} 台 · {{r}} 个地区", n: s!.total, r: s!.regions })
                : t("lg.stat.total", { defaultValue: "共 {{n}} 台", n: s!.total })}
        </div>
      </div>

      <div className="lg-card lg-stat" data-tone={s && s.offline > 0 ? "danger" : undefined}>
        <div className="lg-stat-label">
          <span className="lg-dot" data-status={s && s.offline > 0 ? "offline" : "idle"} />
          {t("lg.stat.offline", "离线服务器")}
        </div>
        <Big>{dash ? "—" : <AnimatedNumber value={s!.offline} />}</Big>
        <div className="lg-stat-foot">
          {dash ? " " : s!.offline > 0 ? t("lg.stat.needsAttention", "需要关注") : t("lg.stat.allOnline", "全部在线")}
        </div>
      </div>

      <div className="lg-card lg-stat">
        <div className="lg-stat-label">{t("lg.stat.cpu", "平均 CPU")}</div>
        <Big>
          {dash || s!.cpuAvg == null ? (
            "—"
          ) : (
            <>
              <AnimatedNumber value={s!.cpuAvg} decimals={1} />
              <span className="lg-stat-unit">%</span>
            </>
          )}
        </Big>
        <div className="lg-meter">
          <span
            style={{
              ["--lg-meter" as string]: s?.cpuAvg != null ? s.cpuAvg / 100 : 0,
              ["--lg-meter-color" as string]: meterTone(s?.cpuAvg ?? 0),
            }}
          />
        </div>
        <div className="lg-stat-foot lg-num">
          {s?.loadAvg != null ? t("lg.stat.loadAvg", { defaultValue: "平均负载 {{v}}", v: s.loadAvg.toFixed(2) }) : " "}
        </div>
      </div>

      <div className="lg-card lg-stat">
        <div className="lg-stat-label">{t("lg.stat.memory", "总内存")}</div>
        <Big>
          {dash || memPct == null ? (
            "—"
          ) : (
            <>
              <AnimatedNumber value={memPct} decimals={1} />
              <span className="lg-stat-unit">%</span>
            </>
          )}
        </Big>
        <div className="lg-meter">
          <span style={{ ["--lg-meter" as string]: (memPct ?? 0) / 100, ["--lg-meter-color" as string]: meterTone(memPct ?? 0) }} />
        </div>
        <div className="lg-stat-foot lg-num">
          {s && s.memTotal > 0 ? `${formatBytes(s.memUsed)} / ${formatBytes(s.memTotal)}` : " "}
          {diskPct != null && (
            <span className="lg-stat-sub">
              {" · "}
              {t("nodeCard.disk", "磁盘")} {diskPct.toFixed(0)}%
            </span>
          )}
        </div>
      </div>

      <div className="lg-card lg-stat lg-stat-net">
        <HarmonicWave intensity={throughputIntensity(net)} className="lg-stat-wave" />
        <div className="relative">
          <div className="lg-stat-label">{t("lg.stat.network", "网络吞吐")}</div>
          <Big>{dash ? "—" : formatSpeed(net)}</Big>
          <div className="lg-stat-foot lg-num flex gap-3">
            <span className="inline-flex items-center gap-1">
              <ArrowUp size={12} className="lg-net-up" />
              {s ? formatSpeed(s.netUp) : "—"}
            </span>
            <span className="inline-flex items-center gap-1">
              <ArrowDown size={12} className="lg-net-down" />
              {s ? formatSpeed(s.netDown) : "—"}
            </span>
          </div>
        </div>
      </div>

      <div className="lg-card lg-stat">
        <div className="lg-stat-label">{t("lg.stat.uptime", "累计运行时间")}</div>
        <Big>{dash ? "—" : <span className="lg-stat-uptime">{formatUptimeCompact(s!.uptimeSum, t)}</span>}</Big>
        <div className="lg-stat-foot lg-num">
          {s ? t("lg.stat.longest", { defaultValue: "最长 {{v}}", v: formatUptimeCompact(s.uptimeMax, t) }) : " "}
          {s ? ` · ↑ ${formatBytes(s.totalUp)} ↓ ${formatBytes(s.totalDown)}` : ""}
        </div>
      </div>
    </div>
  );
});

export default OverviewCards;
