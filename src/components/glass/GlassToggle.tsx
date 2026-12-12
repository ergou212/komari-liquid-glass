import { useEffect, useRef } from "react";
import { useGlassMode } from "./engine/capability";
import { getGlassRenderer } from "./engine/renderer";
import { DampedFollower, clamp, drawRoundedRect, lerp } from "./engine/physics";
import { useGlassCanvas, useIsDark, useScratchCanvas } from "./engine/useGlassCanvas";
import { cn } from "@/lib/utils";

/**
 * Liquid Glass Fluid Toggle（Dinggao 09 移植）
 * - 位置阻尼 12.5 / 速度平滑 13（原作参数）
 * - 移动中：滑块横向拉伸 +24%、纵向 -4%、阴影抬升；白色实体滑块淡出露出玻璃透镜（iOS 液态玻璃开关的行为）
 * - 轨道内部细刻度线 + 开启时的填充（绿色：系统开关；blue：强调色）
 * - role="switch" + aria-checked；空格 / 回车可切换
 */

type Props = {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  size?: "sm" | "md";
  tone?: "green" | "blue";
  "aria-label"?: string;
  className?: string;
  id?: string;
};

const SIZES = { sm: { w: 40, h: 24 }, md: { w: 52, h: 30 } } as const;
const TONES = {
  green: { light: "#30d158", dark: "#30d158" },
  blue: { light: "#007aff", dark: "#0a84ff" },
} as const;

export function GlassToggle({
  checked,
  onCheckedChange,
  disabled,
  size = "md",
  tone = "green",
  className,
  id,
  ...rest
}: Props) {
  const mode = useGlassMode();
  const dark = useIsDark();
  const { w, h } = SIZES[size];
  const color = TONES[tone][dark ? "dark" : "light"];

  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={rest["aria-label"]}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn("lg-toggle relative inline-block shrink-0 rounded-full outline-none", className)}
      data-state={checked ? "checked" : "unchecked"}
      data-mode={mode}
      style={{ width: w, height: h, ["--lg-toggle-on" as string]: color, opacity: disabled ? 0.45 : 1 }}
    >
      {mode === "webgl" ? (
        <ToggleCanvas checked={checked} w={w} h={h} color={color} dark={dark} />
      ) : (
        <>
          <span aria-hidden className="lg-toggle-track absolute inset-0 rounded-full" />
          <span
            aria-hidden
            className="lg-toggle-knob absolute rounded-full"
            style={{
              width: h - 4,
              height: h - 4,
              top: 2,
              left: 2,
              transform: `translateX(${checked ? w - h : 0}px)`,
            }}
          />
        </>
      )}
    </button>
  );
}

function ToggleCanvas({
  checked,
  w,
  h,
  color,
  dark,
}: {
  checked: boolean;
  w: number;
  h: number;
  color: string;
  dark: boolean;
}) {
  const scratch = useScratchCanvas();
  const follower = useRef<DampedFollower | null>(null);

  const { canvasRef, kick } = useGlassCanvas((ctx, s, dt) => {
    const target = checked ? 1 : 0;
    if (!follower.current) follower.current = new DampedFollower(target, 12.5, 13, 0.45);
    const val = follower.current.step(target, dt);
    const vel = follower.current.vel;
    const { w: W, h: H, dpr } = s;
    // 画布四周留出阴影/拉伸空间：轨道居中
    const padX = 6 * dpr;
    const padY = 6 * dpr;
    const trackW = W - padX * 2;
    const trackH = H - padY * 2;
    const trackR = trackH / 2;

    const { canvas: bg, ctx: b } = scratch(W, H);
    // 凹陷轨道
    drawRoundedRect(b, padX, padY, trackW, trackH, trackR);
    b.fillStyle = dark ? "rgba(120,120,128,0.32)" : "rgba(120,120,128,0.16)";
    b.fill();
    b.save();
    b.clip();
    // 开启填充：随进度从左侧扩展
    if (val > 0.005) {
      const fillW = lerp(trackH, trackW, val);
      drawRoundedRect(b, padX, padY, fillW, trackH, trackR);
      b.globalAlpha = clamp(val * 1.4, 0, 1);
      b.fillStyle = color;
      b.fill();
      b.globalAlpha = 1;
    }
    // 细刻度线（Dinggao 13 根，按尺寸缩减为 7 根）
    const ticks = 7;
    const t0 = padX + trackR * 0.9;
    const t1 = padX + trackW - trackR * 0.9;
    const fillEdge = padX + lerp(trackH * 0.5, trackW - 4 * dpr, val);
    b.lineCap = "round";
    for (let i = 0; i < ticks; i++) {
      const x = lerp(t0, t1, i / (ticks - 1));
      const major = i % 3 === 0;
      const th = (major ? 0.42 : 0.28) * trackH;
      b.beginPath();
      b.moveTo(x, padY + trackH / 2 - th / 2);
      b.lineTo(x, padY + trackH / 2 + th / 2);
      b.lineWidth = (major ? 1.1 : 0.8) * dpr;
      b.strokeStyle =
        val > 0.04 && x <= fillEdge ? "rgba(255,255,255,0.5)" : dark ? "rgba(255,255,255,0.14)" : "rgba(15,23,42,0.14)";
      b.stroke();
    }
    b.restore();

    const margin = 2 * dpr;
    const knobR = trackR - margin;
    const minX = padX + margin + knobR;
    const maxX = padX + trackW - margin - knobR;
    const knobX = lerp(minX, maxX, val);
    const absV = clamp(Math.abs(vel), 0, 1);
    const halfW = knobR * (1 + 0.24 * absV);
    const halfH = knobR * (1 - 0.04 * absV);

    const renderer = getGlassRenderer();
    const ok = renderer?.renderLens(
      bg,
      {
        width: W,
        height: H,
        cx: knobX,
        cy: H / 2,
        halfW,
        halfH,
        vel: absV,
        scale: knobR / 31,
        coreMag: 0.155,
        rim: 26,
        bezel: 0.78,
        aura: 0.6,
        dark,
      },
      ctx,
    );
    if (!ok) {
      ctx.clearRect(0, 0, W, H);
      ctx.drawImage(bg, 0, 0);
    }
    // 静止时：白色实体滑块；运动时淡出为透明玻璃
    const solid = clamp(1 - absV * 4, 0, 1);
    if (solid > 0.01) {
      ctx.save();
      ctx.globalAlpha = solid;
      ctx.shadowColor = "rgba(0,0,0,0.18)";
      ctx.shadowBlur = 4 * dpr;
      ctx.shadowOffsetY = 1.5 * dpr;
      drawRoundedRect(ctx, knobX - halfW, H / 2 - halfH, halfW * 2, halfH * 2, halfH);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.restore();
    }
    return !follower.current.settled(target, 0.0008);
  });

  useEffect(kick, [kick, checked, dark, color]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className="pointer-events-none absolute"
      style={{ left: -6, top: -6, width: w + 12, height: h + 12 }}
    />
  );
}

export default GlassToggle;
