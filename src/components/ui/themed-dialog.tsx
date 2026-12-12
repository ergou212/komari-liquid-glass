import { forwardRef, type ComponentPropsWithoutRef, type ElementRef } from "react";
import { Dialog as ThemesDialog, IconButton } from "@radix-ui/themes";
import { X } from "lucide-react";
import { useTranslation } from "react-i18next";

/**
 * Radix Themes Dialog + 右上角关闭按钮。
 * 原版弹窗大多只能按 Esc 或点遮罩关闭，手机上没有 Esc，点遮罩也不直观。
 * 内容组件自动加一个 × 按钮；以下情况不加：
 * - 传了 hideClose；
 * - 传了 onEscapeKeyDown（这类弹窗有意限制关闭方式，例如必须完成的步骤）。
 * 其余 API 与 @radix-ui/themes 的 Dialog 完全相同。
 */
type ContentProps = ComponentPropsWithoutRef<typeof ThemesDialog.Content> & { hideClose?: boolean };

const Content = forwardRef<ElementRef<typeof ThemesDialog.Content>, ContentProps>(function DialogContent(
  { children, hideClose, ...props },
  ref,
) {
  const { t } = useTranslation();
  const showClose = !hideClose && props.onEscapeKeyDown === undefined;
  return (
    <ThemesDialog.Content ref={ref} {...props}>
      {children}
      {showClose && (
        <ThemesDialog.Close>
          <IconButton
            type="button"
            className="lg-dialog-close"
            variant="soft"
            color="gray"
            radius="full"
            size="1"
            aria-label={t("common.close", "关闭")}
            title={t("common.close", "关闭")}
          >
            <X size={14} />
          </IconButton>
        </ThemesDialog.Close>
      )}
    </ThemesDialog.Content>
  );
});

export const Dialog = { ...ThemesDialog, Content };
