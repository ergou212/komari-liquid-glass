import { useSyncExternalStore } from "react";

/**
 * 液态玻璃能力检测：
 * - webgl2：浏览器是否能创建 WebGL2 上下文（检测一次并缓存；上下文丢失后置为不可用）
 * - reducedMotion：系统「减少动态效果」
 * - lowPower：粗指针 + 少核/低内存设备，降低材质开销
 * - 用户强制关闭：localStorage["lg-glass"] = "off"
 *
 * 任一条件不满足时组件使用 CSS 降级实现（相同几何与配色，无折射）。
 */

let webgl2Supported: boolean | null = null;
let contextLost = false;
const listeners = new Set<() => void>();

const notify = () => listeners.forEach((l) => l());

export function detectWebGL2(): boolean {
  if (webgl2Supported !== null) return webgl2Supported && !contextLost;
  if (typeof document === "undefined") return false;
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2");
    webgl2Supported = !!gl;
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    webgl2Supported = false;
  }
  return webgl2Supported && !contextLost;
}

export function markWebGLContextLost() {
  contextLost = true;
  notify();
}

function mq(query: string): MediaQueryList | null {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return null;
  return window.matchMedia(query);
}

const reducedMQ = mq("(prefers-reduced-motion: reduce)");
const coarseMQ = mq("(pointer: coarse)");
reducedMQ?.addEventListener?.("change", notify);

export function prefersReducedMotion() {
  return reducedMQ?.matches ?? false;
}

export function isLowPowerDevice() {
  if (typeof navigator === "undefined") return false;
  const nav = navigator as Navigator & { deviceMemory?: number };
  const coarse = coarseMQ?.matches ?? false;
  const cores = nav.hardwareConcurrency ?? 8;
  const mem = nav.deviceMemory ?? 8;
  return coarse && (cores <= 4 || mem <= 3);
}

export function userDisabledGlass() {
  try {
    return localStorage.getItem("lg-glass") === "off";
  } catch {
    return false;
  }
}

export type GlassMode = "webgl" | "css";

function computeMode(): GlassMode {
  if (userDisabledGlass()) return "css";
  if (prefersReducedMotion()) return "css";
  if (isLowPowerDevice()) return "css";
  return detectWebGL2() ? "webgl" : "css";
}

let cachedMode: GlassMode | null = null;
const getSnapshot = () => {
  const next = computeMode();
  if (next !== cachedMode) cachedMode = next;
  return cachedMode;
};

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** 组件用：返回当前应使用的实现（webgl / css），系统设置变化时自动刷新 */
export function useGlassMode(): GlassMode {
  return useSyncExternalStore(subscribe, getSnapshot, () => "css");
}

export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, prefersReducedMotion, () => false);
}

/** 设置页 / 调试：切换液态玻璃（写入 localStorage 并通知订阅者） */
export function setGlassEnabled(enabled: boolean) {
  try {
    if (enabled) localStorage.removeItem("lg-glass");
    else localStorage.setItem("lg-glass", "off");
  } catch {
    /* ignore */
  }
  notify();
}
