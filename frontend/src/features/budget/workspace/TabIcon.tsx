import Svg, { Path } from "react-native-svg";

const paths = {
  home: "M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z",
  activity: "M4 8h15m-4-4 4 4-4 4M20 16H5m4-4-4 4 4 4",
  add: "M12 5v14M5 12h14",
  trip: "M5 8h14a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM9 8V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3M4 13h16",
  receipt: "M6 3v18l3-2 3 2 3-2 3 2V3zM9.5 8h5M9.5 12h5",
  statistics: "M4 20h16M7 16v-4M12 16V5M17 16V9",
  more: "M5 12h.01M12 12h.01M19 12h.01",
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
        strokeWidth={name === "more" ? strokeWidth * 1.75 : strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
