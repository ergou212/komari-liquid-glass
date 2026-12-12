import { useMemo } from "react";
import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { LayoutGrid, Server, History, Bell, SlidersHorizontal, SquareTerminal } from "lucide-react";
import { GlassDock, type DockItem } from "@/components/glass";
import { useFleetAlerts } from "@/hooks/useFleet";
import { useAccount } from "@/contexts/AccountContext";
import { NAV_ITEMS, navKeyFromPath } from "./nav";

const ICONS = {
  overview: <LayoutGrid />,
  servers: <Server />,
  history: <History />,
  alerts: <Bell />,
};

function usePrimaryItems(): DockItem[] {
  const { t } = useTranslation();
  const alerts = useFleetAlerts();
  const critical = alerts.filter((a) => a.severity === "critical").length;
  return useMemo(
    () =>
      NAV_ITEMS.map((n) => ({
        key: n.key,
        label: t(n.labelKey, n.fallback),
        glyph: n.glyph,
        icon: ICONS[n.key],
        to: n.path,
        badge: n.key === "alerts" ? critical : undefined,
      })),
    [t, critical],
  );
}

/** 手机：底部 Liquid Glass Dock（带标签，镜片随点按滑动） */
export function MobileDock() {
  const { t } = useTranslation();
  const location = useLocation();
  const items = usePrimaryItems();
  return (
    <div className="lg-mobile-dock">
      <GlassDock
        aria-label={t("lg.nav.label", "主导航")}
        items={items}
        activeKey={navKeyFromPath(location.pathname)}
        orientation="horizontal"
        showLabels
      />
    </div>
  );
}

/** 桌面：左侧浮动 Dock（主导航 + 管理员快捷入口） */
export function SideDock() {
  const { t } = useTranslation();
  const location = useLocation();
  const { account } = useAccount();
  const primary = usePrimaryItems();
  const items = useMemo<DockItem[]>(() => {
    if (!account?.logged_in) return primary;
    return [
      ...primary,
      {
        key: "admin",
        label: t("lg.admin", "管理后台"),
        glyph: "admin",
        icon: <SlidersHorizontal />,
        to: "/admin/dashboard",
        external: true,
      },
      {
        key: "terminal",
        label: t("operations.workbench", "运维工作台"),
        glyph: "terminal",
        icon: <SquareTerminal />,
        to: "/terminal",
        external: true,
      },
    ];
  }, [account?.logged_in, primary, t]);
  return (
    <div className="lg-side-dock">
      <GlassDock
        aria-label={t("lg.nav.label", "主导航")}
        items={items}
        activeKey={navKeyFromPath(location.pathname)}
        orientation="vertical"
      />
    </div>
  );
}
