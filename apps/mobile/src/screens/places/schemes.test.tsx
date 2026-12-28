import { describe, expect, it } from "@jest/globals";
import { screen, userEvent } from "@testing-library/react-native";
import { renderApp } from "../../testing/render-app.tsx";

const schemeEvents = async (store: Awaited<ReturnType<typeof renderApp>>["store"]) =>
  (await store.readAll()).flatMap((event) =>
    event.type === "binder.scheme-set" ? [event.scheme] : [],
  );

describe("a binder's scheme (tracer F1)", () => {
  it("proposes a scheme from the name, and creates the binder with it", async () => {
    const user = userEvent.setup();
    const { store } = await renderApp({ at: "/new/place" });
    expect(await screen.findByText("No scheme")).toBeOnTheScreen();

    await user.type(screen.getByLabelText("Name"), "Blue rares");
    expect(screen.getByText("Scheme: Blue")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Scheme: Blue" })).toBeSelected();
    expect(screen.getByText(/Proposed from its name/)).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "Create" }));

    await user.press(await screen.findByRole("link", { name: "Open binder Blue rares" }));
    expect(await screen.findByText("Scheme: Blue")).toBeOnTheScreen();
    expect(await schemeEvents(store)).toEqual([{ kind: "colours", identity: "U" }]);
  });

  it("keeps what the user chose over what the name says", async () => {
    const user = userEvent.setup();
    const { store } = await renderApp({ at: "/new/place" });
    await user.type(await screen.findByLabelText("Name"), "Izzet");
    expect(screen.getByText("Scheme: Blue and red (Izzet)")).toBeOnTheScreen();

    await user.press(screen.getByRole("button", { name: "Scheme: none" }));
    await user.type(screen.getByLabelText("Name"), " and green");
    expect(screen.getByText("No scheme")).toBeOnTheScreen();
    expect(screen.queryByText(/Proposed from its name/)).toBeNull();
    await user.press(screen.getByRole("button", { name: "Create" }));

    await screen.findByRole("link", { name: "Open binder Izzet and green" });
    expect(await schemeEvents(store)).toEqual([]);
  });

  it("shows a binder's scheme on its screen and changes it there", async () => {
    const user = userEvent.setup();
    const { store } = await renderApp({
      at: "/",
      seed: async (vault) => {
        await vault.createBinder("Rares");
      },
    });
    await user.press(await screen.findByRole("link", { name: "Open binder Rares" }));
    expect(await screen.findByText("No scheme")).toBeOnTheScreen();

    await user.press(screen.getByRole("button", { name: "Change the scheme of Rares" }));
    await user.press(screen.getByRole("button", { name: "Scheme: Blue" }));
    await user.press(screen.getByRole("button", { name: "Scheme: Red" }));
    expect(await screen.findByText("Scheme: Blue and red (Izzet)")).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "Scheme: Red" }));
    await user.press(screen.getByRole("button", { name: "Scheme: Blue" }));
    expect(await screen.findByText("No scheme")).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "Scheme: Colourless" }));
    await user.press(screen.getByRole("button", { name: "Scheme: Multicolour" }));
    await user.press(screen.getByRole("button", { name: "Done with the scheme of Rares" }));

    expect(screen.getByText("Scheme: Multicolour")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Scheme: Blue" })).toBeNull();
    expect(await schemeEvents(store)).toEqual([
      { kind: "colours", identity: "U" },
      { kind: "colours", identity: "UR" },
      { kind: "colours", identity: "U" },
      null,
      { kind: "colours", identity: "" },
      { kind: "multicolour" },
    ]);
  });
});
