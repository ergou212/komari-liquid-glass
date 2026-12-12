import { GlassSegmentedControl } from "@/components/glass";
import type { TimeView } from "./types";

type TimeViewSelectorProps = {
  timeViews: TimeView[];
  value: string;
  onChange: (key: string) => void;
};

/**
 * 时间范围预设（实时 / 10 分钟 / … / 自定义）
 * Komari Liquid Glass：改用 Liquid Glass Segmented Capsule（Dinggao 03），接口与原组件一致；窄屏横向滚动。
 */
const TimeViewSelector = ({ timeViews, value, onChange }: TimeViewSelectorProps) => (
  <div className="w-full overflow-x-auto" style={{ scrollbarWidth: "none" }}>
    <div className="w-max mx-auto py-1">
      <GlassSegmentedControl
        aria-label="Time range"
        value={value}
        onChange={onChange}
        options={timeViews.map((view) => ({ value: view.key, label: view.label }))}
      />
    </div>
  </div>
);

export default TimeViewSelector;
