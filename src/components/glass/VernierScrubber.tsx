import { useEffect, useRef } from "react";
import { DampedFollower, clamp, lerp } from "./engine/physics";
import { useGlassCanvas, useIsDark } from "./engine/useGlassCanvas";
import { cn } from "@/lib/utils";

/**
 * Magnetic Vernier Scrubber（Dinggao 08 移植，Canvas 2D）
 * 刻度尺在固定的中心指针下滑动；高斯邻近放大（σ = 46）、中心附近的磁性排斥、边缘淡出。
 * 松手后以阻尼 14 吸附到最近的档位（磁吸）。用于历史记录的时间窗选择。
 * - 拖拽 / 滚轮 / ←→ 键
 */

type Props<T> = {
  stops: T[];
  value: T;
  onChange: (v: T) => void;
  format: (v: T) => string;
  /** 每个档位之间的小刻度数 */
  minorPerStop?: number;
  className?: string;
  "aria-label"?: string;
};

export function VernierScrubber<T>({
  stops,
  value,
  onChange,
  format,
  minorPerStop = 4,
  className,
  ...rest
}: Props<T>) {
  const dark = useIsDark();
  const hostRef = useRef<HTMLDivElement>(null);
  const activeIndex = Math.max(0, stops.indexOf(value));
  const follower = useRef<DampedFollower | null>(null);
  const drag = useRef<{ active: boolean; startX: number; startIdx: number; idx: number }>({
    active: false,
    startX: 0,
    startIdx: 0,
    idx: activeIndex,
  });
  const SPACING = 13; // CSS px per minor tick
  const ticksPerStop = minorPerStop + 1;

  const { canvasRef, kick } = useGlassCanvas((ctx, s, dt) => {
    const d = drag.current;
    const targetIdx = d.active ? d.idx : activeIndex;
    if (!follower.current) follower.current = new DampedFollower(targetIdx, 14, 14, 0);
    const val = follower.current.step(targetIdx, dt);
    const { w: W, h: H, dpr } = s;
    ctx.clearRect(0, 0, W, H);
    const cx = W / 2;
    const rulerY = H * 0.58;
    const spacing = SPACING * dpr;
    const sigma = 46 * dpr * 0.6;
    const total = (stops.length - 1) * ticksPerStop;
    const centerTick = val * ticksPerStop;

    const glow = ctx.createRadialGradient(cx, rulerY, 0, cx, rulerY, 80 * dpr);
    glow.addColorStop(0, dark ? "rgba(56,189,248,0.2)" : "rgba(0,122,255,0.1)");
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(cx - 80 * dpr, 0, 160 * dpr, H);

    ctx.lineCap = "round";
    for (let i = 0; i <= total; i++) {
      const rawDx = (i - centerTick) * spacing;
      if (Math.abs(rawDx) > W * 0.5) continue;
      const g = Math.exp(-(rawDx * rawDx) / (2 * sigma * sigma));
      const repel = Math.sign(rawDx) * g * (1 - g) * 7.5 * dpr * 0.6;
      const x = cx + rawDx + repel;
      const major = i % ticksPerStop === 0;
      const baseH = (major ? 16 : 8) * dpr;
      const hgt = baseH + g * (major ? 12 : 8) * dpr;
      const edge = clamp(1 - Math.abs(rawDx) / (W * 0.48), 0, 1);
      ctx.beginPath();
      ctx.moveTo(x, rulerY - hgt / 2);
      ctx.lineTo(x, rulerY + hgt / 2);
      ctx.lineWidth = ((major ? 1.6 : 1.0) + g * 0.6) * dpr;
      if (g > 0.35) {
        const t = clamp((g - 0.35) / 0.65, 0, 1);
        ctx.strokeStyle = dark
          ? `rgba(${Math.round(lerp(226, 56, t * 0.65))},${Math.round(lerp(232, 189, t * 0.65))},${Math.round(lerp(240, 248, t * 0.65))},${(0.35 + 0.65 * g) * edge})`
          : `rgba(${Math.round(lerp(60, 0, t))},${Math.round(lerp(60, 122, t))},${Math.round(lerp(67, 255, t))},${(0.35 + 0.65 * g) * edge})`;
      } else {
        const a = (major ? 0.34 : 0.18) * edge;
        ctx.strokeStyle = dark ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
      }
      ctx.stroke();
      if (major && edge > 0.15) {
        const idx = i / ticksPerStop;
        ctx.font = `${g > 0.5 ? 600 : 500} ${11 * dpr}px 'SF Mono', ui-monospace, Menlo, monospace`;
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillStyle = dark ? `rgba(245,245,247,${0.3 + 0.6 * g * edge})` : `rgba(29,29,31,${0.3 + 0.6 * g * edge})`;
        ctx.fillText(format(stops[idx]), x, rulerY + hgt / 2 + 5 * dpr);
      }
    }
    // 固定中心指针
    const nh = 34 * dpr;
    ctx.beginPath();
    ctx.moveTo(cx, rulerY - nh * 0.52);
    ctx.lineTo(cx, rulerY + nh * 0.3);
    ctx.strokeStyle = dark ? "#38bdf8" : "#007aff";
    ctx.lineWidth = 2.2 * dpr;
    ctx.stroke();
    ctx.fillStyle = dark ? "#e0f2fe" : "#007aff";
    ctx.beginPath();
    ctx.arc(cx, rulerY - nh * 0.52 - 4 * dpr, 2.6 * dpr, 0, Math.PI * 2);
    ctx.fill();
    return d.active || !follower.current.settled(targetIdx, 0.001);
  });

  useEffect(kick, [kick, activeIndex, dark]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const commit = (idx: number) => {
      const i = clamp(Math.round(idx), 0, stops.length - 1);
      if (stops[i] !== value) onChange(stops[i]);
    };
    const down = (e: PointerEvent) => {
      host.setPointerCapture(e.pointerId);
      drag.current = { active: true, startX: e.clientX, startIdx: activeIndex, idx: activeIndex };
      kick();
    };
    const move = (e: PointerEvent) => {
      const d = drag.current;
      if (!d.active) return;
      d.idx = clamp(d.startIdx - (e.clientX - d.startX) / (SPACING * ticksPerStop), 0, stops.length - 1);
      kick();
    };
    const up = () => {
      const d = drag.current;
      if (!d.active) return;
      d.active = false;
      commit(d.idx);
      kick();
    };
    let wheelAcc = 0;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      wheelAcc += e.deltaY + e.deltaX;
      if (Math.abs(wheelAcc) > 40) {
        commit(activeIndex + Math.sign(wheelAcc));
        wheelAcc = 0;
      }
    };
    host.addEventListener("pointerdown", down);
    host.addEventListener("pointermove", move);
    host.addEventListener("pointerup", up);
    host.addEventListener("pointercancel", up);
    host.addEventListener("wheel", wheel, { passive: false });
    return () => {
      host.removeEventListener("pointerdown", down);
      host.removeEventListener("pointermove", move);
      host.removeEventListener("pointerup", up);
      host.removeEventListener("pointercancel", up);
      host.removeEventListener("wheel", wheel);
    };
  }, [activeIndex, kick, onChange, stops, ticksPerStop, value]);

  return (
    <div
      ref={hostRef}
      role="slider"
      tabIndex={0}
      aria-label={rest["aria-label"]}
      aria-valuemin={0}
      aria-valuemax={stops.length - 1}
      aria-valuenow={activeIndex}
      aria-valuetext={format(value)}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") onChange(stops[Math.min(stops.length - 1, activeIndex + 1)]);
        if (e.key === "ArrowLeft") onChange(stops[Math.max(0, activeIndex - 1)]);
      }}
      className={cn("lg-vernier relative cursor-ew-resize touch-none select-none outline-none", className)}
      style={{ height: 64 }}
    >
      <canvas ref={canvasRef} aria-hidden className="absolute inset-0 h-full w-full" />
    </div>
  );
}

export default VernierScrubber;
