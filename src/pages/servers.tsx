import { useTranslation } from "react-i18next";
import { useLiveData } from "@/contexts/LiveDataContext";
import { useNodeList } from "@/contexts/NodeListContext";
import { useFleetSummary } from "@/hooks/useFleet";
import { useNodeListPolling } from "@/hooks/useNodeListPolling";
import type { LiveData } from "@/types/LiveData";
import { ServerBoard } from "@/components/dashboard/ServerBoard";
import "@/components/dashboard/dashboard.css";

const EMPTY_LIVE: LiveData = { online: [], data: {} };

/** 服务器列表页：完整列表（卡片 / 表格），搜索、筛选、排序 */
export default function ServersPage() {
  const { t } = useTranslation();
  const { live_data, showCallout } = useLiveData();
  const { nodeList, isLoading } = useNodeList();
  const { onlineSet, summary } = useFleetSummary();
  useNodeListPolling();
  return (
    <div className="lg-page">
      <div className="lg-page-head">
        <div>
          <h1 className="lg-page-title">{t("lg.nav.servers", "服务器")}</h1>
          <p className="lg-page-sub lg-num">
            {summary
              ? t("lg.serversSub", { defaultValue: "{{online}} 台在线 · {{offline}} 台离线", online: summary.online, offline: summary.offline })
              : " "}
          </p>
        </div>
      </div>
      <ServerBoard
        title={<span />}
        nodes={isLoading && !nodeList ? null : nodeList ?? []}
        liveData={live_data?.data ?? EMPTY_LIVE}
        onlineSet={onlineSet}
        liveLoading={live_data === null && showCallout}
      />
    </div>
  );
}
