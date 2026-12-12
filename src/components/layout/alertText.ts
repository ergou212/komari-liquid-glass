import type { TFunction } from "i18next";
import type { FleetAlert } from "@/hooks/useFleet";

/** 告警的一行说明文字 */
export function alertText(a: FleetAlert, t: TFunction): string {
  const pct = a.value != null ? `${a.value.toFixed(a.value >= 100 ? 0 : 1)}%` : "";
  switch (a.kind) {
    case "offline":
      return t("lg.alert.offline", "服务器离线");
    case "cpu":
      return t("lg.alert.cpu", { defaultValue: "CPU 使用率 {{v}}", v: pct });
    case "memory":
      return t("lg.alert.memory", { defaultValue: "内存使用率 {{v}}", v: pct });
    case "disk":
      return t("lg.alert.disk", { defaultValue: "磁盘使用率 {{v}}", v: pct });
    case "traffic":
      return t("lg.alert.traffic", { defaultValue: "流量配额已用 {{v}}", v: pct });
    case "expiry":
      return t("lg.alert.expiry", { defaultValue: "{{d}} 天后到期", d: a.value });
    case "expired":
      return t("lg.alert.expired", "已到期");
  }
}
