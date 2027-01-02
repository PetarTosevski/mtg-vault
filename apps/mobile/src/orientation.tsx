import type { ComponentType } from "react";

/**
 * Turns the phone's screen sideways while a screen asks for it. Only Android
 * can (see `orientation.android.tsx`); a browser turns with the phone itself.
 */
export const Orientation: ComponentType<{ sideways: boolean }> = () => null;
