import { forwardRef, type HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/**
 * GlassPanel：大面积浮动玻璃（导航栏、浮动工具栏、弹出层）。
 * 使用 CSS 材质（liquid-glass.css .lg-glass），保证文字清晰与滚动性能。
 * strong：降低透明度，用于承载大量文字的浮层。
 */
type Props = HTMLAttributes<HTMLDivElement> & { strong?: boolean; radius?: number };

export const GlassPanel = forwardRef<HTMLDivElement, Props>(function GlassPanel(
  { strong, radius, className, style, ...rest },
  ref,
) {
  return (
    <div
      ref={ref}
      className={cn("lg-glass", strong && "lg-glass-strong", className)}
      style={radius != null ? { borderRadius: radius, ...style } : style}
      {...rest}
    />
  );
});

export default GlassPanel;
