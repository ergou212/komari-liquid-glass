/**
 * 运动学工具 —— 原样移植自 Dinggao（components/<id>/index.html 的公共函数），
 * 保证弹簧、阻尼曲线与原作一致。
 */
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function smootherstep(t: number) {
  t = clamp(t, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/** Apple keynote 风格的五次弹簧缓动：smootherstep + 受控过冲 */
export function springQuint(t: number, overshoot = 0.065) {
  t = clamp(t, 0, 1);
  const s = smootherstep(t);
  const bump = Math.sin(t * Math.PI) * Math.sin(t * Math.PI * 2.0) * overshoot * (1 - t);
  return s + bump;
}

/** 帧率无关的指数阻尼系数：x = lerp(x, target, dampFactor(k, dt)) */
export function dampFactor(k: number, dt: number) {
  return 1 - Math.exp(-k * Math.min(dt, 0.05));
}

/**
 * Dinggao 同款「位置 + 速度」阻尼跟随器。
 * - posK：位置阻尼（Dock 16 / 分段 13.5 / 开关 12.5）
 * - velK：速度平滑（13~16）
 * vel 被归一化到 [-1, 1]，用于驱动速度拉伸、阴影抬升。
 */
export class DampedFollower {
  value: number;
  vel = 0;
  posK: number;
  velK: number;
  /** 速度归一化：把「单位/秒」换成 [-1,1]，与原作 0.45 系数一致 */
  velGain: number;
  constructor(initial: number, posK = 13.5, velK = 14, velGain = 0.45) {
    this.value = initial;
    this.posK = posK;
    this.velK = velK;
    this.velGain = velGain;
  }
  step(target: number, dt: number) {
    const prev = this.value;
    this.value = lerp(this.value, target, dampFactor(this.posK, dt));
    const inst = clamp(((this.value - prev) / Math.max(dt, 0.004)) * this.velGain, -1, 1);
    this.vel = lerp(this.vel, inst, dampFactor(this.velK, dt));
    return this.value;
  }
  snap(v: number) {
    this.value = v;
    this.vel = 0;
  }
  settled(target: number, eps = 0.0005) {
    return Math.abs(this.value - target) < eps && Math.abs(this.vel) < 0.002;
  }
}

export function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.max(0, Math.min(r, Math.abs(w) * 0.5, Math.abs(h) * 0.5));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export const SANS_FONT =
  "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Inter', 'PingFang SC', 'Microsoft YaHei', 'Segoe UI', sans-serif";
export const MONO_FONT =
  "'SF Mono', ui-monospace, SFMono-Regular, 'JetBrains Mono', Menlo, monospace";
