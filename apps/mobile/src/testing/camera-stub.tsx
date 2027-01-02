// Stands in for react-native-vision-camera and its text reader in tests (jest.config.js):
// both are native, and a test says what the camera sees.
import { useEffect, useState } from "react";
import { View } from "react-native";

type Reading = {
  resultText: string;
  blocks: { lines: { lineText: string; lineFrame: { y: number } }[] }[];
};

const state = {
  permission: "granted" as "granted" | "ask" | "denied",
  callback: null as ((read: Reading) => void) | null,
};

/** What the test camera does next: whether it is allowed, and the lines of text it reads. */
export const testCamera = {
  allow(permission: typeof state.permission): void {
    state.permission = permission;
  },
  /** One reading of these lines, top first; nothing while the camera is off. */
  see(lines: readonly string[]): void {
    // Handed over bottom first, as a reader may: the app puts them in order.
    const inOrder = lines.map((lineText, y) => ({ lineText, lineFrame: { y } }));
    state.callback?.({ resultText: lines.join("\n"), blocks: [{ lines: inOrder.reverse() }] });
  },
};

export function useCameraPermission() {
  const [permission, setPermission] = useState(state.permission);
  return {
    hasPermission: permission === "granted",
    canRequestPermission: permission === "ask",
    requestPermission: () => {
      setPermission("granted");
      return Promise.resolve(true);
    },
  };
}

export const useCameraDevice = () => ({ id: "back", hasTorch: true });

export function Camera(props: {
  isActive: boolean;
  torchMode?: "on" | "off";
  callback: (read: Reading) => void;
}) {
  const { isActive, callback } = props;
  useEffect(() => {
    state.callback = isActive ? callback : null;
    return () => {
      state.callback = null;
    };
  }, [isActive, callback]);
  return <View testID={`camera-light-${props.torchMode}`} />;
}
