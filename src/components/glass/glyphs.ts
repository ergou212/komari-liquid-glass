/**
 * Canvas 2D 图标：24×24 视框、2px 描边的 SVG path（Path2D 直接解析）。
 * 用于 Dock 等需要被玻璃透镜「折射」的场景 —— 图标必须画进背景纹理才能被折射。
 * 线条风格与 lucide-react（项目已用的图标库）一致。
 */
export const GLYPHS = {
  overview: "M3 3h7v9H3z M14 3h7v5h-7z M14 12h7v9h-7z M3 16h7v5H3z",
  servers:
    "M4 2h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z M4 14h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2z M6 6h.01 M6 18h.01",
  history: "M3 12a9 9 0 1 0 2.64-6.36L3 8.3 M3 3v5.3h5.3 M12 7v5l3.5 2",
  alerts: "M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9 M10.3 21a1.94 1.94 0 0 0 3.4 0",
  admin:
    "M4 21v-7 M4 10V3 M12 21v-9 M12 8V3 M20 21v-5 M20 12V3 M2 14h4 M10 8h4 M18 16h4",
  search: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z M21 21l-4.3-4.3",
  terminal: "M4 17l6-6-6-6 M12 19h8",
} as const;

export type GlyphName = keyof typeof GLYPHS;

const cache = new Map<string, Path2D>();
export function glyphPath(name: GlyphName): Path2D | null {
  if (typeof Path2D === "undefined") return null;
  let p = cache.get(name);
  if (!p) {
    p = new Path2D(GLYPHS[name]);
    cache.set(name, p);
  }
  return p;
}

/** 在 (cx, cy) 处以 size 像素绘制图标 */
export function drawGlyph(
  ctx: CanvasRenderingContext2D,
  name: GlyphName,
  cx: number,
  cy: number,
  size: number,
  color: string,
  weight = 2,
) {
  const p = glyphPath(name);
  if (!p) return;
  const s = size / 24;
  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2);
  ctx.scale(s, s);
  ctx.strokeStyle = color;
  ctx.lineWidth = weight;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.stroke(p);
  ctx.restore();
}
