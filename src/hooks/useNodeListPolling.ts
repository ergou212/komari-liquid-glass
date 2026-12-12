import { useEffect } from "react";
import { useNodeList } from "@/contexts/NodeListContext";

/** 节点基础信息每 5 秒刷新（与原首页一致），页面隐藏时暂停 */
export function useNodeListPolling(intervalMs = 5000) {
  const { refresh } = useNodeList();
  useEffect(() => {
    let id: number | undefined;
    const start = () => {
      if (id === undefined && !document.hidden) id = window.setInterval(refresh, intervalMs);
    };
    const stop = () => {
      if (id !== undefined) window.clearInterval(id);
      id = undefined;
    };
    const onVis = () => {
      stop();
      if (!document.hidden) {
        refresh();
        start();
      }
    };
    document.addEventListener("visibilitychange", onVis);
    start();
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [refresh, intervalMs]);
}
