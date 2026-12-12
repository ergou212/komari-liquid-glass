import { useEffect, useRef, type ReactNode } from "react";
import { useReducedMotion } from "./engine/capability";
import { clamp, dampFactor, lerp } from "./engine/physics";
import { useGlassCanvas, useIsDark } from "./engine/useGlassCanvas";
import { cn } from "@/lib/utils";

/**
 * Optical Specular-Beam（Dinggao 02 移植，Canvas 2D）
 * 一束镜面高光沿圆角矩形周长环绕（34 段拖尾、强度 (1-f)^1.85），指针悬停时光束头部被吸向指针方向
 * （interactBlend 8、指针阻尼 12）。用于命令搜索框等「全局焦点」控件。
 * - active=false：只画一圈静态发丝描边并停帧
 * - prefers-reduced-motion：光束静止在顶部
 */

type Props = {
  children: ReactNode;
  active: boolean;
  radius?: number;
  className?: string;
};

function perimeterPoint(x: number, y: number, w: number, h: number, r: number, u: number) {
  r = Math.max(0.001, Math.min(r, w / 2, h / 2));
  const sw = w - 2 * r;
  const sh = h - 2 * r;
  const arc = (Math.PI / 2) * r;
  const total = 2 * sw + 2 * sh + 4 * arc;
  let d = (((u % 1) + 1) % 1) * total;
  // 从顶边左端开始顺时针
  if (d < sw) return { x: x + r + d, y };
  d -= sw;
  if (d < arc) {
    const a = -Math.PI / 2 + d / r;
    return { x: x + w - r + Math.cos(a) * r, y: y + r + Math.sin(a) * r };
  }
  d -= arc;
  if (d < sh) return { x: x + w, y: y + r + d };
  d -= sh;
  if (d < arc) {
    const a = d / r;
    return { x: x + w - r + Math.cos(a) * r, y: y + h - r + Math.sin(a) * r };
  }
  d -= arc;
  if (d < sw) return { x: x + w - r - d, y: y + h };
  d -= sw;
  if (d < arc) {
    const a = Math.PI / 2 + d / r;
    return { x: x + r + Math.cos(a) * r, y: y + h - r + Math.sin(a) * r };
  }
  d -= arc;
  if (d < sh) return { x, y: y + h - r - d };
  d -= sh;
  const a = Math.PI + d / r;
  return { x: x + r + Math.cos(a) * r, y: y + r + Math.sin(a) * r };
}

export function SpecularFrame({ children, active, radius = 14, className }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const dark = useIsDark();
  const reduced = useReducedMotion();
  const st = useRef({ phase: 0, blend: 0, px: 0.5, py: 0.5, tx: 0.5, ty: 0.5, hover: false, energy: 0 });

  const { canvasRef, kick } = useGlassCanvas((ctx, s, dt) => {
    const { w: W, h: H, dpr } = s;
    const v = st.current;
    v.energy = lerp(v.energy, active ? 1 : 0, dampFactor(6, dt));
    v.blend = lerp(v.blend, v.hover ? 1 : 0, dampFactor(8, dt));
    v.px = lerp(v.px, v.tx, dampFactor(12, dt));
    v.py = lerp(v.py, v.ty, dampFactor(12, dt));
    if (!reduced) v.phase = (v.phase + dt / 5) % 1;
    ctx.clearRect(0, 0, W, H);
    const inset = 1 * dpr;
    const x = inset;
    const y = inset;
    const w = W - inset * 2;
    const h = H - inset * 2;
    const r = radius * dpr;
    // 首帧尺寸可能还没测出来（弹窗打开动画中），尺寸无效时跳过本帧
    if (!(w > 2 * r + 1 && h > 2 * r + 1) || !Number.isFinite(v.px) || !Number.isFinite(v.py)) return active;

    // 发丝描边
    ctx.beginPath();
    ctx.roundRect?.(x, y, w, h, r);
    ctx.strokeStyle = dark ? "rgba(255,255,255,0.09)" : "rgba(0,0,0,0.08)";
    ctx.lineWidth = 1 * dpr;
    ctx.stroke();

    if (v.energy < 0.01) return active;

    let beamU = reduced ? 0.12 : (v.phase * 2) % 1;
    if (v.blend > 0.01) {
      const ang = Math.atan2((v.py - 0.5) * h, (v.px - 0.5) * w);
      const targetU = (ang / (Math.PI * 2) + 1.25) % 1;
      let diff = targetU - beamU;
      if (diff > 0.5) diff -= 1;
      if (diff < -0.5) diff += 1;
      beamU = (beamU + diff * v.blend + 1) % 1;
    }
    const head = perimeterPoint(x, y, w, h, r, beamU);
    // 光束后方的冷蓝辉光
    const bloomR = 60 * dpr;
    const bloom = ctx.createRadialGradient(head.x, head.y, 0, head.x, head.y, bloomR);
    bloom.addColorStop(0, `rgba(56,189,248,${(0.22 * v.energy).toFixed(3)})`);
    bloom.addColorStop(0.45, `rgba(0,122,255,${(0.08 * v.energy).toFixed(3)})`);
    bloom.addColorStop(1, "rgba(0,0,0,0)");
    ctx.save();
    ctx.beginPath();
    ctx.roundRect?.(x, y, w, h, r);
    ctx.clip();
    ctx.fillStyle = bloom;
    ctx.fillRect(head.x - bloomR, head.y - bloomR, bloomR * 2, bloomR * 2);
    ctx.restore();

    // 34 段拖尾
    const steps = 34;
    const trail = 0.24;
    ctx.lineCap = "round";
    const hi = dark ? [255, 255, 255] : [0, 122, 255];
    const lo = [56, 189, 248];
    for (let i = 0; i < steps; i++) {
      const f0 = i / steps;
      const f1 = (i + 1) / steps;
      const p0 = perimeterPoint(x, y, w, h, r, beamU - f0 * trail);
      const p1 = perimeterPoint(x, y, w, h, r, beamU - f1 * trail);
      const k = Math.pow(1 - f0, 1.85);
      const k2 = k * k;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.lineWidth = (1.0 + 1.3 * k) * dpr;
      const c = lo.map((l, j) => Math.round(lerp(l, hi[j], k2)));
      ctx.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},${clamp(k * 0.96 * v.energy, 0, 1).toFixed(3)})`;
      ctx.stroke();
    }
    return active || v.energy > 0.01;
  });

  useEffect(kick, [kick, active, dark]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const move = (e: PointerEvent) => {
      const rc = host.getBoundingClientRect();
      st.current.tx = (e.clientX - rc.left) / Math.max(rc.width, 1);
      st.current.ty = (e.clientY - rc.top) / Math.max(rc.height, 1);
      st.current.hover = true;
      kick();
    };
    const leave = () => {
      st.current.hover = false;
      kick();
    };
    host.addEventListener("pointermove", move);
    host.addEventListener("pointerleave", leave);
    return () => {
      host.removeEventListener("pointermove", move);
      host.removeEventListener("pointerleave", leave);
    };
  }, [kick]);

  return (
    <div ref={hostRef} className={cn("relative", className)} style={{ borderRadius: radius }}>
      {children}
      <canvas ref={canvasRef} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" />
    </div>
  );
}

export default SpecularFrame;
