import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/**
 * GlassButton：Apple 风格按钮（12px 圆角、按压回弹 0.96、焦点环）。
 * variant: default（填充灰）/ primary（苹果蓝）/ glass（玻璃）/ ghost
 * size: md / sm / icon
 */
type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "default" | "primary" | "glass" | "ghost";
  size?: "md" | "sm" | "icon";
};

export const GlassButton = forwardRef<HTMLButtonElement, Props>(function GlassButton(
  { variant = "default", size = "md", className, type = "button", ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      data-variant={variant === "default" ? undefined : variant}
      data-size={size === "md" ? undefined : size}
      className={cn("lg-btn", className)}
      {...rest}
    />
  );
});

export default GlassButton;
