import type { BinderState } from "@mtg/core";
import { publicBinderLink } from "../../site.ts";
import { useVault } from "../../vault-context.tsx";
import { Sharing } from "../shared/Sharing.tsx";

/** Whether a binder is public, and its link (decision mtg-i1y.122). */
export function BinderSharing({ binder }: { binder: BinderState }) {
  const { run } = useVault();
  return (
    <Sharing
      what="binder"
      name={binder.name}
      isPublic={binder.public}
      link={publicBinderLink(binder.id)}
      shows="Anyone with the link sees its name, its pages with each card's finish, condition, language and today's price, and your username. Never your other cards, your notes or what you paid."
      onShare={(isPublic) => void run((vault) => vault.shareBinder(binder.id, isPublic))}
    />
  );
}
