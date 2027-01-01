import { isVaultError } from "@mtg/core";
import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { SignInActions } from "../auth/sign-in-actions.ts";
import { colors, fonts } from "../theme.ts";

/** Shown for failures that are not ours to name (offline, server away); the details go to the console. */
const UNREACHABLE = "Couldn't reach Black Lotus. Check your connection and try again.";

/**
 * Sign in (and sign up: a new address gets an account) with an emailed code.
 * Not on the Night Vault canvas yet; built in its visual language.
 */
export function SignInScreen({ actions }: { actions: SignInActions }) {
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function attempt(work: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      if (isVaultError(e)) setError(e.message);
      else {
        console.warn(e);
        setError(UNREACHABLE);
      }
    } finally {
      setBusy(false);
    }
  }

  const sendCode = () =>
    attempt(async () => {
      await actions.sendCode(email);
      setCode("");
      setStep("code");
    });

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.panel}>
        <Text role="heading" aria-level={1} style={styles.title}>
          Black Lotus
        </Text>
        {step === "email" ? (
          <>
            <Text style={styles.body}>Sign in with your email. We'll send you a code.</Text>
            <TextInput
              accessibilityLabel="Email"
              placeholder="you@example.com"
              placeholderTextColor={colors.muted}
              value={email}
              onChangeText={setEmail}
              onSubmitEditing={() => void sendCode()}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              inputMode="email"
              style={styles.input}
            />
            <Button label="Send code" busy={busy} onPress={() => void sendCode()} />
          </>
        ) : (
          <>
            <Text style={styles.body}>Enter the code we sent to {email.trim()}.</Text>
            <TextInput
              accessibilityLabel="Code"
              placeholder="123456"
              placeholderTextColor={colors.muted}
              value={code}
              onChangeText={setCode}
              onSubmitEditing={() => void attempt(() => actions.verifyCode(email, code))}
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              keyboardType="number-pad"
              inputMode="numeric"
              maxLength={6}
              style={[styles.input, styles.code]}
            />
            <Button
              label="Sign in"
              busy={busy}
              onPress={() => void attempt(() => actions.verifyCode(email, code))}
            />
            <View style={styles.links}>
              <LinkButton label="Send a new code" disabled={busy} onPress={() => void sendCode()} />
              <LinkButton
                label="Use a different email"
                disabled={busy}
                onPress={() => {
                  setError(null);
                  setStep("email");
                }}
              />
            </View>
          </>
        )}
        {error ? (
          <Text role="alert" style={styles.error}>
            {error}
          </Text>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

function Button({ label, busy, onPress }: { label: string; busy: boolean; onPress: () => void }) {
  return (
    <Pressable
      role="button"
      accessibilityState={{ disabled: busy, busy }}
      disabled={busy}
      onPress={onPress}
      style={[styles.button, busy && styles.dimmed]}
    >
      <Text style={styles.buttonText}>{busy ? "One moment…" : label}</Text>
    </Pressable>
  );
}

function LinkButton(props: { label: string; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable
      role="button"
      accessibilityState={{ disabled: props.disabled }}
      disabled={props.disabled}
      onPress={props.onPress}
      style={styles.link}
    >
      <Text style={styles.linkText}>{props.label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.ground, justifyContent: "center", padding: 20 },
  panel: { width: "100%", maxWidth: 420, alignSelf: "center", gap: 14 },
  title: { fontFamily: fonts.display, fontSize: 30, letterSpacing: -0.3, color: colors.text },
  body: { fontFamily: fonts.body, fontSize: 14, color: colors.muted },
  input: {
    height: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.text,
    fontFamily: fonts.body,
    fontSize: 14,
  },
  code: { fontSize: 20, letterSpacing: 6 },
  button: {
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  dimmed: { opacity: 0.6 },
  buttonText: { fontFamily: fonts.bodySemibold, color: colors.onAccent, fontSize: 14 },
  links: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 8 },
  link: { minHeight: 44, justifyContent: "center" },
  linkText: { fontFamily: fonts.bodyMedium, color: colors.accent, fontSize: 14 },
  error: { fontFamily: fonts.body, color: colors.danger, fontSize: 13 },
});
