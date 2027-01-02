// Saving a picture on phones: the share menu, which offers the gallery, files and every chat app.
// The web build uses save-picture.web.ts instead (Metro picks it by platform).
import { shareAsync } from "expo-sharing";
import type { ComponentRef, RefObject } from "react";
import type { View } from "react-native";

/**
 * Loaded without its types: for React Native they are the library's own
 * TypeScript source, which does not compile under this app's stricter options.
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports -- an import would type-check its source
const { captureRef } = require("react-native-view-shot") as {
  captureRef: (
    view: RefObject<ComponentRef<typeof View> | null>,
    options: { format: "png"; quality: number; result: "tmpfile"; fileName: string },
  ) => Promise<string>;
};

/** What pressing the button does here, for its label. */
export const SAVE_PICTURE = "Save or share as a picture";

/** Draws `view` as it is on screen into a PNG called `name`, and opens the phone's share menu on it. */
export async function savePicture(
  view: RefObject<ComponentRef<typeof View> | null>,
  name: string,
): Promise<void> {
  const file = await captureRef(view, {
    format: "png",
    quality: 1,
    result: "tmpfile",
    fileName: name,
  });
  // The library names a bare path on some versions; the share menu wants a file address.
  const address = file.startsWith("file://") ? file : `file://${file}`;
  await shareAsync(address, { mimeType: "image/png", UTI: "public.png", dialogTitle: name });
}
