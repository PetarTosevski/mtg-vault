import { ErrorText, Muted } from "../places/ui.tsx";
import { notShown } from "./use-loaded.ts";

/** Says why a link shows no deck or binder (yet). */
export function NotShown(props: {
  what: "deck" | "binder";
  why: "loading" | "missing" | "failed";
}) {
  const text = notShown(props.what, props.why);
  return props.why === "loading" ? <Muted>{text}</Muted> : <ErrorText>{text}</ErrorText>;
}
