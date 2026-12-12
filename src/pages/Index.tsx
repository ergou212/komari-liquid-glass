import React, { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Popover } from "@radix-ui/themes";
import { SlidersHorizontal, ShieldAlert, Unplug } from "lucide-react";
import { useLiveData, useLiveDataMeta } from "@/contexts/LiveDataContext";
import { useNodeList } from "@/contexts/NodeListContext";
import { usePublicInfo } from "@/contexts/PublicInfoContext";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import { useFleetSummary } from "@/hooks/useFleet";
import { useNodeListPolling } from "@/hooks/useNodeListPolling";
import type { LiveData } from "@/types/LiveData";
import { GlassToggle } from "@/components/glass";
import { OverviewCards } from "@/components/dashboard/OverviewCards";
import { FleetChart } from "@/components/dashboard/FleetChart";
import { ServerBoard } from "@/components/dashboard/ServerBoard";
import { Collapse } from "@/components/motion";
import "@/components/dashboard/dashboard.css";

const EMPTY_LIVE: LiveData = { online: [], data: {} };

const SECTION_DEFAULTS = { overview: true, chart: true };
type SectionKey = keyof typeof SECTION_DEFAULTS;

/**
 * 首页 · 监控总览
 * 1. 连接 / HTTPS 提示（保留原逻辑）
 * 2. 标题 + 当前时间 + 版块显示设置（原「状态卡片显示设置」的延续）
 * 3. 总体监控数据（OverviewCards）
 * 4. 舰队趋势（FleetChart）
 * 5. 服务器列表（搜索 / 筛选 / 排序 / 卡片 · 表格）
 */
const Index = () => {
  const { t } = useTranslation();
  const { live_data, showCallout } = useLiveData();
  const { nodeList, isLoading, error } = useNodeList();
  const { publicInfo } = usePublicInfo();
  const { summary, onlineSet } = useFleetSummary();
  const [sections, setSections] = useLocalStorage<Record<SectionKey, boolean>>("lg.homeSections", SECTION_DEFAULTS);
  useNodeListPolling();

  const liveLoading = live_data === null && showCallout;
  const liveData = live_data?.data ?? EMPTY_LIVE;
  const listLoading = isLoading && !nodeList;

  return (
    <div className="lg-page">
      <Callouts />
      <div className="lg-page-head">
        <div className="min-w-0">
          <h1 className="lg-page-title">{t("lg.nav.overview", "总览")}</h1>
          <p className="lg-page-sub">
            {publicInfo?.description || t("lg.overviewSub", "所有服务器的实时状态")} · <Clock />
          </p>
        </div>
        <Popover.Root>
          <Popover.Trigger>
            <button type="button" className="lg-btn" data-variant="glass" data-size="sm" aria-label={t("status_settings", "显示设置")}>
              <SlidersHorizontal size={14} />
              <span className="hidden sm:inline">{t("lg.display", "显示")}</span>
            </button>
          </Popover.Trigger>
          <Popover.Content width="260px" align="end">
            <div className="flex flex-col gap-3">
              <span className="text-[13px] font-semibold">{t("status_settings", "显示设置")}</span>
              {(
                [
                  ["overview", t("lg.section.overview", "总体数据")],
                  ["chart", t("lg.section.chart", "趋势图表")],
                ] as const
              ).map(([k, label]) => (
                <label key={k} className="flex items-center justify-between gap-3 text-[13px]">
                  {label}
                  <GlassToggle
                    size="sm"
                    checked={sections[k]}
                    onCheckedChange={(v) => setSections((c) => ({ ...c, [k]: v }))}
                    aria-label={label}
                  />
                </label>
              ))}
            </div>
          </Popover.Content>
        </Popover.Root>
      </div>

      <Collapse open={!!error}>
        <div className="lg-banner" data-tone="danger">
          <ShieldAlert size={16} /> {error}
        </div>
      </Collapse>

      {sections.overview && <OverviewCards summary={summary} loading={listLoading || liveLoading} />}
      {sections.chart && <FleetChart />}

      <ServerBoard nodes={listLoading ? null : nodeList ?? []} liveData={liveData} onlineSet={onlineSet} liveLoading={liveLoading} />
    </div>
  );
};

/* 原 Callouts：非 HTTPS 警告、实时连接失败警告 */
const Callouts = React.memo(() => {
  const { t } = useTranslation();
  const { showCallout } = useLiveDataMeta();
  const isHttps = window.location.protocol === "https:";
  return (
    <>
      <Collapse open={!isHttps}>
        <div className="lg-banner" data-tone="warning">
          <ShieldAlert size={16} />
          <span>{t("warn_https")}</span>
        </div>
      </Collapse>
      <Collapse open={!showCallout}>
        <div className="lg-banner" data-tone="danger">
          <Unplug size={16} />
          <span>{t("warn_websocket")}</span>
        </div>
      </Collapse>
    </>
  );
});

const Clock = React.memo(() => {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => !document.hidden && setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const text = useMemo(() => now.toLocaleTimeString(), [now]);
  return <span className="lg-num">{text}</span>;
});

export default Index;
