import { gameStore, memoryLocalStore } from "../game-store.ts";
import { describe, expect, it, jest } from "@jest/globals";
import { Vault } from "@mtg/core";
import type { VaultDeps } from "@mtg/core";
import {
  FixtureCatalog,
  InMemoryEventStore,
  ManualClock,
  MemoryPriceHistory,
  SequentialIds,
  fixturePrintings,
} from "@mtg/core/fakes";
import type { CatalogStatus } from "@mtg/core";
import { render, screen, userEvent } from "@testing-library/react-native";
import { Text } from "react-native";
import type { AppServices } from "../services.ts";
import { VaultProvider } from "../vault-context.tsx";
import { ExportPanel } from "./ExportPanel.tsx";

const mockSaveTextFile = jest.fn<(name: string, mediaType: string, text: string) => void>();

// The web build's download; phones cannot save files yet (save-file.ts).
jest.mock("../save-file", () => ({
  canSaveFiles: true,
  saveTextFile: (name: string, mediaType: string, text: string) =>
    mockSaveTextFile(name, mediaType, text),
}));

const nm = { finish: "nonfoil", condition: "NM", language: "en" } as const;
const sol = fixturePrintings[0]!;
const krenko = fixturePrintings[4]!;

async function setup(status: CatalogStatus = { state: "ready", version: "fixture" }) {
  mockSaveTextFile.mockClear();
  const deps: VaultDeps = {
    store: new InMemoryEventStore(),
    catalog: new FixtureCatalog(fixturePrintings),
    clock: new ManualClock(),
    ids: new SequentialIds(),
  };
  const vault = await Vault.open(deps);
  const services: AppServices = {
    deps,
    onExternalChange: () => () => undefined,
    onRefused: () => () => undefined,
    catalogStatus: { current: () => status, onChange: () => () => undefined },
    device: { pendingChanges: () => Promise.resolve(0), erase: () => Promise.resolve() },
    loadDeck: () => Promise.reject(new Error("not used")),
    loadPrecons: () => Promise.reject(new Error("not used")),
    loadShared: {
      deck: () => Promise.reject(new Error("not used")),
      binder: () => Promise.reject(new Error("not used")),
    },
    games: gameStore(memoryLocalStore()),
    prices: new MemoryPriceHistory(),
    close: () => {},
  };
  return {
    vault,
    show: () =>
      render(
        <VaultProvider
          services={Promise.resolve(services)}
          loading={<Text>Loading</Text>}
          failed={<Text>Could not open</Text>}
        >
          <ExportPanel />
        </VaultProvider>,
      ),
  };
}

const savedFile = () => {
  const [name, mediaType, text] = mockSaveTextFile.mock.calls.at(-1)!;
  return { name, mediaType, text };
};

describe("ExportPanel", () => {
  it("downloads every owned copy, with its place, as a plain CSV", async () => {
    const { vault, show } = await setup();
    const rares = await vault.createBinder("Rares");
    await vault.addCopy({
      printingId: krenko.id,
      attributes: { finish: "foil", condition: "LP", language: "ja" },
      to: { kind: "binder", binderId: rares, page: 3, row: 1, column: 2 },
    });
    const sold = await vault.addCopy({ printingId: sol.id, attributes: nm });
    await vault.removeCopy(sold, { kind: "lost-or-damaged" });
    await vault.addCopy({ printingId: sol.id, attributes: nm });
    await show();

    await userEvent.setup().press(await screen.findByRole("button", { name: "Download CSV" }));

    const file = savedFile();
    expect(file.name).toMatch(/^mtg-vault-collection-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(file.mediaType).toBe("text/csv");
    expect(file.text.split("\r\n")).toEqual([
      "Name,Set code,Collector number,Scryfall ID,Finish,Condition,Language,Place,Purchase price,Purchase currency,Purchase date,Signed,Altered,Misprint,Grading company,Grade,Note",
      `"Krenko, Mob Boss",fdn,204,${krenko.id},foil,LP,ja,"Rares, page 3, row 1, column 2",,,,false,false,false,,,`,
      `Sol Ring,cmm,410,${sol.id},nonfoil,NM,en,Unfiled,,,,false,false,false,,,`,
      "",
    ]);
  });

  it("offers Moxfield's and ManaBox's files too", async () => {
    const { vault, show } = await setup();
    await vault.addCopy({ printingId: sol.id, attributes: nm });
    await show();
    const user = userEvent.setup();

    await user.press(await screen.findByRole("button", { name: "Download Moxfield CSV" }));
    expect(savedFile().name).toMatch(/^mtg-vault-moxfield-\d{4}-\d{2}-\d{2}\.csv$/);
    await user.press(screen.getByRole("button", { name: "Download ManaBox CSV" }));
    expect(savedFile().name).toMatch(/^mtg-vault-manabox-\d{4}-\d{2}-\d{2}\.csv$/);
  });

  it("waits for the card list before it can export", async () => {
    const { vault, show } = await setup({ state: "downloading", bytes: 0 });
    await vault.addCopy({ printingId: sol.id, attributes: nm });
    await show();

    expect(
      await screen.findByText("Export is ready once the card list has downloaded."),
    ).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Download CSV" })).toBeDisabled();
  });

  it("says so when there is nothing to export", async () => {
    const { show } = await setup();
    await show();

    expect(await screen.findByText("No cards to export yet.")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Download CSV" })).toBeNull();
  });
});
