import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

/** Whether the user asked their device for less motion (rule U3); follows a change of the setting. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((on) => {
      if (live) setReduced(on);
    });
    const watching = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduced);
    return () => {
      live = false;
      watching.remove();
    };
  }, []);
  return reduced;
}
