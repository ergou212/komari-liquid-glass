import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";

/* ── 深色模式订阅（读取 <html class="dark">，与 main.tsx 的切换逻辑一致） ── */
const darkListeners = new Set<() => void>();
let darkObserver: MutationObserver | null = null;
function subscribeDark(cb: () => void) {
  if (!darkObserver && typeof MutationObserver !== "undefined") {
    darkObserver = new MutationObserver(() => darkListeners.forEach((l) => l()));
    darkObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  }
  darkListeners.add(cb);
  return () => darkListeners.delete(cb);
}
const isDarkNow = () => document.documentElement.classList.contains("dark");
export function useIsDark() {
  return useSyncExternalStore(subscribeDark, isDarkNow, () => false);
}

export type CanvasSize = { w: number; h: number; dpr: number; cssW: number; cssH: number };

/**
 * 画布 + 按需 RAF 循环：
 * - ResizeObserver 跟随 CSS 尺寸，按 devicePixelRatio（上限 2）设置像素尺寸
 * - draw 返回 true 表示「还在动」，循环继续；返回 false 则停帧（静止零开销）
 * - kick() 在目标值变化 / 指针交互时重新启动循环
 * - 页面隐藏时暂停
 */
export function useGlassCanvas(
  draw: (ctx: CanvasRenderingContext2D, size: CanvasSize, dt: number) => boolean,
  maxDpr = 2,
) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawRef = useRef(draw);
  drawRef.current = draw;
  const sizeRef = useRef<CanvasSize>({ w: 2, h: 2, dpr: 1, cssW: 1, cssH: 1 });
  const rafRef = useRef<number | null>(null);
  const lastRef = useRef(0);

  const loop = useCallback((now: number) => {
    rafRef.current = null;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - (lastRef.current || now - 16)) / 1000));
    lastRef.current = now;
    const keep = drawRef.current(ctx, sizeRef.current, dt);
    if (keep && !document.hidden) {
      rafRef.current = requestAnimationFrame(loop);
    } else {
      lastRef.current = 0;
    }
  }, []);

  const kick = useCallback(() => {
    if (rafRef.current == null) {
      rafRef.current = requestAnimationFrame(loop);
    }
  }, [loop]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect) return;
      const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
      const w = Math.max(2, Math.round(rect.width * dpr));
      const h = Math.max(2, Math.round(rect.height * dpr));
      sizeRef.current = { w, h, dpr, cssW: rect.width, cssH: rect.height };
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      kick();
    });
    ro.observe(canvas);
    const onVis = () => {
      if (!document.hidden) kick();
    };
    document.addEventListener("visibilitychange", onVis);
    const unsubDark = subscribeDark(kick);
    return () => {
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      unsubDark();
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    };
  }, [kick, maxDpr]);

  return { canvasRef, kick, sizeRef };
}

/** 2D 背景画布（离屏，按尺寸复用） */
export function useScratchCanvas() {
  const ref = useRef<HTMLCanvasElement | null>(null);
  return useCallback((w: number, h: number) => {
    let c = ref.current;
    if (!c) {
      c = document.createElement("canvas");
      ref.current = c;
    }
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    const ctx = c.getContext("2d")!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { canvas: c, ctx };
  }, []);
}

/** 读取 CSS 变量（设计令牌）供 Canvas 绘制使用 */
export function cssVar(name: string, fallback: string) {
  if (typeof window === "undefined") return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}
