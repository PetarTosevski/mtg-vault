import { describe, expect, it } from "@jest/globals";
import { fixturePrintings } from "@mtg/core/fakes";
import type { PrintingId } from "@mtg/protocol";
import { render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { testDeps, testServices } from "./testing/render-app.tsx";
import { usePrintings } from "./use-printings.ts";
import { VaultProvider } from "./vault-context.tsx";

const [sol, bolt] = fixturePrintings;
if (!sol || !bolt) throw new Error("fixture printings changed");

describe("usePrintings", () => {
  it("keeps the printings it has while a changed set is looked up (no blank moment)", async () => {
    /** What every render saw: how many printings, or "none" while there is no answer yet. */
    const seen: (number | "none")[] = [];
    function Probe({ ids }: { ids: readonly PrintingId[] }) {
      const printings = usePrintings(ids);
      seen.push(printings ? printings.size : "none");
      return <Text>{printings ? `${printings.size} known` : "loading"}</Text>;
    }
    const services = Promise.resolve(testServices(testDeps()));
    const wrap = (ids: readonly PrintingId[]) => (
      <VaultProvider
        services={services}
        loading={<Text>opening</Text>}
        failed={<Text>failed</Text>}
      >
        <Probe ids={ids} />
      </VaultProvider>
    );
    const view = await render(wrap([sol.id]));
    expect(await screen.findByText("1 known")).toBeOnTheScreen();

    seen.length = 0;
    await view.rerender(wrap([sol.id, bolt.id]));
    expect(await screen.findByText("2 known")).toBeOnTheScreen();
    // A card came in: the one already known stays on screen until both are.
    expect(seen).not.toContain("none");
    expect(seen.at(-1)).toBe(2);
  });
});
