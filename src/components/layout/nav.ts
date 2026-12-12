import type { GlyphName } from "@/components/glass/glyphs";

/** 公开区导航（总览 / 服务器 / 历史记录 / 告警） */
export type NavKey = "overview" | "servers" | "history" | "alerts";
export const NAV_ITEMS: { key: NavKey; path: string; glyph: GlyphName; labelKey: string; fallback: string }[] = [
  { key: "overview", path: "/", glyph: "overview", labelKey: "lg.nav.overview", fallback: "总览" },
  { key: "servers", path: "/servers", glyph: "servers", labelKey: "lg.nav.servers", fallback: "服务器" },
  { key: "history", path: "/history", glyph: "history", labelKey: "lg.nav.history", fallback: "历史记录" },
  { key: "alerts", path: "/alerts", glyph: "alerts", labelKey: "lg.nav.alerts", fallback: "告警" },
];

export function navKeyFromPath(pathname: string): NavKey | null {
  if (pathname === "/" || pathname === "") return "overview";
  if (pathname.startsWith("/servers") || pathname.startsWith("/instance")) return "servers";
  if (pathname.startsWith("/history")) return "history";
  if (pathname.startsWith("/alerts")) return "alerts";
  return null;
}
