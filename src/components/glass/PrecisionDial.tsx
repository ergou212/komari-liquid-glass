import { useEffect, useRef } from "react";
import { DampedFollower, clamp, lerp, MONO_FONT, SANS_FONT } from "./engine/physics";
import { useGlassCanvas, useIsDark } from "./engine/useGlassCanvas";
import { useReducedMotion } from "./engine/capability";
import { cn } from "@/lib/utils";

/**
 * Precision Damped Dial（Dinggao 04 移植，Canvas 2D）
 * 270° 仪表 + 60 根放射刻度（每 5 根一根主刻度），指针阻尼 11.5（原作参数）。
 * - 只读模式：显示真实监控数值（CPU / 内存 / 磁盘），数值变化时指针阻尼滑动，不跳变
 * - 可调模式（onChange）：拖拽旋转调节数值，键盘 ←/→ 微调
 * - 颜色随阈值：正常 Apple 蓝 / ≥ warn 橙 / ≥ danger 红
 * - 深浅两套表面：深色为原作黑曜石表盘，浅色为陶瓷白表盘
 */

type Props = {
  /** 0..1；null 表示暂无数据（显示「—」） */
  value: number | null;
  label: string;
  /** 中心下方的辅助文字，例如「4 核」「3.2 / 8 GB」 */
  caption?: string;
  size?: number;
  warn?: number;
  danger?: number;
  onChange?: (v: number) => void;
  step?: number;
  formatValue?: (v: number) => string;
  className?: string;
};

const START = (135 * Math.PI) / 180;
const SWEEP = (270 * Math.PI) / 180;

function toneColor(v: number, warn: number, danger: number) {
  if (v >= danger) return { solid: "#ff453a", glow: "255,69,58", hot: "255,160,150" };
  if (v >= warn) return { solid: "#ff9f0a", glow: "255,159,10", hot: "255,214,150" };
  return { solid: "#0a84ff", glow: "56,189,248", hot: "186,230,253" };
}

export function PrecisionDial({
  value,
  label,
  caption,
  size = 132,
  warn = 0.8,
  danger = 0.92,
  onChange,
  step = 0.01,
  formatValue = (v) => `${Math.round(v * 100)}%`,
  className,
}: Props) {
  const dark = useIsDark();
  const reduced = useReducedMotion();
  const hostRef = useRef<HTMLDivElement>(null);
  const follower = useRef<DampedFollower | null>(null);
  const target = value == null ? 0 : clamp(value, 0, 1);

  const { canvasRef, kick } = useGlassCanvas((ctx, s, dt) => {
    if (!follower.current) follower.current = new DampedFollower(reduced ? target : 0, 11.5, 12, 0);
    const val = reduced ? (follower.current.snap(target), target) : follower.current.step(target, dt);
    const { w: W, h: Hh, dpr } = s;
    const sc = Math.min(W, Hh) / 280; // 原作表盘直径约 280px 参考
    const cx = W / 2;
    const cy = Hh / 2;
    const tone = toneColor(val, warn, danger);
    ctx.clearRect(0, 0, W, Hh);

    // 环境光
    const amb = ctx.createRadialGradient(cx, cy, 20 * sc, cx, cy, 140 * sc);
    amb.addColorStop(0, `rgba(${tone.glow},${(dark ? 0.09 : 0.05) + val * 0.06})`);
    amb.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = amb;
    ctx.beginPath();
    ctx.arc(cx, cy, 140 * sc, 0, Math.PI * 2);
    ctx.fill();

    // 60 刻度
    const n = 60;
    const rIn = 108 * sc;
    const rOut = 122 * sc;
    const rMaj = 130 * sc;
    ctx.lineCap = "round";
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1);
      const a = START + f * SWEEP;
      const major = i % 5 === 0;
      const ro = major ? rMaj : rOut;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      ctx.beginPath();
      ctx.moveTo(cx + ca * rIn, cy + sa * rIn);
      ctx.lineTo(cx + ca * ro, cy + sa * ro);
      const lit = value == null ? 0 : clamp((val - f) * 28 + 1, 0, 1);
      if (lit > 0.02) {
        const hot = clamp(1 - Math.abs(f - val) * 7, 0, 1);
        const alpha = lerp(0.14, 0.55 + 0.45 * f + hot * 0.25, lit);
        ctx.lineWidth = (major ? 2.4 : 1.6) * sc;
        ctx.strokeStyle = hot > 0.25 ? `rgba(${tone.hot},${Math.min(1, alpha)})` : `rgba(${tone.glow},${Math.min(1, alpha)})`;
        if (hot > 0.25 && dark) {
          ctx.save();
          ctx.shadowColor = `rgba(${tone.glow},0.75)`;
          ctx.shadowBlur = 9 * sc * hot;
          ctx.stroke();
          ctx.restore();
        } else ctx.stroke();
      } else {
        ctx.lineWidth = (major ? 2 : 1.4) * sc;
        ctx.strokeStyle = dark
          ? major
            ? "rgba(255,255,255,0.22)"
            : "rgba(255,255,255,0.12)"
          : major
            ? "rgba(0,0,0,0.2)"
            : "rgba(0,0,0,0.1)";
        ctx.stroke();
      }
    }

    // 表盘本体
    const dialR = 92 * sc;
    ctx.save();
    ctx.shadowColor = dark ? "rgba(0,0,0,0.85)" : "rgba(15,23,42,0.16)";
    ctx.shadowBlur = 24 * sc;
    ctx.shadowOffsetY = 10 * sc;
    const body = ctx.createRadialGradient(cx - dialR * 0.25, cy - dialR * 0.35, dialR * 0.06, cx, cy, dialR);
    if (dark) {
      body.addColorStop(0, "#1a1e27");
      body.addColorStop(0.62, "#0f1218");
      body.addColorStop(1, "#08090d");
    } else {
      body.addColorStop(0, "#ffffff");
      body.addColorStop(0.7, "#f7f7f9");
      body.addColorStop(1, "#ececf0");
    }
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(cx, cy, dialR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // 内斜面高光
    const bevel = ctx.createLinearGradient(cx - dialR, cy - dialR, cx + dialR, cy + dialR);
    bevel.addColorStop(0, dark ? "rgba(255,255,255,0.18)" : "rgba(255,255,255,1)");
    bevel.addColorStop(0.5, dark ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.04)");
    bevel.addColorStop(1, `rgba(${tone.glow},0.14)`);
    ctx.strokeStyle = bevel;
    ctx.lineWidth = 1.4 * sc;
    ctx.beginPath();
    ctx.arc(cx, cy, dialR - 0.8 * sc, 0, Math.PI * 2);
    ctx.stroke();

    // 进度弧
    const arcR = dialR + 5 * sc;
    ctx.beginPath();
    ctx.arc(cx, cy, arcR, START, START + SWEEP);
    ctx.strokeStyle = dark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)";
    ctx.lineWidth = 3 * sc;
    ctx.stroke();
    if (value != null && val > 0.004) {
      ctx.save();
      if (dark) {
        ctx.shadowColor = `rgba(${tone.glow},0.6)`;
        ctx.shadowBlur = 12 * sc;
      }
      ctx.beginPath();
      ctx.arc(cx, cy, arcR, START, START + SWEEP * val);
      ctx.strokeStyle = tone.solid;
      ctx.lineWidth = 3.4 * sc;
      ctx.lineCap = "round";
      ctx.stroke();
      ctx.restore();

      // 内圈指示点
      const a = START + SWEEP * val;
      const dr = dialR - 13 * sc;
      const dx = cx + Math.cos(a) * dr;
      const dy = cy + Math.sin(a) * dr;
      const g = ctx.createRadialGradient(dx, dy, 0, dx, dy, 16 * sc);
      g.addColorStop(0, `rgba(${tone.hot},0.95)`);
      g.addColorStop(0.32, `rgba(${tone.glow},0.5)`);
      g.addColorStop(1, `rgba(${tone.glow},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(dx, dy, 16 * sc, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = dark ? "#e0f2fe" : tone.solid;
      ctx.beginPath();
      ctx.arc(dx, dy, 4.4 * sc, 0, Math.PI * 2);
      ctx.fill();
    }

    // 读数（等宽数字）
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `600 ${Math.round(40 * sc)}px ${MONO_FONT}`;
    ctx.fillStyle = dark ? "#f5f5f7" : "#1d1d1f";
    ctx.fillText(value == null ? "—" : formatValue(val), cx, cy - 4 * sc);
    ctx.font = `600 ${Math.round(17 * sc)}px ${SANS_FONT}`;
    ctx.fillStyle = dark ? "#98989d" : "#86868b";
    ctx.fillText(label, cx, cy + 34 * sc);
    void dpr;
    return !follower.current.settled(target, 0.0005);
  });

  useEffect(kick, [kick, target, dark, label, value]);

  // 可调模式：拖拽角度 → 数值
  useEffect(() => {
    const host = hostRef.current;
    if (!host || !onChange) return;
    let dragging = false;
    const fromEvent = (e: PointerEvent) => {
      const r = host.getBoundingClientRect();
      const ang = Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2));
      let rel = ang - START;
      while (rel < 0) rel += Math.PI * 2;
      if (rel > SWEEP) rel = rel - SWEEP > (Math.PI * 2 - SWEEP) / 2 ? 0 : SWEEP;
      onChange(Math.round(rel / SWEEP / step) * step);
    };
    const down = (e: PointerEvent) => {
      dragging = true;
      host.setPointerCapture(e.pointerId);
      fromEvent(e);
    };
    const move = (e: PointerEvent) => dragging && fromEvent(e);
    const up = () => (dragging = false);
    host.addEventListener("pointerdown", down);
    host.addEventListener("pointermove", move);
    host.addEventListener("pointerup", up);
    host.addEventListener("pointercancel", up);
    return () => {
      host.removeEventListener("pointerdown", down);
      host.removeEventListener("pointermove", move);
      host.removeEventListener("pointerup", up);
      host.removeEventListener("pointercancel", up);
    };
  }, [onChange, step]);

  return (
    <div
      ref={hostRef}
      className={cn("lg-dial relative shrink-0", onChange && "cursor-grab touch-none", className)}
      style={{ width: size, height: size }}
      role={onChange ? "slider" : "meter"}
      aria-label={caption ? `${label} ${caption}` : label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value == null ? undefined : Math.round(target * 100)}
      aria-valuetext={value == null ? "—" : formatValue(target)}
      tabIndex={onChange ? 0 : undefined}
      onKeyDown={(e) => {
        if (!onChange) return;
        if (e.key === "ArrowRight" || e.key === "ArrowUp") onChange(clamp(target + step, 0, 1));
        if (e.key === "ArrowLeft" || e.key === "ArrowDown") onChange(clamp(target - step, 0, 1));
      }}
    >
      <canvas ref={canvasRef} aria-hidden className="absolute inset-0 h-full w-full" />
      {caption && (
        <span className="lg-caption lg-num absolute inset-x-0 text-center" style={{ bottom: -2 }}>
          {caption}
        </span>
      )}
    </div>
  );
}

export default PrecisionDial;
