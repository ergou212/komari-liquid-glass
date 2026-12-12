import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useGlassMode } from "./engine/capability";
import { getGlassRenderer } from "./engine/renderer";
import { DampedFollower, clamp } from "./engine/physics";
import { useGlassCanvas } from "./engine/useGlassCanvas";
import { cn } from "@/lib/utils";

/**
 * Dynamic Island Liquid Morph（Dinggao 06 移植）
 * - 主岛：黑曜石胶囊，宽度随内容阻尼变化（k = 10，与原作 curSplit 阻尼一致）
 * - 卫星：右侧圆点，有计数（例如离线数量）时从主岛「拉出」，smooth-min 液桥 k = 18 + 20·sin(πs)
 * - 事件：上下线等实时事件到来时主岛展开显示文字，外缘光换成事件色，4 秒后收回
 */

export type IslandTone = "normal" | "success" | "warning" | "danger";
export type IslandEvent = { id: string | number; text: ReactNode; tone: IslandTone };

const TONE_RGB: Record<IslandTone, [number, number, number]> = {
  normal: [0.22, 0.741, 0.973],
  success: [0.188, 0.82, 0.345],
  warning: [1.0, 0.624, 0.039],
  danger: [1.0, 0.271, 0.227],
};
const TONE_CSS: Record<IslandTone, string> = {
  normal: "#38bdf8",
  success: "#30d158",
  warning: "#ff9f0a",
  danger: "#ff453a",
};

type Props = {
  /** 常驻内容（紧凑态） */
  children: ReactNode;
  /** 卫星计数（>0 时卫星分离显示） */
  badge?: number;
  badgeTone?: IslandTone;
  event?: IslandEvent | null;
  eventDurationMs?: number;
  onClick?: () => void;
  title?: string;
  className?: string;
};

const H = 30;
const PAD = 14;
const SAT_GAP = 30;

export function GlassIsland({
  children,
  badge = 0,
  badgeTone = "danger",
  event,
  eventDurationMs = 4000,
  onClick,
  title,
  className,
}: Props) {
  const mode = useGlassMode();
  const [shownEvent, setShownEvent] = useState<IslandEvent | null>(null);
  const contentRef = useRef<HTMLSpanElement>(null);
  const [contentW, setContentW] = useState(80);

  useEffect(() => {
    if (!event) return;
    setShownEvent(event);
    const id = window.setTimeout(() => setShownEvent(null), eventDurationMs);
    return () => window.clearTimeout(id);
  }, [event, eventDurationMs]);

  useLayoutEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const update = () => setContentW(Math.ceil(el.scrollWidth));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const mainW = Math.max(64, contentW + 24);
  const hasSat = badge > 0;
  const tone: IslandTone = shownEvent?.tone ?? (hasSat ? badgeTone : "normal");
  const totalW = mainW + (hasSat ? SAT_GAP : 0);

  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={cn("lg-island relative inline-flex shrink-0 items-center outline-none", className)}
      style={{ height: H, width: totalW, transition: "width 380ms var(--lg-ease-out)" }}
      data-mode={mode}
      aria-live="polite"
    >
      {mode === "webgl" ? (
        <IslandCanvas mainW={mainW} hasSat={hasSat} tone={tone} glow={shownEvent ? 1 : 0} />
      ) : (
        <>
          <span
            aria-hidden
            className="lg-island-body absolute left-0 top-0 rounded-full"
            style={{ width: mainW, height: H, boxShadow: `0 0 0 1px ${TONE_CSS[tone]}33, 0 6px 18px -6px ${TONE_CSS[tone]}66` }}
          />
          {hasSat && (
            <span
              aria-hidden
              className="lg-island-body absolute rounded-full"
              style={{ width: 24, height: 24, top: 3, left: mainW + 3 }}
            />
          )}
        </>
      )}
      <span
        className="relative z-[1] flex h-full items-center justify-center overflow-hidden"
        style={{ width: mainW, padding: "0 12px" }}
      >
        <span
          ref={contentRef}
          className="lg-island-content inline-flex items-center gap-2 whitespace-nowrap"
        >
          {shownEvent ? (
            <span key={shownEvent.id} className="lg-island-event inline-flex items-center gap-2">
              <span className="lg-island-tone" style={{ background: TONE_CSS[shownEvent.tone] }} />
              {shownEvent.text}
            </span>
          ) : (
            children
          )}
        </span>
      </span>
      {hasSat && (
        <span
          className="lg-island-badge lg-num absolute z-[1] flex items-center justify-center"
          style={{ left: mainW + 3, top: 3, width: 24, height: 24, color: TONE_CSS[badgeTone] }}
        >
          {badge > 99 ? "99" : badge}
        </span>
      )}
    </button>
  );
}

function IslandCanvas({
  mainW,
  hasSat,
  tone,
  glow,
}: {
  mainW: number;
  hasSat: boolean;
  tone: IslandTone;
  glow: number;
}) {
  const width = useRef<DampedFollower | null>(null);
  const split = useRef<DampedFollower | null>(null);
  const glowF = useRef<DampedFollower | null>(null);
  const toneRef = useRef(tone);
  toneRef.current = tone;

  const { canvasRef, kick } = useGlassCanvas((ctx, s, dt) => {
    if (!width.current) {
      width.current = new DampedFollower(mainW, 10, 12, 0);
      split.current = new DampedFollower(hasSat ? 1 : 0, 10, 12, 0);
      glowF.current = new DampedFollower(glow, 6, 8, 0);
    }
    const mw = width.current.step(mainW, dt);
    const sp = clamp(split.current!.step(hasSat ? 1 : 0, dt), 0, 1.05);
    const gl = glowF.current!.step(glow, dt);
    const { w: W, h: Hpx, dpr } = s;
    const pad = PAD * dpr;
    const mainHalfW = (mw / 2) * dpr;
    const mainHalfH = (H / 2) * dpr;
    const mainCx = pad + mainHalfW;
    const cy = Hpx / 2;
    const satR = (8 + 4 * sp) * dpr;
    const tucked = mainCx + mainHalfW - satR - 3 * dpr;
    const detached = pad + (mw + 3 + 12) * dpr;
    const satCx = tucked + (detached - tucked) * sp;
    const bridge = Math.sin(clamp(sp, 0, 1) * Math.PI);
    const smoothK = (18 + 20 * bridge) * (dpr * 0.5);
    const renderer = getGlassRenderer();
    renderer?.renderIsland(
      {
        width: W,
        height: Hpx,
        mainCx,
        mainCy: cy,
        mainHalfW,
        mainHalfH,
        satCx,
        satCy: cy,
        satRadius: sp < 0.02 ? 0.01 : satR,
        smoothK,
        scale: dpr * 0.55,
        glow: gl,
        accent: TONE_RGB[toneRef.current],
      },
      ctx,
    );
    return (
      !width.current.settled(mainW, 0.05) ||
      !split.current!.settled(hasSat ? 1 : 0, 0.001) ||
      !glowF.current!.settled(glow, 0.005)
    );
  });

  useEffect(kick, [kick, mainW, hasSat, tone, glow]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className="pointer-events-none absolute"
      style={{ left: -PAD, top: -PAD, width: mainW + SAT_GAP + PAD * 2, height: H + PAD * 2 }}
    />
  );
}

export default GlassIsland;
