import { useEffect, useMemo, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Search, Server, CornerDownLeft, LayoutGrid, History, Bell, Settings2, SquareTerminal, X } from "lucide-react";
import { useNodeList } from "@/contexts/NodeListContext";
import { useLiveDataMeta } from "@/contexts/LiveDataContext";
import menuConfig from "@/config/menuConfig.json";
import type { MenuItem } from "@/types/menu";
import { isRegionMatch } from "@/utils/regionHelper";
import { SpecularFrame } from "./SpecularFrame";
import { cn } from "@/lib/utils";

/**
 * Optical Specular Command Bar（Dinggao 02）
 * 顶部 ⌘K / Ctrl+K 命令搜索：搜索服务器（名称 / 地区 / 系统 / 分组 / 标签）、跳转页面、跳转后台功能。
 * 数据全部来自 NodeListContext / LiveDataContext（真实数据），后台入口复用 config/menuConfig.json。
 */

type Cmd = {
  id: string;
  group: "servers" | "pages" | "admin";
  label: string;
  hint?: string;
  icon: React.ReactNode;
  online?: boolean;
  run: () => void;
};

function flattenMenu(items: MenuItem[], out: MenuItem[] = []) {
  for (const it of items) {
    if (it.children?.length) flattenMenu(it.children, out);
    else out.push(it);
  }
  return out;
}

export function CommandBarTrigger({ onOpen, compact }: { onOpen: () => void; compact?: boolean }) {
  const { t } = useTranslation();
  const [hover, setHover] = useState(false);
  const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
  if (compact) {
    return (
      <button
        type="button"
        className="lg-btn"
        data-variant="ghost"
        data-size="icon"
        onClick={onOpen}
        aria-label={t("lg.search", "搜索")}
      >
        <Search size={17} />
      </button>
    );
  }
  return (
    <SpecularFrame active={hover} radius={10} className="lg-cmd-trigger-wrap">
      <button
        type="button"
        onClick={onOpen}
        onPointerEnter={() => setHover(true)}
        onPointerLeave={() => setHover(false)}
        onFocus={() => setHover(true)}
        onBlur={() => setHover(false)}
        className="lg-cmd-trigger"
        aria-label={t("lg.search", "搜索")}
      >
        <Search size={14} />
        <span className="truncate">{t("lg.searchPlaceholderShort", "搜索服务器、页面")}</span>
        <kbd className="lg-kbd">{isMac ? "⌘K" : "Ctrl K"}</kbd>
      </button>
    </SpecularFrame>
  );
}

export function GlassCommandBar({
  open,
  onOpenChange,
  loggedIn,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  loggedIn: boolean;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { nodeList } = useNodeList();
  const { online } = useLiveDataMeta();
  const [q, setQ] = useState("");
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // 全局快捷键 ⌘K / Ctrl+K
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (open) {
      setQ("");
      setCursor(0);
    }
  }, [open]);

  const commands = useMemo<Cmd[]>(() => {
    const onlineSet = new Set(online ?? []);
    const go = (path: string, newTab?: boolean) => () => {
      onOpenChange(false);
      if (newTab) window.open(path, "_blank");
      else if (path.startsWith("/admin") || path === "/terminal") window.location.href = path;
      else navigate(path);
    };
    const servers: Cmd[] = (nodeList ?? []).map((n) => ({
      id: `s:${n.uuid}`,
      group: "servers",
      label: n.name,
      hint: [n.region, n.os, n.group].filter(Boolean).join(" · "),
      icon: <Server size={15} />,
      online: onlineSet.has(n.uuid),
      run: go(`/instance/${n.uuid}`),
    }));
    const pages: Cmd[] = [
      { id: "p:overview", group: "pages", label: t("lg.nav.overview", "总览"), icon: <LayoutGrid size={15} />, run: go("/") },
      { id: "p:servers", group: "pages", label: t("lg.nav.servers", "服务器"), icon: <Server size={15} />, run: go("/servers") },
      { id: "p:history", group: "pages", label: t("lg.nav.history", "历史记录"), icon: <History size={15} />, run: go("/history") },
      { id: "p:alerts", group: "pages", label: t("lg.nav.alerts", "告警"), icon: <Bell size={15} />, run: go("/alerts") },
    ];
    const admin: Cmd[] = loggedIn
      ? flattenMenu((menuConfig as { menu: MenuItem[] }).menu).map((m) => ({
          id: `a:${m.path}`,
          group: "admin",
          label: t(m.labelKey),
          hint: m.path,
          icon: m.path === "/terminal" ? <SquareTerminal size={15} /> : <Settings2 size={15} />,
          run: go(m.path, m.newTab),
        }))
      : [];
    return [...servers, ...pages, ...admin];
  }, [nodeList, online, loggedIn, navigate, onOpenChange, t]);

  const results = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) {
      return [
        ...commands.filter((c) => c.group === "pages"),
        ...commands.filter((c) => c.group === "servers").slice(0, 8),
        ...commands.filter((c) => c.group === "admin").slice(0, 6),
      ];
    }
    const nodeByUuid = new Map((nodeList ?? []).map((n) => [n.uuid, n]));
    return commands
      .filter((c) => {
        if (c.label.toLowerCase().includes(term) || c.hint?.toLowerCase().includes(term)) return true;
        if (c.group === "servers") {
          const n = nodeByUuid.get(c.id.slice(2));
          return !!n && (isRegionMatch(n.region, term) || n.tags?.toLowerCase().includes(term));
        }
        return false;
      })
      .slice(0, 40);
  }, [commands, q, nodeList]);

  useEffect(() => setCursor(0), [q]);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${cursor}"]`)?.scrollIntoView({ block: "nearest" });
  }, [cursor]);

  const groupLabel = {
    servers: t("lg.nav.servers", "服务器"),
    pages: t("lg.cmd.pages", "页面"),
    admin: t("lg.cmd.admin", "管理后台"),
  };

  let lastGroup = "";
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="lg-cmd-overlay" />
        <Dialog.Content
          className="lg-cmd lg-glass lg-glass-strong"
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            inputRef.current?.focus();
          }}
        >
          <Dialog.Title className="sr-only">{t("lg.search", "搜索")}</Dialog.Title>
          <SpecularFrame active={open} radius={14} className="lg-cmd-input-wrap">
            <Search size={17} className="lg-cmd-input-icon" />
            <input
              ref={inputRef}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t("lg.searchPlaceholder", "搜索服务器、地区、系统，或跳转到页面…")}
              className="lg-cmd-input"
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setCursor((c) => Math.min(results.length - 1, c + 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setCursor((c) => Math.max(0, c - 1));
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  results[cursor]?.run();
                }
              }}
              aria-activedescendant={results[cursor] ? `lg-cmd-${cursor}` : undefined}
              aria-controls="lg-cmd-list"
              role="combobox"
              aria-expanded
            />
            <Dialog.Close asChild>
              <button type="button" className="lg-cmd-close" aria-label={t("common.close", "关闭")}>
                <kbd className="lg-kbd lg-cmd-close-kbd">esc</kbd>
                <X size={16} className="lg-cmd-close-x" />
              </button>
            </Dialog.Close>
          </SpecularFrame>
          <div ref={listRef} id="lg-cmd-list" role="listbox" className="lg-cmd-list">
            {results.length === 0 && <div className="lg-cmd-empty">{t("lg.cmd.empty", "没有匹配的结果")}</div>}
            {results.map((c, i) => {
              const header = c.group !== lastGroup ? groupLabel[c.group] : null;
              lastGroup = c.group;
              return (
                <div key={c.id}>
                  {header && <div className="lg-cmd-group">{header}</div>}
                  <div
                    id={`lg-cmd-${i}`}
                    role="option"
                    aria-selected={i === cursor}
                    data-index={i}
                    className={cn("lg-cmd-item", i === cursor && "is-active")}
                    onPointerMove={() => setCursor(i)}
                    onClick={() => c.run()}
                  >
                    <span className="lg-cmd-item-icon">{c.icon}</span>
                    <span className="min-w-0 flex-1 truncate">{c.label}</span>
                    {c.hint && <span className="lg-cmd-item-hint truncate">{c.hint}</span>}
                    {c.online !== undefined && (
                      <span className="lg-dot" data-status={c.online ? "online" : "offline"} />
                    )}
                    {i === cursor && <CornerDownLeft size={13} className="opacity-50" />}
                  </div>
                </div>
              );
            })}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export default GlassCommandBar;
