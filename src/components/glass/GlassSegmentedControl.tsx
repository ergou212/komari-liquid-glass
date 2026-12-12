import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { useGlassMode } from "./engine/capability";
import { getGlassRenderer } from "./engine/renderer";
import { DampedFollower, clamp, dampFactor, lerp, drawRoundedRect, SANS_FONT } from "./engine/physics";
import { cssVar, useGlassCanvas, useIsDark, useScratchCanvas } from "./engine/useGlassCanvas";
import { cn } from "@/lib/utils";

/**
 * Liquid Glass Segmented Capsule（Dinggao 03 移植）
 * - 选中块为 WebGL2 凸透镜：边缘折射 + RGB 1.12/1.00/0.88 色散 + 双向 Fresnel
 * - 位置阻尼 13.5、速度平滑 14（与原作一致），移动时横向拉伸 +22%、纵向 -7%
 * - 指针悬停时镜片被「磁吸」向指针（Magnetic Interaction，混合系数随 interactBlend 6.5 平滑）
 * - 真实 <button role="tab"> 承担点击 / 键盘 / 读屏；Canvas 只负责视觉
 * - WebGL2 不可用 / 减少动态效果：CSS 滑块降级
 */

export type SegmentOption<T extends string> = { value: T; label: string; title?: string };

type Props<T extends string> = {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  size?: "sm" | "md";
  "aria-label"?: string;
  className?: string;
  /** 撑满父容器宽度，各段等分 */
  fill?: boolean;
};

export function GlassSegmentedControl<T extends string>({
  options,
  value,
  onChange,
  size = "md",
  className,
  fill = false,
  ...rest
}: Props<T>) {
  const mode = useGlassMode();
  const dark = useIsDark();
  const rootRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [rects, setRects] = useState<{ x: number; w: number }[]>([]);
  const activeIndex = Math.max(0, options.findIndex((o) => o.value === value));

  const measure = useCallback(() => {
    const root = rootRef.current;
    if (!root) return;
    const next = btnRefs.current.map((b) => (b ? { x: b.offsetLeft, w: b.offsetWidth } : { x: 0, w: 0 }));
    setRects((prev) =>
      prev.length === next.length && prev.every((r, i) => r.x === next[i].x && r.w === next[i].w) ? prev : next,
    );
  }, []);

  useLayoutEffect(measure, [measure, options]);
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    document.fonts?.ready.then(measure).catch(() => {});
    return () => ro.disconnect();
  }, [measure]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const dir = e.key === "ArrowRight" ? 1 : -1;
    const next = (activeIndex + dir + options.length) % options.length;
    onChange(options[next].value);
    btnRefs.current[next]?.focus();
  };

  const h = size === "sm" ? 28 : 32;
  const active = rects[activeIndex];

  return (
    <div
      ref={rootRef}
      role="tablist"
      aria-label={rest["aria-label"]}
      onKeyDown={onKeyDown}
      className={cn("lg-seg relative inline-flex select-none", fill && "flex w-full", className)}
      style={{ height: h, borderRadius: 999, padding: 2 }}
      data-mode={mode}
    >
      {mode === "webgl" ? (
        <SegmentCanvas
          rects={rects}
          labels={options.map((o) => o.label)}
          activeIndex={activeIndex}
          height={h}
          size={size}
          dark={dark}
          rootRef={rootRef}
        />
      ) : (
        <>
          <span aria-hidden className="lg-seg-track absolute inset-0 rounded-full" />
          {active && (
            <span
              aria-hidden
              className="lg-seg-thumb absolute rounded-full"
              style={{
                top: 2,
                bottom: 2,
                left: 0,
                width: active.w,
                transform: `translateX(${active.x}px)`,
              }}
            />
          )}
        </>
      )}
      {options.map((o, i) => (
        <button
          key={o.value}
          ref={(el) => {
            btnRefs.current[i] = el;
          }}
          type="button"
          role="tab"
          aria-selected={i === activeIndex}
          tabIndex={i === activeIndex ? 0 : -1}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={cn(
            "lg-seg-btn relative z-[1] whitespace-nowrap rounded-full outline-none",
            fill && "flex-1",
            mode === "webgl" && "lg-seg-btn-canvas",
          )}
          style={{
            padding: size === "sm" ? "0 10px" : "0 14px",
            fontSize: size === "sm" ? 12 : 13,
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function SegmentCanvas({
  rects,
  labels,
  activeIndex,
  height,
  size,
  dark,
  rootRef,
}: {
  rects: { x: number; w: number }[];
  labels: string[];
  activeIndex: number;
  height: number;
  size: "sm" | "md";
  dark: boolean;
  rootRef: React.RefObject<HTMLDivElement | null>;
}) {
  const scratch = useScratchCanvas();
  const pos = useRef<DampedFollower | null>(null);
  const width = useRef<DampedFollower | null>(null);
  const pointer = useRef<{ x: number | null; blend: number }>({ x: null, blend: 0 });
  const colors = useRef({ text1: "#1d1d1f", text2: "#86868b", track: "rgba(118,118,128,0.12)" });

  useEffect(() => {
    colors.current = {
      text1: cssVar("--lg-text-1", dark ? "#f5f5f7" : "#1d1d1f"),
      text2: cssVar("--lg-text-2", dark ? "#98989d" : "#86868b"),
      track: dark ? "rgba(118,118,128,0.24)" : "rgba(118,118,128,0.12)",
    };
  }, [dark]);

  const { canvasRef, kick } = useGlassCanvas((ctx, s, dt) => {
    const target = rects[activeIndex];
    if (!target) return false;
    const { w: W, h: H, dpr } = s;
    const centerT = target.x + target.w / 2;
    if (!pos.current) {
      pos.current = new DampedFollower(centerT, 13.5, 14, 0.003);
      width.current = new DampedFollower(target.w, 16, 14, 0);
    }
    // 磁吸：指针在控件内时，镜片向指针偏移（最多 18%）
    const pt = pointer.current;
    pt.blend = lerp(pt.blend, pt.x != null ? 1 : 0, dampFactor(6.5, dt));
    const magnet = pt.x != null ? clamp(pt.x - centerT, -target.w, target.w) * 0.18 * pt.blend : 0;
    const cx = pos.current.step(centerT + magnet, dt);
    const segW = width.current!.step(target.w, dt);
    const vel = pos.current.vel;

    // ① 背景：轨道 + 标签（Canvas 2D）
    const { canvas: bg, ctx: b } = scratch(W, H);
    drawRoundedRect(b, 0, 0, W, H, H / 2);
    b.fillStyle = colors.current.track;
    b.fill();
    const fs = (size === "sm" ? 12 : 13) * dpr;
    b.textAlign = "center";
    b.textBaseline = "middle";
    rects.forEach((r, i) => {
      const lcx = (r.x + r.w / 2) * dpr;
      const near = clamp(1 - Math.abs(lcx - cx * dpr) / (r.w * dpr * 0.75), 0, 1);
      b.font = `${i === activeIndex ? 600 : 500} ${fs}px ${SANS_FONT}`;
      b.fillStyle = near > 0.5 || i === activeIndex ? colors.current.text1 : colors.current.text2;
      b.fillText(labels[i] ?? "", lcx, H / 2 + 0.5 * dpr);
    });

    // ② 镜片（WebGL2 共享渲染器）
    const absV = clamp(Math.abs(vel), 0, 1);
    const inset = 2 * dpr;
    const halfH = (height / 2) * dpr - inset;
    const halfW = (segW / 2) * dpr - inset;
    const renderer = getGlassRenderer();
    const ok = renderer?.renderLens(
      bg,
      {
        width: W,
        height: H,
        cx: cx * dpr,
        cy: H / 2,
        halfW: halfW * (1 + 0.22 * absV),
        halfH: halfH * (1 - 0.07 * absV),
        vel,
        scale: halfH / 45.6,
        coreMag: 0.075,
        rim: 26,
        bezel: 0.78,
        aura: 0.9,
        dark,
      },
      ctx,
    );
    if (!ok) {
      ctx.clearRect(0, 0, W, H);
      ctx.drawImage(bg, 0, 0);
    }
    const settled = pos.current.settled(centerT + magnet, 0.05) && Math.abs(segW - target.w) < 0.05;
    return !settled || (pt.x == null && pt.blend > 0.01);
  });

  useEffect(kick, [kick, rects, activeIndex, labels, dark]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const r = root.getBoundingClientRect();
      pointer.current.x = e.clientX - r.left;
      kick();
    };
    const leave = () => {
      pointer.current.x = null;
      kick();
    };
    root.addEventListener("pointermove", move);
    root.addEventListener("pointerleave", leave);
    return () => {
      root.removeEventListener("pointermove", move);
      root.removeEventListener("pointerleave", leave);
    };
  }, [kick, rootRef]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className="pointer-events-none absolute inset-0 h-full w-full"
      style={{ borderRadius: 999, overflow: "visible" }}
    />
  );
}

export default GlassSegmentedControl;
