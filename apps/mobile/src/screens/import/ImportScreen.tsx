import { useRouter } from "expo-router";
import { ScreenHeader } from "../../shell/ScreenHeader.tsx";
import { ImportPanel } from "./ImportPanel.tsx";

export function ImportScreen() {
  const router = useRouter();
  return (
    <>
      <ScreenHeader title="Import" back={{ href: "/add", name: "Back to adding cards" }} />
      <ImportPanel onDeck={(id) => router.push(`/deck/${id}`)} />
    </>
  );
}
