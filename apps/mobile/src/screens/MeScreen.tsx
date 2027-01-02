import { PriceMarket } from "@mtg/protocol";
import { useState } from "react";
import { StyleSheet, Text } from "react-native";
import { useAccount } from "../account-context.tsx";
import { ScreenHeader } from "../shell/ScreenHeader.tsx";
import { colors, fonts } from "../theme.ts";
import { ExportPanel } from "./ExportPanel.tsx";
import { UsernameForm } from "./UsernameForm.tsx";
import { MARKET_NAMES, usePriceSource } from "../use-worth.ts";
import { useVault } from "../vault-context.tsx";
import { Button, Muted, Panel, Row } from "./places/ui.tsx";

export function MeScreen() {
  return (
    <>
      <ScreenHeader title="Me" />
      <UsernameChoice />
      <PriceSourceChoice />
      <ExportPanel />
      <SignOut />
    </>
  );
}

/** The account's username, and a way to change it (decision mtg-i1y.120). */
function UsernameChoice() {
  const account = useAccount();
  const [changing, setChanging] = useState(false);
  return (
    <Panel>
      {changing ? (
        <UsernameForm
          current={account.username}
          onSave={async (username) => {
            await account.setUsername(username);
            setChanging(false);
          }}
          onCancel={() => setChanging(false)}
        />
      ) : (
        <Row>
          <Muted>{`Username: ${account.username ?? "none yet"}`}</Muted>
          <Button label="Change" name="Change your username" onPress={() => setChanging(true)} />
        </Row>
      )}
    </Panel>
  );
}

/** Which market's prices the app shows and values cards by, on every device (tracer V1, mtg-i1y.106). */
function PriceSourceChoice() {
  const { run } = useVault();
  const source = usePriceSource();
  return (
    <Panel>
      <Muted>{`Prices from: ${MARKET_NAMES[source]}`}</Muted>
      <Row>
        {PriceMarket.options.map((market) => (
          <Button
            key={market}
            label={market === "cardmarket" ? "Cardmarket (€)" : "TCGplayer ($)"}
            name={`Prices from ${MARKET_NAMES[market]}`}
            selected={market === source}
            onPress={() => void run((v) => v.choosePriceSource(market))}
          />
        ))}
      </Row>
    </Panel>
  );
}

/**
 * Sign out (decision mtg-i1y.67). Unsent changes are tried first; if some
 * still cannot go up, it asks before erasing them with the rest of this
 * device's copy.
 */
function SignOut() {
  const account = useAccount();
  const [state, setState] = useState<
    { kind: "idle" | "busy" } | { kind: "confirm"; pending: number }
  >({ kind: "idle" });

  async function start() {
    setState({ kind: "busy" });
    const pending = await account.pendingChanges().catch(() => 0);
    if (pending > 0) setState({ kind: "confirm", pending });
    else await account.signOut();
  }

  if (state.kind === "confirm") {
    const changes = state.pending === 1 ? "1 change" : `${state.pending} changes`;
    return (
      <Panel>
        <Text role="alert" style={styles.text}>
          {changes} on this device haven't reached your account yet. Signing out now erases them.
          Stay signed in and connect to the internet, and they'll send on their own.
        </Text>
        <Row>
          <Button label="Stay signed in" onPress={() => setState({ kind: "idle" })} />
          <Button label="Sign out anyway" kind="danger" onPress={() => void account.signOut()} />
        </Row>
      </Panel>
    );
  }
  return (
    <Row>
      <Button
        label={state.kind === "busy" ? "Signing out…" : "Sign out"}
        disabled={state.kind === "busy"}
        onPress={() => void start()}
      />
    </Row>
  );
}

const styles = StyleSheet.create({
  text: { fontFamily: fonts.body, color: colors.text, fontSize: 14 },
});
