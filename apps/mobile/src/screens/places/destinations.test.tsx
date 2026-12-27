import { describe, expect, it, jest } from "@jest/globals";
import type { Vault } from "@mtg/core";
import { fixturePrintings } from "@mtg/core/fakes";
import { screen, userEvent } from "@testing-library/react-native";
import { renderApp } from "../../testing/render-app.tsx";

jest.mock("../../pick-file", () => ({ canPickFiles: false, pickTextFile: jest.fn() }));

const attributes = { finish: "nonfoil", condition: "NM", language: "en" } as const;
const press = async (user: ReturnType<typeof userEvent.setup>, name: string) =>
  user.press(await screen.findByRole("button", { name }));
const places = async (vault: Vault) => {
  await vault.createBinder("Rares");
  await vault.createBox("Bulk", ["Blue", "Red"]);
};

describe("choosing where new cards go (tracer F1)", () => {
  it("adds searched cards to the binder chosen, saying which pocket", async () => {
    const user = userEvent.setup();
    await renderApp({ seed: places });
    expect(await screen.findByText("New cards go to: Unfiled")).toBeOnTheScreen();
    await press(user, "Change where new cards go");
    expect(screen.queryByRole("button", { name: "New cards go to From Trade" })).toBeNull();
    await press(user, "New cards go to Rares");
    expect(
      await screen.findByText("New cards go to: Rares, page 1, row 1, column 1"),
    ).toBeOnTheScreen();
    await user.type(screen.getByLabelText("Search cards"), "Sol Ring");
    await press(user, "Add Sol Ring (CMM) to Rares");
    expect(
      await screen.findByText("Sol Ring is in Rares, page 1, row 1, column 1."),
    ).toBeOnTheScreen();
    expect(screen.getByLabelText("Unfiled: 0 cards")).toBeOnTheScreen();
    await press(user, "New cards go to Bulk, Red");
    await press(user, "Add Sol Ring (CMM) to Bulk, Red");
    expect(await screen.findByText("Sol Ring is in Bulk, Red.")).toBeOnTheScreen();
  });

  it("imports loose cards into the binder chosen for imports, not the one for searches", async () => {
    const user = userEvent.setup();
    await renderApp({ at: "/import", seed: places });
    await user.type(await screen.findByLabelText("Paste a list or a link"), "2 Lightning Bolt");
    await press(user, "Read the list");
    await press(user, "Loose cards");
    await press(user, "Change where new cards go");
    await press(user, "New cards go to Rares");
    await press(user, "Add 2 cards to Rares");
    expect(
      await screen.findByText("Added 2 cards, the first in Rares, page 1, row 1, column 1."),
    ).toBeOnTheScreen();
    await user.press(screen.getByRole("link", { name: "Add cards" }));
    expect(await screen.findByText("New cards go to: Unfiled")).toBeOnTheScreen();
  });

  it("puts the cards of a trade where chosen instead of From Trade", async () => {
    const user = userEvent.setup();
    await renderApp({
      seed: async (vault) => {
        await places(vault);
        await vault.addCopy({ printingId: fixturePrintings[0]!.id, attributes });
      },
    });
    await press(user, "Open Sol Ring in Unfiled");
    await press(user, "Traded Sol Ring");
    expect(screen.getByText("New cards go to: From Trade")).toBeOnTheScreen();
    // The add screen behind the panel has a choice of its own; the trade's is the last.
    await user.press(screen.getAllByRole("button", { name: "Change where new cards go" }).at(-1)!);
    await press(user, "New cards go to Unfiled");
    await user.type(screen.getByLabelText("Search cards you got"), "Counterspell");
    await press(user, "Add Counterspell (MH2) to the trade");
    await press(user, "Record trade of Sol Ring");
    expect(await screen.findByLabelText("Unfiled: 1 card")).toBeOnTheScreen();
    expect(screen.queryByText(/From Trade ·/)).toBeNull();
  });
});
