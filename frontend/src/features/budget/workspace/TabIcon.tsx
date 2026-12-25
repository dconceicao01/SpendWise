import Svg, { Path } from "react-native-svg";

const paths = {
  home: "M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z",
  activity: "M4 8h15m-4-4 4 4-4 4M20 16H5m4-4-4 4 4 4",
  add: "M12 5v14M5 12h14",
  statistics: "M4 20h16M7 16v-4M12 16V5M17 16V9",
  budgets:
    "M18 8V6a1 1 0 0 0-1-1H6a2 2 0 0 0 0 4h13a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H6a2 2 0 0 1-2-2V7M16 14.5h.01",
};

export type TabIconName = keyof typeof paths;

/** Line icons for the bottom menu. The label beside them names the tab. */
export function TabIcon({
  name,
  color,
  size = 22,
  strokeWidth = 2,
}: {
  name: TabIconName;
  color: string;
  size?: number;
  strokeWidth?: number;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d={paths[name]}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
