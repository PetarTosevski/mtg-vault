import { useLocalSearchParams } from "expo-router";
import { ScreenHeader } from "../../shell/ScreenHeader.tsx";
import { publicBinderLink } from "../../site.ts";
import { usePriceSource } from "../../use-worth.ts";
import { useVault } from "../../vault-context.tsx";
import { NotShown } from "./NotShown.tsx";
import { SharedBinder } from "./SharedBinder.tsx";
import { useLoaded } from "./use-loaded.ts";

/** Someone's public binder, opened by its link while signed in (decision mtg-i1y.122). */
export function SharedBinderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { catalog, catalogStatus, loadShared } = useVault();
  const source = usePriceSource();
  const binder = useLoaded(loadShared.binder, id);
  return (
    <>
      <ScreenHeader title="Public binder" back={{ href: "/", name: "Back to the collection" }} />
      {typeof binder === "string" ? (
        <NotShown what="binder" why={binder} />
      ) : (
        <SharedBinder
          binder={binder}
          catalog={catalog}
          listVersion={catalogStatus.state === "ready" ? catalogStatus.version : null}
          source={source}
          link={publicBinderLink(binder.id)}
        />
      )}
    </>
  );
}
