import { View } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";

/** The app icon. Same drawing as `assets/images/icon.svg`; the name is always beside it. */
export function BrandMark({ size = 48 }: { size?: number }) {
  return (
    <View aria-hidden>
      <Svg height={size} viewBox="18 18 72 72" width={size}>
        <Rect fill="#285c3c" height={72} rx={22} width={72} x={18} y={18} />
        <Path
          d="M68 36H49.5a9 9 0 0 0 0 18h9a9 9 0 0 1 0 18H54"
          fill="none"
          stroke="#f5f7f2"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={10.5}
        />
        <Circle cx={39.5} cy={72} fill="#d27b4b" r={5.8} />
      </Svg>
    </View>
  );
}
