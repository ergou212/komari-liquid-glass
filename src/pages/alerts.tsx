import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useFleetAlerts, ALERT_THRESHOLDS, type AlertSeverity } from "@/hooks/useFleet";
import { useLiveDataMeta } from "@/contexts/LiveDataContext";
import { useAccount } from "@/contexts/AccountContext";
import { useNodeListPolling } from "@/hooks/useNodeListPolling";
import { alertText } from "@/components/layout/alertText";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import { GlassSegmentedControl } from "@/components/glass";
import Flag from "@/components/Flag";
import "@/components/dashboard/dashboard.css";

/**
 * 告警：由实时数据（common:getNodesLatestStatus）与节点信息在客户端派生。
 * Komari 后端没有「告警事件」查询接口；真正的通知（离线、负载、流量、到期）由后端按
 * 管理后台「通知」里的规则发送，这里给出入口。阈值见 ALERT_THRESHOLDS。
 */

type Filter = "all" | AlertSeverity;

function AdminLinks() {
  const { t } = useTranslation();
  const { account } = useAccount();
  if (!account?.logged_in) return null;
  return (
    <div className="lg-chip-list">
      <Link className="lg-chip" to="/admin/notification/offline">
        {t("lg.alerts.offlineRules", "离线通知规则")}
      </Link>
      <Link className="lg-chip" to="/admin/notification/general">
        {t("lg.alerts.generalRules", "通知设置")}
      </Link>
      <Link className="lg-chip" to="/admin/notification/channels">
        {t("lg.alerts.channels", "通知渠道")}
      </Link>
    </div>
  );
}

export default function AlertsPage() {
  const { t } = useTranslation();
  useNodeListPolling();
  const alerts = useFleetAlerts();
  const { hasLiveData } = useLiveDataMeta();
  const [filter, setFilter] = useLocalStorage<Filter>("lg.alerts.filter", "all");
  const counts = useMemo(
    () => ({
      all: alerts.length,
      critical: alerts.filter((a) => a.severity === "critical").length,
      warning: alerts.filter((a) => a.severity === "warning").length,
    }),
    [alerts],
  );
  const shown = filter === "all" ? alerts : alerts.filter((a) => a.severity === filter);
  const T = ALERT_THRESHOLDS;

  return (
    <div className="lg-page">
      <div className="lg-page-head">
        <div>
          <h1 className="lg-page-title">{t("lg.nav.alerts", "告警")}</h1>
          <p className="lg-page-sub">
            {t("lg.alerts.desc", "根据每 2 秒的实时状态自动识别异常的服务器。")}
          </p>
        </div>
        <GlassSegmentedControl
          size="sm"
          aria-label={t("lg.alerts.filter", "筛选")}
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: `${t("lg.filter.all", "全部")} ${counts.all}` },
            { value: "critical", label: `${t("lg.alerts.critical", "严重")} ${counts.critical}` },
            { value: "warning", label: `${t("lg.alerts.warning", "警告")} ${counts.warning}` },
          ]}
        />
      </div>

      <section className="lg-card" style={{ overflow: "hidden" }}>
        {!hasLiveData ? (
          <div className="lg-empty">{t("lg.alerts.waiting", "正在等待实时数据…")}</div>
        ) : shown.length === 0 ? (
          <div className="lg-empty">
            <span className="lg-dot" data-status="online" /> {t("lg.alerts.none", "一切正常，没有需要关注的服务器")}
          </div>
        ) : (
          <div className="lg-alert-list">
            {shown.map((a) => (
              <Link key={a.id} to={`/instance/${a.uuid}`} className="lg-alert-row">
                <span className="lg-dot" data-status={a.severity === "critical" ? "offline" : "warning"} data-pulse={a.severity === "critical" ? "" : undefined} />
                <Flag flag={a.region} size="4" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-medium">{a.name}</span>
                  <span className="lg-caption block truncate">{alertText(a, t)}</span>
                </span>
                <span className="lg-alert-sev" data-sev={a.severity}>
                  {a.severity === "critical" ? t("lg.alerts.critical", "严重") : t("lg.alerts.warning", "警告")}
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="lg-card lg-section">
        <div className="lg-section-head">
          <h2>{t("lg.alerts.rules", "识别规则")}</h2>
        </div>
        <dl className="lg-kv">
          <dt>{t("lg.alerts.ruleOffline", "离线")}</dt>
          <dd>{t("lg.alerts.ruleOfflineV", "未出现在在线列表中（严重）")}</dd>
          <dt>CPU</dt>
          <dd className="lg-num">≥ {T.cpuWarn}% / ≥ {T.cpuCritical}%</dd>
          <dt>{t("nodeCard.ram", "内存")}</dt>
          <dd className="lg-num">≥ {T.memWarn}% / ≥ {T.memCritical}%</dd>
          <dt>{t("nodeCard.disk", "磁盘")}</dt>
          <dd className="lg-num">≥ {T.diskWarn}% / ≥ {T.diskCritical}%</dd>
          <dt>{t("lg.alerts.ruleTraffic", "流量配额")}</dt>
          <dd className="lg-num">≥ {T.trafficWarn}% / ≥ {T.trafficCritical}%</dd>
          <dt>{t("lg.alerts.ruleExpiry", "到期")}</dt>
          <dd className="lg-num">{t("lg.alerts.ruleExpiryV", { defaultValue: "{{d}} 天内到期 / 已到期", d: T.expiryDays })}</dd>
        </dl>
        <p className="lg-caption" style={{ marginTop: 14 }}>
          {t(
            "lg.alerts.note",
            "这里的告警只在浏览器中计算、用于查看；邮件、Telegram 等通知由 Komari 后端按管理后台中的规则发送。",
          )}
        </p>
        <div style={{ marginTop: 12 }}>
          <AdminLinks />
        </div>
      </section>
    </div>
  );
}
