import { LiveDataProvider } from "@/contexts/LiveDataContext";
import { AccountProvider } from "@/contexts/AccountContext";
import Footer from "../components/Footer";
import { Outlet, useLocation } from "react-router-dom";
import { usePublicInfo } from "@/contexts/PublicInfoContext";
import { useIsMobile } from "@/hooks/use-mobile";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useTranslation } from "react-i18next";
import { motion } from "motion/react";
import { SURFACE_MOTION } from "@/lib/motion";
import { useViewTransitionActive } from "@/lib/viewTransitionState";
import { RevealBoundary } from "@/components/motion/reveal";
import AppHeader from "@/components/layout/AppHeader";
import { MobileDock, SideDock } from "@/components/layout/AppNavigation";
import { NAV_ITEMS, navKeyFromPath } from "@/components/layout/nav";
import "@/components/layout/layout.css";

/**
 * 公开区布局（Komari Liquid Glass）
 * - 桌面 ≥1280：左侧浮动 Dock + 主内容
 * - 平板 768–1279：顶部导航分段控件，无侧栏
 * - 手机 <768：紧凑顶栏 + 底部 Dock
 * 保留原有主题托管配置：背景图（桌面 / 移动）、主要内容宽度、自定义页脚。
 */
const InnerLayout = () => {
  const { publicInfo } = usePublicInfo();
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const wide = useMediaQuery("(min-width: 1280px)");
  const location = useLocation();
  const viewTransitionActive = useViewTransitionActive();
  const routeSection = location.pathname.split("/").filter(Boolean)[0] ?? "home";
  const bgUrlDesktop = publicInfo?.theme_settings?.backgroundImageUrlDesktop;
  const bgUrlMobile = publicInfo?.theme_settings?.backgroundImageUrlMobile;
  const bgUrl = isMobile ? bgUrlMobile || bgUrlDesktop : bgUrlDesktop;
  const mainContentWidth = Number(publicInfo?.theme_settings?.mainContentWidth ?? 100) || 100;
  const navKey = navKeyFromPath(location.pathname);
  const nav = NAV_ITEMS.find((n) => n.key === navKey);
  const pageTitle = nav ? t(nav.labelKey, nav.fallback) : null;

  return (
    <div
      className="km-layout lg-app"
      data-has-bg={bgUrl ? "true" : undefined}
      style={{ backgroundImage: bgUrl ? `url(${bgUrl})` : undefined }}
    >
      <AppHeader pageTitle={pageTitle} />
      {wide && <SideDock />}
      <main
        className="km-main lg-main"
        data-side-dock={wide ? "true" : undefined}
        style={{ maxWidth: mainContentWidth >= 100 ? undefined : `${mainContentWidth}vw` }}
      >
        <motion.div
          key={routeSection}
          initial={viewTransitionActive ? false : SURFACE_MOTION.route.initial}
          animate={SURFACE_MOTION.route.animate}
          transition={SURFACE_MOTION.route.transition}
        >
          <RevealBoundary>
            <Outlet />
          </RevealBoundary>
        </motion.div>
      </main>
      <div className="lg-footer-wrap" data-side-dock={wide ? "true" : undefined}>
        <Footer />
      </div>
      {isMobile && <MobileDock />}
    </div>
  );
};

const IndexLayout = () => (
  <LiveDataProvider>
    <AccountProvider>
      <InnerLayout />
    </AccountProvider>
  </LiveDataProvider>
);

export default IndexLayout;
