import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useGlassMode } from "./engine/capability";
import { getGlassRenderer } from "./engine/renderer";
import { DampedFollower, clamp, dampFactor, lerp, SANS_FONT } from "./engine/physics";
import { cssVar, useGlassCanvas, useIsDark, useScratchCanvas } from "./engine/useGlassCanvas";
import { drawGlyph, type GlyphName } from "./glyphs";
import { cn } from "@/lib/utils";

/**
 * Liquid Glass Floating Dock（Dinggao 01 移植）
 * - 图标绘制进背景纹理，凸透镜在图标间滑动并折射放大（中心放大 0.115，边缘折射 25.5）
 * - 指针在 Dock 上时镜片跟随指针（位置阻尼 16，interactBlend 8.5），离开后回到当前页面
 * - 移动时横向拉伸 +22% / 纵向 -7%
 * - horizontal：手机底部导航（带标签）；vertical：桌面侧边快捷导航
 */

export type DockItem = {
  key: string;
  label: string;
  glyph: GlyphName;
  icon: ReactNode;
  to: string;
  badge?: number;
  external?: boolean;
};

type Props = {
  items: DockItem[];
  activeKey: string | null;
  orientation?: "horizontal" | "vertical";
  showLabels?: boolean;
  className?: string;
  "aria-label"?: string;
};

export function GlassDock({
  items,
  activeKey,
  orientation = "horizontal",
  showLabels = false,
  className,
  ...rest
}: Props) {
  const mode = useGlassMode();
  const dark = useIsDark();
  const innerRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLAnchorElement | null)[]>([]);
  const [rects, setRects] = useState<{ x: number; y: number; w: number; h: number }[]>([]);
  const vertical = orientation === "vertical";

  const measure = useCallback(() => {
    const next = itemRefs.current.map((el) =>
      el ? { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight } : { x: 0, y: 0, w: 0, h: 0 },
    );
    setRects((prev) =>
      prev.length === next.length &&
      prev.every((r, i) => r.x === next[i].x && r.y === next[i].y && r.w === next[i].w && r.h === next[i].h)
        ? prev
        : next,
    );
  }, []);
  useLayoutEffect(measure, [measure, items.length, showLabels]);
  useEffect(() => {
    const el = innerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure]);

  const activeIndex = items.findIndex((i) => i.key === activeKey);

  return (
    <nav
      aria-label={rest["aria-label"]}
      className={cn("lg-dock lg-glass", vertical ? "lg-dock-vertical" : "lg-dock-horizontal", className)}
      data-mode={mode}
    >
      <div
        ref={innerRef}
        className={cn("relative flex", vertical ? "flex-col gap-1" : "flex-row items-stretch justify-around gap-1")}
      >
        {mode === "webgl" ? (
          <DockCanvas
            items={items}
            rects={rects}
            activeIndex={activeIndex}
            vertical={vertical}
            showLabels={showLabels}
            dark={dark}
            hostRef={innerRef}
          />
        ) : (
          activeIndex >= 0 &&
          rects[activeIndex] && (
            <span
              aria-hidden
              className="lg-dock-thumb absolute"
              style={{
                left: 0,
                top: 0,
                width: rects[activeIndex].w,
                height: rects[activeIndex].h,
                transform: `translate(${rects[activeIndex].x}px, ${rects[activeIndex].y}px)`,
              }}
            />
          )
        )}
        {items.map((item, i) => {
          const content = (
            <>
              <span className={cn("lg-dock-icon", mode === "webgl" && "opacity-0")}>{item.icon}</span>
              {showLabels && (
                <span className={cn("lg-dock-label", mode === "webgl" && "opacity-0")}>{item.label}</span>
              )}
              {!!item.badge && item.badge > 0 && (
                <span className="lg-dock-badge lg-num">{item.badge > 99 ? "99+" : item.badge}</span>
              )}
            </>
          );
          const common = {
            ref: (el: HTMLAnchorElement | null) => {
              itemRefs.current[i] = el;
            },
            className: cn("lg-dock-item relative z-[1]", showLabels && "lg-dock-item-labeled"),
            "aria-label": item.label,
            title: vertical ? item.label : undefined,
            "aria-current": i === activeIndex ? ("page" as const) : undefined,
          };
          return item.external ? (
            <a key={item.key} href={item.to} {...common}>
              {content}
            </a>
          ) : (
            <Link key={item.key} to={item.to} {...common}>
              {content}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

function DockCanvas({
  items,
  rects,
  activeIndex,
  vertical,
  showLabels,
  dark,
  hostRef,
}: {
  items: DockItem[];
  rects: { x: number; y: number; w: number; h: number }[];
  activeIndex: number;
  vertical: boolean;
  showLabels: boolean;
  dark: boolean;
  hostRef: React.RefObject<HTMLDivElement | null>;
}) {
  const scratch = useScratchCanvas();
  const pos = useRef<DampedFollower | null>(null);
  const pointer = useRef<{ v: number | null; blend: number }>({ v: null, blend: 0 });
  const [hidden, setHidden] = useState(false);

  const { canvasRef, kick } = useGlassCanvas((ctx, s, dt) => {
    if (!rects.length) return false;
    const { w: W, h: H, dpr } = s;
    const axis = (r: { x: number; y: number; w: number; h: number }) => (vertical ? r.y + r.h / 2 : r.x + r.w / 2);
    const first = rects[0];
    const last = rects[rects.length - 1];
    const activeRect = rects[activeIndex] ?? null;
    const restTarget = activeRect ? axis(activeRect) : null;
    const pt = pointer.current;
    pt.blend = lerp(pt.blend, pt.v != null ? 1 : 0, dampFactor(8.5, dt));
    const pv = pt.v != null ? clamp(pt.v, axis(first), axis(last)) : null;
    let target: number | null;
    if (pv != null && restTarget != null) target = lerp(restTarget, pv, pt.blend);
    else if (pv != null) target = pv;
    else target = restTarget;

    const { canvas: bg, ctx: b } = scratch(W, H);
    const text1 = cssVar("--lg-text-1", dark ? "#f5f5f7" : "#1d1d1f");
    const text2 = cssVar("--lg-text-2", dark ? "#98989d" : "#86868b");
    const blue = cssVar("--lg-blue", "#007aff");
    const iconSize = 22 * dpr;
    rects.forEach((r, i) => {
      const cx = (r.x + r.w / 2) * dpr;
      const cy = showLabels ? (r.y + r.h / 2 - 7) * dpr : (r.y + r.h / 2) * dpr;
      const isActive = i === activeIndex;
      const color = isActive ? blue : text1;
      drawGlyph(b, items[i].glyph, cx, cy, iconSize, color, isActive ? 2.2 : 1.9);
      if (showLabels) {
        b.font = `${isActive ? 600 : 500} ${10 * dpr}px ${SANS_FONT}`;
        b.textAlign = "center";
        b.textBaseline = "middle";
        b.fillStyle = isActive ? blue : text2;
        b.fillText(items[i].label, cx, (r.y + r.h / 2 + 13) * dpr);
      }
    });

    if (target == null) {
      ctx.clearRect(0, 0, W, H);
      ctx.drawImage(bg, 0, 0);
      return false;
    }
    if (!pos.current) pos.current = new DampedFollower(target, 16, 16, 0.003);
    const p = pos.current.step(target, dt);
    const vel = pos.current.vel;
    const absV = clamp(Math.abs(vel), 0, 1);
    const ref = activeRect ?? first;
    const inset = 3 * dpr;
    let halfA = ((vertical ? ref.h : ref.w) / 2) * dpr - inset;
    let halfB = ((vertical ? ref.w : ref.h) / 2) * dpr - inset;
    halfA *= 1 + 0.22 * absV;
    halfB *= 1 - 0.07 * absV;
    const cross = vertical ? (ref.x + ref.w / 2) * dpr : (ref.y + ref.h / 2) * dpr;
    const renderer = getGlassRenderer();
    const minHalf = Math.min(halfA, halfB);
    const ok = renderer?.renderLens(
      bg,
      {
        width: W,
        height: H,
        cx: vertical ? cross : p * dpr,
        cy: vertical ? p * dpr : cross,
        halfW: vertical ? halfB : halfA,
        halfH: vertical ? halfA : halfB,
        radius: Math.min(minHalf, 16 * dpr),
        vel,
        scale: minHalf / 45.6,
        coreMag: 0.115,
        rim: 25.5,
        bezel: 0.74,
        aura: 0.8,
        dark,
      },
      ctx,
    );
    if (!ok) {
      ctx.clearRect(0, 0, W, H);
      ctx.drawImage(bg, 0, 0);
      setHidden(true);
      return false;
    }
    return !pos.current.settled(target, 0.05) || (pt.v == null && pt.blend > 0.01);
  });

  useEffect(kick, [kick, rects, activeIndex, dark, showLabels]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const r = host.getBoundingClientRect();
      pointer.current.v = vertical ? e.clientY - r.top : e.clientX - r.left;
      kick();
    };
    const leave = () => {
      pointer.current.v = null;
      kick();
    };
    host.addEventListener("pointermove", move);
    host.addEventListener("pointerleave", leave);
    return () => {
      host.removeEventListener("pointermove", move);
      host.removeEventListener("pointerleave", leave);
    };
  }, [hostRef, kick, vertical]);

  if (hidden) return null;
  return <canvas ref={canvasRef} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" />;
}

export default GlassDock;
