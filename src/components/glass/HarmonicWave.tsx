import { useEffect, useRef, useState } from "react";
import { clamp, dampFactor, lerp } from "./engine/physics";
import { useGlassCanvas, useIsDark } from "./engine/useGlassCanvas";
import { useReducedMotion } from "./engine/capability";
import { cn } from "@/lib/utils";

/**
 * 3D Harmonic Micro-Dot Wave Field（Dinggao 12 移植，Canvas 2D 透视投影）
 * 22 × 18 点阵、同心谐波 + 次谐波，由后向前绘制，按深度雾化。
 * 在 Komari 中作为「网络活动」展示：振幅与波速由**真实总吞吐量**驱动（intensity 0..1），
 * 吞吐为 0 时波面静止并停帧；不在视口内 / 减少动态效果时不播放。
 */

const COLS = 22;
const ROWS = 18;
const TOTAL = COLS * ROWS;
const baseX = new Float32Array(TOTAL);
const baseZ = new Float32Array(TOTAL);
const baseDist = new Float32Array(TOTAL);
for (let r = 0; r < ROWS; r++) {
  const nz = (r / (ROWS - 1)) * 2 - 1;
  for (let c = 0; c < COLS; c++) {
    const nx = (c / (COLS - 1)) * 2 - 1;
    const i = r * COLS + c;
    baseX[i] = nx * 285;
    baseZ[i] = nz * 230;
    baseDist[i] = Math.hypot(nx * 1.15, nz * 1.05);
  }
}

type Props = { intensity: number; className?: string };

export function HarmonicWave({ intensity, className }: Props) {
  const dark = useIsDark();
  const reduced = useReducedMotion();
  const [visible, setVisible] = useState(true);
  const st = useRef({ phase: 0, amp: 0, hover: 0, px: 0, pz: 0, tx: 0, tz: 0, on: false });
  const hostRef = useRef<HTMLDivElement>(null);
  const target = clamp(intensity, 0, 1);

  const { canvasRef, kick } = useGlassCanvas((ctx, s, dt) => {
    const v = st.current;
    v.amp = lerp(v.amp, target, dampFactor(3, dt));
    v.hover = lerp(v.hover, v.on ? 1 : 0, dampFactor(7, dt));
    v.px = lerp(v.px, v.tx, dampFactor(10, dt));
    v.pz = lerp(v.pz, v.tz, dampFactor(10, dt));
    const running = !reduced && visible;
    if (running) v.phase = (v.phase + (dt * (0.35 + v.amp * 0.9)) / 5) % 1;
    const { w: W, h: H } = s;
    ctx.clearRect(0, 0, W, H);
    const sc = Math.min(W / 640, H / 360);
    const cx = W * 0.5;
    const cy = H * 0.57;
    const fov = 470 * sc;
    const camDist = 370 * sc;
    const pitch = 0.64 + v.hover * v.pz * 0.08;
    const yaw = v.hover * v.px * 0.14;
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const a = v.phase * Math.PI * 2;
    const amp = 0.15 + v.amp * 0.85;
    const wellX = v.px * 260;
    const wellZ = v.pz * 200;
    for (let i = 0; i < TOTAL; i++) {
      const x0 = baseX[i];
      const z0 = baseZ[i];
      const w1 = Math.sin(baseDist[i] * 4.4 - a * 2.0);
      const w2 = 0.32 * Math.cos(x0 * 0.011 + z0 * 0.009 + a);
      let y0 = -(w1 * 34 + w2 * 18) * amp;
      let well = 0;
      if (v.hover > 0.01) {
        const md = Math.hypot(x0 - wellX, z0 - wellZ) / 115;
        well = Math.exp(-md * md * 1.5) * v.hover;
        y0 -= well * 36;
      }
      const rx = x0 * cosY + z0 * sinY;
      const rz1 = -x0 * sinY + z0 * cosY;
      const ry = y0 * cosP - rz1 * sinP;
      const rz = y0 * sinP + rz1 * cosP;
      const zd = rz * sc + camDist;
      if (zd < 40 * sc) continue;
      const persp = fov / zd;
      const sx = cx + rx * sc * persp;
      const sy = cy + ry * sc * persp;
      const fog = Math.pow(clamp(1 - (zd - 140 * sc) / (460 * sc), 0.05, 1), 1.45);
      const crest = clamp((-y0 + 36) / 80 + well * 0.45, 0, 1);
      const dotR = (1.15 + crest * 2.15) * persp * sc;
      const alpha = clamp((0.2 + crest * 0.8) * fog, 0.04, 1);
      if (dark) {
        ctx.fillStyle = `rgba(${Math.round(lerp(56, 224, Math.pow(crest, 2.2)))},${Math.round(lerp(130, 242, Math.pow(crest, 1.3)))},${Math.round(lerp(195, 254, crest))},${alpha.toFixed(3)})`;
      } else {
        ctx.fillStyle = `rgba(${Math.round(lerp(120, 0, crest))},${Math.round(lerp(150, 122, crest))},${Math.round(lerp(190, 255, crest))},${(alpha * 0.85).toFixed(3)})`;
      }
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(0.6, dotR), 0, Math.PI * 2);
      ctx.fill();
    }
    return running && (v.amp > 0.002 || v.hover > 0.01 || Math.abs(v.amp - target) > 0.001);
  }, 1.5);

  useEffect(kick, [kick, target, dark, visible, reduced]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting));
    io.observe(host);
    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const r = host.getBoundingClientRect();
      st.current.tx = ((e.clientX - r.left) / r.width) * 2 - 1;
      st.current.tz = ((e.clientY - r.top) / r.height) * 2 - 1;
      st.current.on = true;
      kick();
    };
    const leave = () => {
      st.current.on = false;
      kick();
    };
    host.addEventListener("pointermove", move);
    host.addEventListener("pointerleave", leave);
    return () => {
      io.disconnect();
      host.removeEventListener("pointermove", move);
      host.removeEventListener("pointerleave", leave);
    };
  }, [kick]);

  return (
    <div ref={hostRef} className={cn("relative", className)} aria-hidden>
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
    </div>
  );
}

export default HarmonicWave;
