// Saving a picture on the web: the browser downloads it.
import type { ComponentRef, RefObject } from "react";
import type { View } from "react-native";
import { downloadBlob } from "./save-file.web.ts";

export const SAVE_PICTURE = "Save as a picture";

/** Draws `view` as it is on screen into a PNG, which the browser downloads as `name`.png. */
export async function savePicture(
  view: RefObject<ComponentRef<typeof View> | null>,
  name: string,
): Promise<void> {
  // On the web a view's ref is its element.
  const element = view.current as unknown as HTMLElement | null;
  if (!element) throw new Error("the picture's view is not on screen");
  // Large, and needed by few: loaded when first asked for.
  const { default: draw } = await import("html2canvas-pro");
  const canvas = await draw(element, {
    // Scryfall's image server allows its pictures to be drawn elsewhere.
    useCORS: true,
    backgroundColor: null,
    // Sharp on any screen, whatever the window's own pixel ratio.
    scale: Math.max(2, globalThis.devicePixelRatio),
    logging: false,
    onclone: (_, copy) => showScans(copy),
  });
  const picture = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
  if (!picture) throw new Error("the browser could not write the picture");
  downloadBlob(`${name}.png`, picture);
}

/**
 * React Native's web images are a background picture with the real image
 * hidden over it. Backgrounds are drawn at their size on screen, which blurs
 * a card at twice that; the image itself is drawn from the full scan. So in
 * the copy the picture is made from, the image shows and the background goes.
 */
function showScans(copy: HTMLElement): void {
  for (const image of copy.querySelectorAll("img")) {
    Object.assign(image.style, { opacity: "1", zIndex: "0", objectFit: "cover" });
    for (const other of image.parentElement?.querySelectorAll<HTMLElement>(":scope > div") ?? [])
      other.style.backgroundImage = "none";
  }
}
