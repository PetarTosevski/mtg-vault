import { useCallback, useEffect, useRef } from "react";

/** How far the pointer may move, in pixels, and still have stayed where it pressed. */
const STILL = 10;
/** How long after a press handled here the browser's own click for it can still come. */
const LATE_CLICK_MS = 400;

/**
 * Makes a press count when the screen shifts under a pointer that did not move
 * (mtg-e3t.27): a card arriving above pushes the button away between press and
 * release, and the browser then clicks nothing. Moving the pointer off the
 * button still takes the press back. Returns the button's ref.
 */
export function useSteadyPress(onPress: () => void, disabled: boolean) {
  const latest = useRef({ onPress, disabled });
  useEffect(() => {
    latest.current = { onPress, disabled };
  });

  return useCallback((view: unknown) => {
    if (!(view instanceof HTMLElement)) return;
    const button = view;
    let stop = () => {};
    /** Lets clicks through again after a press handled here. */
    let listen = () => {};

    const down = (pressed: PointerEvent) => {
      stop();
      // A new press: its click is its own, not the last one's arriving late.
      listen();
      if (pressed.button !== 0) return;
      const up = (released: PointerEvent) => {
        if (released.pointerId !== pressed.pointerId) return;
        stop();
        const { clientX: x, clientY: y } = released;
        if (Math.hypot(x - pressed.clientX, y - pressed.clientY) > STILL) return;
        // Still under the pointer: the browser's click does it.
        if (button.contains(document.elementFromPoint(x, y))) return;
        if (!button.isConnected || latest.current.disabled) return;
        const swallow = (click: Event) => click.stopPropagation();
        button.addEventListener("click", swallow, { capture: true });
        const timer = setTimeout(() => listen(), LATE_CLICK_MS);
        listen = () => {
          clearTimeout(timer);
          button.removeEventListener("click", swallow, true);
          listen = () => {};
        };
        latest.current.onPress();
      };
      // The browser took the pointer over, to scroll: not a press.
      const cancel = () => stop();
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", cancel);
      stop = () => {
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", cancel);
        stop = () => {};
      };
    };
    button.addEventListener("pointerdown", down);
    return () => {
      stop();
      listen();
      button.removeEventListener("pointerdown", down);
    };
  }, []);
}
