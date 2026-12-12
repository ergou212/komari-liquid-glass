import { useContext, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { DropdownMenu, Popover } from "@radix-ui/themes";
import { Bell, ChevronRight, LogIn, LogOut, Monitor, Moon, Sun, Languages, Sparkles, LayoutDashboard } from "lucide-react";
import { usePublicInfo } from "@/contexts/PublicInfoContext";
import { useAccount } from "@/contexts/AccountContext";
import { useLiveDataMeta } from "@/contexts/LiveDataContext";
import { ThemeContext } from "@/contexts/ThemeContext";
import { useFleetAlerts, useFleetSummary, useOnlineEvents, type FleetAlert } from "@/hooks/useFleet";
import { useIsMobile } from "@/hooks/use-mobile";
import { loginPath } from "@/utils/loginRedirect";
import { SUPPORTED_LANGUAGES } from "@/i18n/config";
import { writeLanguageCookie } from "@/utils/language";
import { GlassIsland, GlassSegmentedControl, GlassToggle, useGlassMode, setGlassEnabled, useIsDark } from "@/components/glass";
import { CommandBarTrigger, GlassCommandBar } from "@/components/glass/GlassCommandBar";
import Flag from "@/components/Flag";
import { KomariMark } from "./KomariMark";
import { NAV_ITEMS, navKeyFromPath } from "./nav";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { alertText } from "./alertText";

/**
 * 顶部悬浮导航栏（Liquid Glass 材质）
 * 左：Logo · 产品名 · 当前页面
 * 中：≥1280 命令搜索栏；768–1279 导航分段控件（总览 / 服务器 / 历史 / 告警）
 * 右：灵动岛（实时连接 + 在线数 + 上下线事件）· 通知中心 · 主题开关 · 用户头像
 */
export default function AppHeader({ pageTitle }: { pageTitle?: string | null }) {
  const { t } = useTranslation();
  const { publicInfo } = usePublicInfo();
  const { account } = useAccount();
  const location = useLocation();
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const wide = useMediaQuery("(min-width: 1280px)");
  const [cmdOpen, setCmdOpen] = useState(false);
  const activeKey = navKeyFromPath(location.pathname);
  const siteName = publicInfo?.sitename || "Komari";

  return (
    <header className="lg-header-wrap">
      <div className="lg-header lg-glass">
        <Link to="/" className="lg-header-brand" aria-label={siteName}>
          <KomariMark size={28} />
          <span className="lg-header-name truncate">{siteName}</span>
          {pageTitle && !isMobile && (
            <>
              <span className="lg-header-sep" aria-hidden />
              <span className="lg-header-page truncate">{pageTitle}</span>
            </>
          )}
        </Link>

        <div className="lg-header-center">
          {wide ? (
            <CommandBarTrigger onOpen={() => setCmdOpen(true)} />
          ) : !isMobile ? (
            <GlassSegmentedControl
              aria-label={t("lg.nav.label", "主导航")}
              value={activeKey ?? ("" as never)}
              onChange={(k) => navigate(NAV_ITEMS.find((n) => n.key === k)!.path)}
              options={NAV_ITEMS.map((n) => ({ value: n.key, label: t(n.labelKey, n.fallback) }))}
            />
          ) : null}
        </div>

        <div className="lg-header-right">
          <ConnectionIsland compact={isMobile} />
          {!wide && <CommandBarTrigger compact onOpen={() => setCmdOpen(true)} />}
          {!isMobile && <NotificationCenter />}
          {!isMobile && <ThemeToggle />}
          <AccountMenu loggedIn={!!account?.logged_in} username={account?.username} />
        </div>
      </div>
      <GlassCommandBar open={cmdOpen} onOpenChange={setCmdOpen} loggedIn={!!account?.logged_in} />
    </header>
  );
}

/* ── 灵动岛：实时连接状态 ── */
function ConnectionIsland({ compact }: { compact: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { showCallout, hasLiveData } = useLiveDataMeta();
  const { summary } = useFleetSummary();
  const ev = useOnlineEvents();
  const state = !showCallout ? "error" : !hasLiveData ? "connecting" : "live";
  const event = useMemo(
    () =>
      ev
        ? {
            id: ev.id,
            tone: ev.online ? ("success" as const) : ("danger" as const),
            text: (
              <span className="max-w-[220px] truncate">
                {ev.name} {ev.online ? t("lg.island.cameOnline", "已上线") : t("lg.island.wentOffline", "已离线")}
              </span>
            ),
          }
        : null,
    [ev, t],
  );
  const stateLabel =
    state === "error" ? t("lg.island.disconnected", "连接中断") : state === "connecting" ? t("lg.island.connecting", "连接中") : t("lg.island.live", "实时");
  return (
    <GlassIsland
      badge={summary?.offline ?? 0}
      badgeTone="danger"
      event={event}
      onClick={() => navigate("/alerts")}
      title={`${stateLabel}${summary ? ` · ${summary.online}/${summary.total}` : ""}`}
    >
      <span className="lg-island-live" data-state={state} />
      {!compact && <span>{stateLabel}</span>}
      {summary && (
        <span className="lg-num" style={{ opacity: 0.85 }}>
          {summary.online}/{summary.total}
        </span>
      )}
    </GlassIsland>
  );
}

/* ── 主题开关（Fluid Toggle：开 = 深色） ── */
function ThemeToggle() {
  const { t } = useTranslation();
  const { setAppearance } = useContext(ThemeContext);
  const dark = useIsDark();
  return (
    <span className="inline-flex items-center gap-1.5" title={t("common.appearance", "Appearance")}>
      <Sun size={14} className="lg-header-icon" aria-hidden />
      <GlassToggle
        size="sm"
        tone="blue"
        checked={dark}
        onCheckedChange={(v) => setAppearance(v ? "dark" : "light")}
        aria-label={t("lg.darkMode", "深色模式")}
      />
      <Moon size={14} className="lg-header-icon" aria-hidden />
    </span>
  );
}

/* ── 通知中心：派生告警 ── */
function NotificationCenter() {
  const { t } = useTranslation();
  const alerts = useFleetAlerts();
  const critical = alerts.filter((a) => a.severity === "critical").length;
  return (
    <Popover.Root>
      <Popover.Trigger>
        <button type="button" className="lg-btn relative" data-variant="ghost" data-size="icon" aria-label={t("lg.notifications", "通知中心")}>
          <Bell size={17} />
          {alerts.length > 0 && (
            <span className="lg-bell-badge lg-num" data-critical={critical > 0}>
              {alerts.length > 99 ? "99+" : alerts.length}
            </span>
          )}
        </button>
      </Popover.Trigger>
      <Popover.Content width="340px" className="lg-notify" align="end">
        <div className="lg-notify-head">
          <span className="lg-section-title" style={{ fontSize: 15 }}>
            {t("lg.notifications", "通知中心")}
          </span>
          <span className="lg-caption">{t("lg.notify.derived", "基于实时数据")}</span>
        </div>
        {alerts.length === 0 ? (
          <div className="lg-notify-empty">{t("lg.notify.allClear", "一切正常，没有需要关注的服务器")}</div>
        ) : (
          <div className="lg-notify-list">
            {alerts.slice(0, 8).map((a) => (
              <AlertRow key={a.id} alert={a} />
            ))}
          </div>
        )}
        <Popover.Close>
          <Link to="/alerts" className="lg-notify-more">
            {t("lg.notify.viewAll", "查看全部告警")}
            <ChevronRight size={14} />
          </Link>
        </Popover.Close>
      </Popover.Content>
    </Popover.Root>
  );
}

export function AlertRow({ alert }: { alert: FleetAlert }) {
  const { t } = useTranslation();
  return (
    <Link to={`/instance/${alert.uuid}`} className="lg-alert-row">
      <span className="lg-dot" data-status={alert.severity === "critical" ? "offline" : "warning"} />
      <Flag flag={alert.region} size="4" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-medium">{alert.name}</span>
        <span className="lg-caption block truncate">{alertText(alert, t)}</span>
      </span>
    </Link>
  );
}

/* ── 用户头像菜单 ── */
function AccountMenu({ loggedIn, username }: { loggedIn: boolean; username?: string }) {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const { appearance, setAppearance } = useContext(ThemeContext);
  const glassMode = useGlassMode();
  const isMobile = useIsMobile();
  if (!loggedIn) {
    return (
      <a href={loginPath(location.pathname, location.search)} className="lg-btn" data-variant="primary" data-size="sm">
        <LogIn size={14} />
        {!isMobile && t("login.title", "登录")}
      </a>
    );
  }
  const initial = (username || "A").slice(0, 1).toUpperCase();
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger>
        <button type="button" className="lg-avatar" aria-label={username}>
          {initial}
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end" className="lg-menu">
        <DropdownMenu.Label>{username}</DropdownMenu.Label>
        <DropdownMenu.Item onSelect={() => (window.location.href = "/admin/dashboard")}>
          <LayoutDashboard size={14} /> {t("lg.admin", "管理后台")}
        </DropdownMenu.Item>
        <DropdownMenu.Separator />
        <DropdownMenu.Sub>
          <DropdownMenu.SubTrigger>
            <Sun size={14} /> {t("common.appearance", "外观")}
          </DropdownMenu.SubTrigger>
          <DropdownMenu.SubContent>
            {(
              [
                ["light", <Sun size={14} key="l" />, t("theme.light", "浅色")],
                ["dark", <Moon size={14} key="d" />, t("theme.dark", "深色")],
                ["system", <Monitor size={14} key="s" />, t("theme.system", "跟随系统")],
              ] as const
            ).map(([k, icon, label]) => (
              <DropdownMenu.CheckboxItem key={k} checked={appearance === k} onCheckedChange={() => setAppearance(k)}>
                {icon} {label}
              </DropdownMenu.CheckboxItem>
            ))}
          </DropdownMenu.SubContent>
        </DropdownMenu.Sub>
        <DropdownMenu.Sub>
          <DropdownMenu.SubTrigger>
            <Languages size={14} /> {t("common.language", "语言")}
          </DropdownMenu.SubTrigger>
          <DropdownMenu.SubContent>
            {SUPPORTED_LANGUAGES.map((lang) => (
              <DropdownMenu.CheckboxItem
                key={lang.code}
                checked={i18n.language === lang.code}
                onCheckedChange={() => {
                  void i18n.changeLanguage(lang.code);
                  writeLanguageCookie(lang.code);
                }}
              >
                {lang.name}
              </DropdownMenu.CheckboxItem>
            ))}
          </DropdownMenu.SubContent>
        </DropdownMenu.Sub>
        <DropdownMenu.CheckboxItem checked={glassMode === "webgl"} onCheckedChange={(v) => setGlassEnabled(!!v)}>
          <Sparkles size={14} /> {t("lg.glassEffect", "液态玻璃光学效果")}
        </DropdownMenu.CheckboxItem>
        <DropdownMenu.Separator />
        <DropdownMenu.Item color="red" onSelect={() => window.open("/api/logout", "_self")}>
          <LogOut size={14} /> {t("common.logout", "退出登录")}
        </DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  );
}
