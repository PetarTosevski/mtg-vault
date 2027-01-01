import { afterEach, describe, expect, it } from "@jest/globals";
import { act, screen, userEvent } from "@testing-library/react-native";
import { testCamera } from "../../testing/camera-stub.tsx";
import { go, renderApp } from "../../testing/render-app.tsx";

const BOLT_M10 = ["Lightning Bolt R", "Instant", "146/249 C", "M10 • EN Christopher Moeller"];
const SOL = ["Sol Ring 1", "Artifact", "U 0410", "CMM • EN Mike Bierek"];

/** One reading of the camera, and the matching that follows it. */
async function see(lines: readonly string[]) {
  await act(async () => {
    testCamera.see(lines);
    await Promise.resolve();
  });
}
/** A card held still: two readings agree on it. */
async function hold(lines: readonly string[]) {
  await see(lines);
  await see(lines);
}

describe("scanning a card", () => {
  afterEach(() => testCamera.allow("granted"));

  it("is reached from Add cards on a phone", async () => {
    const user = userEvent.setup();
    await renderApp({ at: "/add", width: 390 });
    await go(user, "Scan a card");
    expect(await screen.findByRole("heading", { name: "Scan a card" })).toBeOnTheScreen();
    expect(screen.getByLabelText("Camera")).toBeOnTheScreen();
  });

  it("offers the printing read off the card, and adds it to Unfiled once confirmed", async () => {
    const user = userEvent.setup();
    const deps = await renderApp({ at: "/scan", width: 390 });
    await screen.findByLabelText("Camera");
    await hold(BOLT_M10);
    expect(await screen.findByRole("heading", { name: "Lightning Bolt" })).toBeOnTheScreen();
    expect(screen.getByText("M10 · #146")).toBeOnTheScreen();
    expect(await deps.store.readAll()).toHaveLength(0);

    await user.press(
      screen.getByRole("button", { name: "Add Lightning Bolt (M10 146) to Unfiled" }),
    );
    expect(await screen.findByText("Lightning Bolt (M10 · #146) is in Unfiled.")).toBeOnTheScreen();
    expect(await deps.store.readAll()).toMatchObject([
      {
        type: "copy.added",
        printingId: "435589bb-27c6-4a6d-9d63-394d5092b9d8",
        attributes: { finish: "nonfoil", condition: "NM", language: "en" },
        to: { kind: "unfiled" },
      },
    ]);
    // The card still lies there: it is not offered a second time.
    await hold(BOLT_M10);
    expect(screen.queryByRole("heading", { name: "Lightning Bolt" })).toBeNull();
  });

  it("offers nothing on one reading alone, or when the text names no card", async () => {
    await renderApp({ at: "/scan", width: 390 });
    await screen.findByLabelText("Camera");
    await see(SOL);
    await hold(["Draw a card.", "2/2"]);
    await see(SOL);
    expect(screen.queryByRole("heading", { name: "Sol Ring" })).toBeNull();
    expect(screen.getByText(/Hold one card in the frame/)).toBeOnTheScreen();
  });

  it("changes the printing before adding", async () => {
    const user = userEvent.setup();
    const deps = await renderApp({ at: "/scan", width: 390 });
    await screen.findByLabelText("Camera");
    await hold(["Lightning Bolt", "Instant"]);
    expect(await screen.findByText("LEA · #161")).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "Other printings of Lightning Bolt" }));
    await user.press(
      await screen.findByRole("button", { name: "Choose Lightning Bolt (M10 146)" }),
    );
    await user.press(
      screen.getByRole("button", { name: "Add Lightning Bolt (M10 146) to Unfiled" }),
    );
    await screen.findByText("Lightning Bolt (M10 · #146) is in Unfiled.");
    expect(await deps.store.readAll()).toMatchObject([
      { printingId: "435589bb-27c6-4a6d-9d63-394d5092b9d8" },
    ]);
  });

  it("looks again after 'Not this card', and offers the card once another was seen or it was taken away", async () => {
    const user = userEvent.setup();
    const deps = await renderApp({ at: "/scan", width: 390 });
    await screen.findByLabelText("Camera");
    await hold(SOL);
    await user.press(await screen.findByRole("button", { name: "Not this card" }));
    await hold(SOL);
    expect(screen.queryByRole("heading", { name: "Sol Ring" })).toBeNull();
    expect(await deps.store.readAll()).toHaveLength(0);

    await hold(BOLT_M10);
    await user.press(await screen.findByRole("button", { name: "Not this card" }));
    await hold(SOL);
    expect(await screen.findByRole("heading", { name: "Sol Ring" })).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "Not this card" }));

    for (let reading = 0; reading < 5; reading++) await see([]);
    await hold(SOL);
    expect(await screen.findByRole("heading", { name: "Sol Ring" })).toBeOnTheScreen();
  });

  it("asks for the camera only when the user says so", async () => {
    const user = userEvent.setup();
    testCamera.allow("ask");
    await renderApp({ at: "/scan", width: 390 });
    expect(screen.queryByLabelText("Camera")).toBeNull();
    await user.press(await screen.findByRole("button", { name: "Allow the camera" }));
    expect(await screen.findByLabelText("Camera")).toBeOnTheScreen();
  });

  it("says where to allow the camera once the phone no longer asks", async () => {
    testCamera.allow("denied");
    await renderApp({ at: "/scan", width: 390 });
    expect(await screen.findByRole("button", { name: "Open settings" })).toBeOnTheScreen();
    expect(screen.queryByLabelText("Camera")).toBeNull();
  });
});
