import { describe, expect, it, jest } from "@jest/globals";
import { VaultError } from "@mtg/core";
import { render, screen, userEvent } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import type { SignInActions } from "../auth/sign-in-actions.ts";
import { SignInScreen } from "./SignInScreen.tsx";

function fakeActions(overrides: Partial<SignInActions> = {}) {
  const actions = {
    sendCode: jest.fn<SignInActions["sendCode"]>(() => Promise.resolve()),
    verifyCode: jest.fn<SignInActions["verifyCode"]>(() => Promise.resolve()),
    ...overrides,
  };
  return actions;
}

async function renderScreen(actions: SignInActions) {
  await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <SignInScreen actions={actions} />
    </SafeAreaProvider>,
  );
}

describe("SignInScreen", () => {
  it("sends a code, then signs in with it", async () => {
    const user = userEvent.setup();
    const actions = fakeActions();
    await renderScreen(actions);
    await user.type(await screen.findByLabelText("Email"), "ana@example.com");
    await user.press(await screen.findByRole("button", { name: "Send code" }));
    expect(actions.sendCode).toHaveBeenCalledWith("ana@example.com");
    expect(await screen.findByText("Enter the code we sent to ana@example.com.")).toBeOnTheScreen();

    await user.type(await screen.findByLabelText("Code"), "123456");
    await user.press(await screen.findByRole("button", { name: "Sign in" }));
    expect(actions.verifyCode).toHaveBeenCalledWith("ana@example.com", "123456");
  });

  it("shows why a code could not be sent, and stays on the email step", async () => {
    const user = userEvent.setup();
    await renderScreen(
      fakeActions({ sendCode: () => Promise.reject(new VaultError("EMAIL_INVALID")) }),
    );
    await user.type(await screen.findByLabelText("Email"), "ana");
    await user.press(await screen.findByRole("button", { name: "Send code" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That doesn't look like an email address.",
    );
    expect(screen.getByLabelText("Email")).toBeOnTheScreen();
  });

  it("says when a code did not work, and can send a new one or change the email", async () => {
    const user = userEvent.setup();
    const actions = fakeActions({ verifyCode: () => Promise.reject(new VaultError("CODE_WRONG")) });
    await renderScreen(actions);
    await user.type(await screen.findByLabelText("Email"), "ana@example.com");
    await user.press(await screen.findByRole("button", { name: "Send code" }));
    await user.type(await screen.findByLabelText("Code"), "000000");
    await user.press(await screen.findByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      new VaultError("CODE_WRONG").message,
    );

    await user.press(screen.getByRole("button", { name: "Send a new code" }));
    expect(actions.sendCode).toHaveBeenCalledTimes(2);
    await user.press(await screen.findByRole("button", { name: "Use a different email" }));
    expect(await screen.findByLabelText("Email")).toBeOnTheScreen();
  });

  it("falls back to a connection message for failures that are not ours to name", async () => {
    const user = userEvent.setup();
    jest.spyOn(console, "warn").mockImplementation(() => undefined);
    await renderScreen(
      fakeActions({ sendCode: () => Promise.reject(new TypeError("Failed to fetch")) }),
    );
    await user.type(await screen.findByLabelText("Email"), "ana@example.com");
    await user.press(await screen.findByRole("button", { name: "Send code" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Couldn't reach Black Lotus/);
  });
});
