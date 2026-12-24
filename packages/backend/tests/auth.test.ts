/**
 * Sign-in by emailed code and the test-only sign-in, through the real Convex
 * Auth `signIn` action. Resend is a stubbed `fetch`. Checks error codes, never
 * message text (rule 5).
 */
import { ConvexError } from "convex/values";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../convex/_generated/api";
import { makeTest, type TestBackend } from "./setup";

type SignInResult = { started?: boolean; tokens?: { token: string; refreshToken: string } | null };

/** An RSA key in the PEM form Convex Auth reads from JWT_PRIVATE_KEY (WebCrypto, no Node types). */
async function rsaPrivateKeyPem(): Promise<string> {
  const pair = await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  );
  const der = new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey));
  const base64 = btoa(String.fromCharCode(...der)).replace(/(.{64})/g, "$1\n");
  return `-----BEGIN PRIVATE KEY-----\n${base64}\n-----END PRIVATE KEY-----`;
}

const saved: Record<string, string | undefined> = {};
function setEnv(vars: Record<string, string | undefined>) {
  for (const [name, value] of Object.entries(vars)) {
    if (!(name in saved)) saved[name] = process.env[name];
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
}

let privateKey = "";
beforeAll(async () => {
  privateKey = await rsaPrivateKeyPem();
});
beforeEach(() =>
  setEnv({
    JWT_PRIVATE_KEY: privateKey,
    CONVEX_SITE_URL: "https://backend.example.test",
    SITE_URL: "https://app.example.test",
    CONVEX_CLOUD_URL: "https://happy-otter-123.convex.cloud",
    AUTH_RESEND_KEY: "re_test_key",
    MAIL_FROM: "MTG Vault <signin@example.test>",
    TEST_SIGN_IN_SECRET: undefined,
  }),
);
afterEach(() => {
  for (const [name, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  vi.unstubAllGlobals();
});

const errorCode = (e: unknown) =>
  e instanceof ConvexError ? (e.data as { code?: string }).code : undefined;

/** Stubs Resend: every "sent" email is recorded with the code it carries. */
function stubResend(status = 200, answer = "{}") {
  const sent: { to: string; code: string }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init: { body: string }) => {
      if (!url.startsWith("https://api.resend.com/")) throw new Error(`unexpected fetch ${url}`);
      const body = JSON.parse(init.body) as { to: string[]; text: string };
      sent.push({ to: body.to[0]!, code: /(\d{6})/.exec(body.text)![1]! });
      return Promise.resolve(new Response(answer, { status }));
    }),
  );
  return sent;
}

const startCode = (t: TestBackend, email: string) =>
  t.action(api.auth.signIn, { provider: "email-code", params: { email } }) as Promise<SignInResult>;
const finishCode = (t: TestBackend, email: string, code: string) =>
  t.action(api.auth.signIn, {
    provider: "email-code",
    params: { email, code },
  }) as Promise<SignInResult>;

describe("sign-in by emailed code", () => {
  it("emails a six-digit code and signs in with it", async () => {
    const t = makeTest();
    const sent = stubResend();
    expect(await startCode(t, "ana@example.com")).toMatchObject({ started: true });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: "ana@example.com" });
    const result = await finishCode(t, "ana@example.com", sent[0]!.code);
    expect(result.tokens?.token).toEqual(expect.any(String));
  });

  it("does not sign in with a wrong code", async () => {
    const t = makeTest();
    const sent = stubResend();
    await startCode(t, "ana@example.com");
    const wrong = sent[0]!.code === "000000" ? "111111" : "000000";
    const result = await finishCode(t, "ana@example.com", wrong).catch(() => null);
    expect(result?.tokens ?? null).toBeNull();
  });

  it("stops guessing: after ten wrong codes even the right one is refused (GHSA-jrf4-9rqv-jq54)", async () => {
    const t = makeTest();
    const sent = stubResend();
    await startCode(t, "ana@example.com");
    const { code } = sent[0]!;
    for (let n = 0; n < 10; n++) {
      const guess = String((Number(code) + n + 1) % 1_000_000).padStart(6, "0");
      const result = await finishCode(t, "ana@example.com", guess).catch(() => null);
      expect(result?.tokens ?? null).toBeNull();
    }
    const right = await finishCode(t, "ana@example.com", code).catch(() => null);
    expect(right?.tokens ?? null).toBeNull();
  });

  it("only accepts a code together with the address it was sent to", async () => {
    const t = makeTest();
    const sent = stubResend();
    await startCode(t, "ana@example.com");
    const { code } = sent[0]!;
    for (const params of [
      { code },
      { code, email: "bo@example.com" },
      { code, phone: "+3891234567" },
    ]) {
      const signingIn = t.action(api.auth.signIn, {
        provider: "email-code",
        params,
      }) as Promise<SignInResult>;
      const result = await signingIn.catch(() => null);
      expect(result?.tokens ?? null).toBeNull();
    }
    expect((await finishCode(t, "ana@example.com", code)).tokens).toBeTruthy();
  });

  it("sends at most five codes per address per hour", async () => {
    const t = makeTest();
    stubResend();
    for (let n = 0; n < 5; n++) await startCode(t, "ana@example.com");
    await expect(startCode(t, "ana@example.com")).rejects.toSatisfy(
      (e) => errorCode(e) === "RATE_LIMITED",
    );
    await expect(startCode(t, "bo@example.com")).resolves.toMatchObject({ started: true });
  });

  it("only accepts an address already trimmed and lowercased, so one person has one account", async () => {
    const t = makeTest();
    const sent = stubResend();
    for (const email of ["Ana@Example.com", " ana@example.com", "not-an-email"]) {
      await expect(startCode(t, email)).rejects.toSatisfy((e) => errorCode(e) === "EMAIL_INVALID");
    }
    expect(sent).toEqual([]);
  });

  it("logs Resend's reason when it refuses an email (a bug or bad setup, not an expected failure)", async () => {
    const t = makeTest();
    stubResend(422, JSON.stringify({ statusCode: 422, message: "Invalid `from` field." }));
    await expect(startCode(t, "ana@example.com")).rejects.toThrow(
      /Resend answered 422: Invalid `from` field\./,
    );
  });

  it("refuses to start when email sending is not configured", async () => {
    const t = makeTest();
    setEnv({ AUTH_RESEND_KEY: undefined });
    await expect(startCode(t, "ana@example.com")).rejects.toSatisfy(
      (e) => errorCode(e) === "EMAIL_NOT_CONFIGURED",
    );
  });
});

describe("test mode (local backend + secret only)", () => {
  const testSignIn = (t: TestBackend, secret: string) =>
    t.action(api.auth.signIn, {
      provider: "test",
      params: { email: "tester@example.test", secret },
    }) as Promise<SignInResult>;
  const readCode = async (t: TestBackend, email: string, secret: string) => {
    const res = await t.fetch(`/test/code?email=${encodeURIComponent(email)}&secret=${secret}`);
    return res.status === 200 ? ((await res.json()) as { code: string }).code : res.status;
  };

  it("is off on a cloud deployment, even with the secret set", async () => {
    const t = makeTest();
    setEnv({ TEST_SIGN_IN_SECRET: "s3cret" });
    expect((await testSignIn(t, "s3cret")).tokens ?? null).toBeNull();
    expect(await readCode(t, "ana@example.com", "s3cret")).toBe(404);
  });

  it("on a local backend: stores codes instead of emailing, and signs testers in", async () => {
    const t = makeTest();
    setEnv({ CONVEX_CLOUD_URL: "http://127.0.0.1:3210", TEST_SIGN_IN_SECRET: "s3cret" });
    const sent = stubResend();
    await startCode(t, "ana@example.com");
    expect(sent).toEqual([]);
    expect(await readCode(t, "ana@example.com", "wrong")).toBe(404);
    const code = await readCode(t, "ana@example.com", "s3cret");
    expect(code).toMatch(/^\d{6}$/);
    expect((await finishCode(t, "ana@example.com", String(code))).tokens?.token).toEqual(
      expect.any(String),
    );

    expect((await testSignIn(t, "wrong")).tokens ?? null).toBeNull();
    expect((await testSignIn(t, "s3cret")).tokens?.token).toEqual(expect.any(String));
  });
});
