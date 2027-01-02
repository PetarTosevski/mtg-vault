import { describe, expect, it, jest } from "@jest/globals";
import { VaultError } from "@mtg/core";
import { screen, userEvent } from "@testing-library/react-native";
import { renderApp } from "../testing/render-app.tsx";

const account = (setUsername: (name: string) => Promise<void>) => ({
  username: "tester",
  setUsername: jest.fn(setUsername),
  pendingChanges: () => Promise.resolve(0),
  signOut: () => Promise.resolve(),
});

describe("the account's username (decision mtg-i1y.120)", () => {
  it("is shown on Me and can be changed; what is no username is said before asking the server", async () => {
    const mine = account(() => Promise.resolve());
    await renderApp({ at: "/me", account: mine });
    const user = userEvent.setup();
    expect(await screen.findByText("Username: tester")).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "Change your username" }));
    const field = screen.getByLabelText("Username");
    expect(field.props.value).toBe("tester");
    await user.clear(field);
    await user.type(field, "no spaces");
    await user.press(screen.getByRole("button", { name: "Save username" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/^A username is 3 to 20 letters/);
    expect(mine.setUsername).not.toHaveBeenCalled();
    await user.clear(field);
    await user.type(field, " Azula_99 ");
    await user.press(screen.getByRole("button", { name: "Save username" }));
    expect(await screen.findByRole("button", { name: "Change your username" })).toBeOnTheScreen();
    expect(mine.setUsername).toHaveBeenCalledWith("Azula_99");
  });

  it("says when someone else has the name, and keeps the form open", async () => {
    const mine = account(() => Promise.reject(new VaultError("USERNAME_TAKEN")));
    await renderApp({ at: "/me", account: mine });
    const user = userEvent.setup();
    await user.press(await screen.findByRole("button", { name: "Change your username" }));
    await user.press(screen.getByRole("button", { name: "Save username" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      new VaultError("USERNAME_TAKEN").message,
    );
    await user.press(screen.getByRole("button", { name: "Cancel" }));
    expect(await screen.findByText("Username: tester")).toBeOnTheScreen();
  });
});
