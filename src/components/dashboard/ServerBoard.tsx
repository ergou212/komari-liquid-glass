import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Search, X } from "lucide-react";
import { Select } from "@radix-ui/themes";
import type { NodeBasicInfo } from "@/contexts/NodeListContext";
import type { LiveData } from "@/types/LiveData";
import { usePublicInfo } from "@/contexts/PublicInfoContext";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import { compareNodesByStatus } from "@/utils/nodeOrder";
import { isRegionMatch } from "@/utils/regionHelper";
import { GlassSegmentedControl } from "@/components/glass";
import Loading from "@/components/loading";
import { ServerCard } from "./ServerCard";

const NodeTable = React.lazy(() => import("@/components/NodeTable"));

/**
 * 服务器列表：搜索（/ 聚焦，Esc 清空）· 状态筛选 · 分组 · 排序 · 卡片 / 表格视图
 * 表格视图复用原 NodeTable（保留其列排序与行展开能力）。
 */

type StatusFilter = "all" | "online" | "offline";
type SortKey = "default" | "name" | "cpu" | "memory" | "disk" | "up" | "down" | "uptime";
type View = "grid" | "table";

type Props = {
  nodes: NodeBasicInfo[] | null;
  liveData: LiveData;
  onlineSet: ReadonlySet<string>;
  liveLoading: boolean;
  /** 仅显示前 N 张（首页） */
  limit?: number;
  title?: React.ReactNode;
  action?: React.ReactNode;
};

export function ServerBoard({ nodes, liveData, onlineSet, liveLoading, limit, title, action }: Props) {
  const { t } = useTranslation();
  const { publicInfo } = usePublicInfo();
  const [q, setQ] = useState("");
  const [status, setStatus] = useLocalStorage<StatusFilter>("lg.statusFilter", "all");
  const [group, setGroup] = useLocalStorage<string>("nodeSelectedGroup", "all");
  const [sort, setSort] = useLocalStorage<SortKey>("lg.sort", "default");
  const [view, setView] = useLocalStorage<View>("nodeViewMode", "grid");
  const searchRef = useRef<HTMLInputElement>(null);
  const showIp = Boolean(publicInfo?.theme_settings?.showIpTagsInCard);
  const offlinePos = publicInfo?.theme_settings?.offlineServerPosition;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (e.key === "/" && !e.metaKey && !e.ctrlKey && tag !== "INPUT" && tag !== "TEXTAREA") {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const groups = useMemo(() => {
    const s = new Set<string>();
    (nodes ?? []).forEach((n) => n.group?.trim() && s.add(n.group));
    return [...s].sort();
  }, [nodes]);

  const filtered = useMemo(() => {
    let list = nodes ?? [];
    if (group !== "all") list = list.filter((n) => n.group === group);
    if (status !== "all") list = list.filter((n) => (status === "online") === onlineSet.has(n.uuid));
    const term = q.trim().toLowerCase();
    if (term) {
      list = list.filter(
        (n) =>
          n.name.toLowerCase().includes(term) ||
          n.os.toLowerCase().includes(term) ||
          n.arch.toLowerCase().includes(term) ||
          (n.group ?? "").toLowerCase().includes(term) ||
          (n.tags ?? "").toLowerCase().includes(term) ||
          (n.ipv4 ?? "").includes(term) ||
          isRegionMatch(n.region, term),
      );
    }
    const d = liveData.data;
    const metric = (n: NodeBasicInfo): number => {
      const r = d[n.uuid];
      if (!r || !onlineSet.has(n.uuid)) return -1;
      switch (sort) {
        case "cpu":
          return r.cpu.usage;
        case "memory":
          return n.mem_total ? r.ram.used / n.mem_total : 0;
        case "disk":
          return n.disk_total ? r.disk.used / n.disk_total : 0;
        case "up":
          return r.network.up;
        case "down":
          return r.network.down;
        case "uptime":
          return r.uptime;
        default:
          return 0;
      }
    };
    const sorted = [...list];
    if (sort === "default") sorted.sort((a, b) => compareNodesByStatus(a, b, onlineSet, offlinePos));
    else if (sort === "name") sorted.sort((a, b) => a.name.localeCompare(b.name));
    else sorted.sort((a, b) => metric(b) - metric(a));
    return sorted;
  }, [nodes, group, status, q, onlineSet, liveData.data, sort, offlinePos]);

  const shown = limit ? filtered.slice(0, limit) : filtered;
  const onlineCount = (nodes ?? []).filter((n) => onlineSet.has(n.uuid)).length;
  const total = nodes?.length ?? 0;

  return (
    <section className="lg-board">
      <div className="lg-board-head">
        <div className="flex items-baseline gap-3">
          {title ?? <h2 className="lg-section-title">{t("lg.nav.servers", "服务器")}</h2>}
          <span className="lg-caption lg-num">
            {t("lg.countOf", { defaultValue: "{{shown}} / {{total}} 台", shown: filtered.length, total })}
          </span>
        </div>
        {action}
      </div>

      <div className="lg-toolbar">
        <label className="lg-search">
          <Search size={15} className="lg-search-icon" />
          <input
            ref={searchRef}
            className="lg-input"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setQ("")}
            placeholder={t("lg.searchServers", "搜索名称、地区、系统、分组、标签")}
            aria-label={t("lg.searchServers", "搜索服务器")}
          />
          {q ? (
            <button type="button" className="lg-search-clear" onClick={() => setQ("")} aria-label={t("common.clear", "清除")}>
              <X size={13} />
            </button>
          ) : (
            <kbd className="lg-kbd lg-search-kbd">/</kbd>
          )}
        </label>
        <GlassSegmentedControl
          size="sm"
          aria-label={t("lg.filter.status", "状态")}
          value={status}
          onChange={setStatus}
          options={[
            { value: "all", label: `${t("lg.filter.all", "全部")}` },
            { value: "online", label: `${t("nodeCard.online", "在线")} ${onlineCount}` },
            { value: "offline", label: `${t("nodeCard.offline", "离线")} ${total - onlineCount}` },
          ]}
        />
        {groups.length > 0 && (
          <Select.Root value={group} onValueChange={setGroup} size="1">
            <Select.Trigger variant="soft" className="lg-select" aria-label={t("lg.filter.group", "分组")} />
            <Select.Content>
              <Select.Item value="all">{t("lg.filter.allGroups", "全部分组")}</Select.Item>
              {groups.map((g) => (
                <Select.Item key={g} value={g}>
                  {g}
                </Select.Item>
              ))}
            </Select.Content>
          </Select.Root>
        )}
        <Select.Root value={sort} onValueChange={(v) => setSort(v as SortKey)} size="1">
          <Select.Trigger variant="soft" className="lg-select" aria-label={t("lg.sort.label", "排序")} />
          <Select.Content>
            <Select.Item value="default">{t("lg.sort.default", "默认排序")}</Select.Item>
            <Select.Item value="name">{t("lg.sort.name", "名称")}</Select.Item>
            <Select.Item value="cpu">{t("lg.sort.cpu", "CPU 占用")}</Select.Item>
            <Select.Item value="memory">{t("lg.sort.memory", "内存占用")}</Select.Item>
            <Select.Item value="disk">{t("lg.sort.disk", "磁盘占用")}</Select.Item>
            <Select.Item value="up">{t("lg.sort.up", "上行速度")}</Select.Item>
            <Select.Item value="down">{t("lg.sort.down", "下行速度")}</Select.Item>
            <Select.Item value="uptime">{t("lg.sort.uptime", "运行时间")}</Select.Item>
          </Select.Content>
        </Select.Root>
        {!limit && (
          <GlassSegmentedControl
            size="sm"
            aria-label={t("lg.view", "视图")}
            value={view}
            onChange={setView}
            options={[
              { value: "grid", label: t("lg.viewGrid", "卡片") },
              { value: "table", label: t("lg.viewTable", "表格") },
            ]}
          />
        )}
      </div>

      {nodes === null ? (
        <div className="lg-grid">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="lg-card lg-skeleton-card" />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <div className="lg-empty">
          {q ? t("lg.noMatch", "没有匹配的服务器") : t("lg.noServers", "还没有服务器。登录后台添加第一台服务器后，这里会显示实时数据。")}
        </div>
      ) : view === "table" && !limit ? (
        <div className="lg-card lg-table-wrap">
          <Suspense fallback={<Loading reveal={false} />}>
            <NodeTable nodes={shown} liveData={liveData} onlineSet={onlineSet} liveLoading={liveLoading} />
          </Suspense>
        </div>
      ) : (
        <div className="lg-grid">
          {shown.map((n) => (
            <ServerCard
              key={n.uuid}
              node={n}
              live={liveData.data[n.uuid]}
              online={onlineSet.has(n.uuid)}
              liveLoading={liveLoading}
              showIp={showIp}
            />
          ))}
        </div>
      )}
    </section>
  );
}

export default ServerBoard;
