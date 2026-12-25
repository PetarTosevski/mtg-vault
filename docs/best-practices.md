# Best practices (binding)

Adapted on 2026-11-30 from the rulebooks of the user's other projects:
notetaker (`notetaker-app/docs/best-practices.md`, itself adapted from the
two below), dualityheart (`daggerheart-campaign-manager/docs/best-practices.md`,
`AGENTS.md`, `docs/workflow.md`) and Matière Atelier (`CLAUDE.md`). Their
Convex-, Next.js-, Electron- and storefront-specific rules are left out. What
remains is written for a TypeScript monorepo with one web app that ships to
the browser, phones and desktop. Rules that name a library or tool are
provisional until the stack is approved (`ARCHITECTURE.md`, "Proposed");
the principle behind each one binds already.

Each rule gives the rule, then **Why** and **Enforced by**. Where a tool does
not enforce a rule yet, review does, and the rule says so.

## Top rules (copied into AGENTS.md and CLAUDE.md)

1. Layers point one way: `packages/protocol` (zod only) ← `packages/core` (framework-free domain) ← adapters (`packages/*`) ← hosts (`apps/*`). Core never imports React, React Native, Expo, the DOM, Node APIs or a database driver.
2. Core depends on small ports (`CardCatalog`, `EventStore`, `Clock`, `IdGenerator`, later `PriceSource`, `CardRecognizer`, `SyncTransport`), passed in by a composition root. No `Date.now()`, `Math.random()` or global singletons in core.
3. New card sources, storage backends, platforms and recognizers are added as new modules implementing a port, never by adding a `switch` or `if (platform === ...)` to core.
4. Every implementation of a port passes that port's contract suite. One suite per port, shared by all implementations.
5. Expected failures throw `VaultError` with a code from `packages/core/src/errors.ts` (one `as const` object per domain). Programming errors are never wrapped. Tests and UI check the code, never the message text.
6. Validate every input that crosses a boundary with the zod schemas in `packages/protocol`: card data from Scryfall, imported lists and CSVs, sync payloads, data read from storage, responses from the server and price scrapers.
7. Persisted data (events, settings, cached card data) carries `schemaVersion`; readers dispatch on it. Change a shape by widen → migrate → narrow.
8. The collection is an append-only event log. Where every copy is, binder layouts, deck contents and totals are derived from it. Corrections and undo are new events, never silent edits.
9. Every owned copy is in exactly one place at a time (a deck, a binder slot, a bulk box, unfiled) until it leaves the collection (sold, traded, lost). A move is one event; no copy is ever in two places or silently gone.
10. Identify cards by Scryfall ids (printing id for a copy, oracle id for "the same card"), never by name. Money is integer minor units plus an ISO currency code, never floats; prices are snapshots with source and date.
11. Commands send intents (move copy X to slot Y), never a client-computed snapshot of a whole binder or deck. Applying an event is idempotent: replaying or syncing it twice never duplicates a copy.
12. Strict TypeScript plus the typed lint rules (`no-floating-promises`, `no-misused-promises`, `switch-exhaustiveness-check`). Lint and typecheck errors block a change.
13. Run `pnpm check` (lint, typecheck, tests) before calling any task done; coverage thresholds are only raised.
14. Dependencies: pinned exact versions published ≥ 2 weeks ago (`minimumReleaseAge`); ask before adding a dependency, service or framework.
15. Work in tracer bullets tracked in beads: each issue is a thin end-to-end slice with acceptance criteria, and it is done only when they pass. Never guess product behaviour the user has not specified: ask.

---

## A. Architecture (SOLID)

**A1. Layers point one way: `protocol` ← `core` ← adapters ← hosts.** `protocol` imports only zod; `core` imports only `protocol` and platform-neutral code; adapters (`catalog-scryfall`, storage, recognizer) implement core's ports; hosts (`apps/mobile`, the Expo app that also builds the web version; later a separate `apps/web`) compose them.
Why: the domain must run in the browser, inside the mobile and desktop shells, in tests and later on a sync server without dragging any of them along. Same rule as notetaker A1 and dualityheart "domain code must not import React/Next". · Enforced by: `no-restricted-imports` blocks in `eslint.config.mjs` (once scaffolded).

**A2. Single responsibility per module.** The collection model applies events and answers "where is this copy". It does not fetch card data, price cards, render binders or sync; those depend on it or subscribe to its events.
Why: each part can be replaced or tested alone, and files stay small. · Enforced by: review; logic files stay under 800 lines (dualityheart CH9).

**A3. Dependency inversion through small ports.** Core receives its collaborators (`CardCatalog`, `EventStore`, `Clock`, `IdGenerator`, …) as constructor arguments. Only a composition root (the app's bootstrap, a test) creates real ones.
Why: deterministic tests and swappable backends (local storage today, a sync server later; Scryfall today, another price source later). · Enforced by: `no-restricted-properties` on `Date.now` and `Math.random` in core + review.

**A4. Substitutable implementations (Liskov): every implementation of a port passes that port's contract suite** (exported from `@mtg/core/testing`).
Why: the in-memory event store used in tests and the on-device store must behave identically; the contract suite defines "identically". · Enforced by: each implementation's test file calls the port's `describe…Contract`.

**A5. Open for extension.** Card sources, price sources, storage backends, recognizers, import formats (Moxfield, Archidekt, ManaBox, CSV) and platforms register as modules. Core never branches on a source, format or platform id.
Why: adding "import from Moxfield" or "Android camera" must not touch, or risk breaking, the collection model. · Enforced by: review.

**A6. Interface segregation: ports stay minimal.** A screen that only shows a binder reads a binder projection; it does not get the whole event store.
Why: fat interfaces force stub code and couple consumers to things they don't use. · Enforced by: review.

**A7. One source of truth per rule or constant** (Matière's "all price display goes through `getPriceView`"; dualityheart CH5/CH7). Deck legality and bracket checks, colour identity, location rules, binder geometry and error codes are defined once and imported.
Why: duplicated rules drift. · Enforced by: review.

## C. Code

**C1. Strict TypeScript: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitReturns`, `noImplicitOverride`, `noFallthroughCasesInSwitch`.**
Why: indexing and optional fields are where `undefined` bugs come from. One exception: code that imports Convex's generated API (`packages/backend`, `packages/sync-convex`, `apps/mobile`) leaves out `exactOptionalPropertyTypes`, because those types do not compile under it and TypeScript checks the imported backend sources with the importer's settings. `packages/protocol`, `packages/core` and the store packages keep it. · Enforced by: `tsconfig.base.json` (and `packages/backend/tsconfig.json`) + `pnpm typecheck`.

**C2. Typed lint: `no-floating-promises`, `no-misused-promises`, `switch-exhaustiveness-check`, `no-unnecessary-type-assertion`, `consistent-type-imports`.**
Why: these caught real bugs in all three other projects. · Enforced by: `eslint.config.mjs`.

**C3. No `any`, and no `as` casts on external data: parse it with a zod schema instead.**
Why: an unchecked cast lets a malformed Scryfall record or import file reach domain code. · Enforced by: `@typescript-eslint/recommended-type-checked` + review.

**C4. Domain code is deterministic: time from `Clock`, ids from `IdGenerator`, no hidden globals.**
Why: replayable event logs and reproducible tests. · Enforced by: lint + review.

**C5. Await every promise; a failing subscriber (price refresh, sync) never corrupts or blocks the collection.**
Why: a network hiccup must not lose a scanned batch. · Enforced by: `no-floating-promises` + tests.

**C6. Store canonical values, derive display** (dualityheart data rule): Scryfall ids, slot coordinates, condition and finish as enum codes, money in minor units. Card names, "Rares binder p.2", "€1.9k" and mana symbols are formatted at the edge.
Why: display formats and translations change; stored data shouldn't have to. · Enforced by: review.

## E. Errors

**E1. Expected failures throw `VaultError(code)`. Codes live in `packages/core/src/errors.ts`, one `as const satisfies Record<string, string>` object per domain, code → default message.**
Why: codes are the contract between domain and UI; messages are copy and may change (dualityheart CF13/TE1, notetaker E1). · Enforced by: typecheck (`VaultErrorCode` union) + review.

**E2. Wrap only known, expected failures** (slot occupied, copy not found, card unknown to the catalog). **Let `TypeError`s and broken invariants throw as bugs.**
Why: a bug shown as "Something went wrong" is a bug nobody fixes (dualityheart CF14). · Enforced by: review.

**E3. Tests assert the error code, never message text.** · Enforced by: review.

## D. Data

**D1. Validate at every boundary with the protocol's zod schemas** (Matière: "Validate every input on the server with Zod"). · Enforced by: review; adapters parse before returning.

**D2. Every persisted document and event carries `schemaVersion`; readers dispatch on it; shapes change by widen → migrate → narrow** (dualityheart CD3/CD4). · Enforced by: review + a migration test per version bump.

**D3. The event log is append-only.** Moves, sales, trades, corrections and undo are new events (dualityheart "prefer compensating events over silent history edits", notetaker D3). History never silently disappears. · Enforced by: the `EventStore` contract suite.

**D4. Derived state is a projection.** Binder layouts, deck lists, "you own 6 · 4 in decks", totals and value are computed from events (with snapshots for speed). A cached total changes only through the same events that change its source (dualityheart "cached totals change in the same mutation as their history record"). · Enforced by: tests that rebuild projections from the log and compare.

**D5. Location invariant:** applying an event never leaves a copy in two places, never drops one, and never puts two copies in one binder pocket side. Violations are `VaultError`s, raised before anything is written. · Enforced by: property-style tests over random event sequences.

**D6. Card identity:** Scryfall printing id for a physical copy, oracle id to match "the same card" across printings (deck lists, wishlist, "you own 6"). Names are display only. · Enforced by: protocol schemas.

**D7. Money (Matière rule):** integer minor units plus an ISO 4217 code; never floats. Prices are snapshots `{ amount, currency, source, at }`; sold and traded events keep the price they happened at. · Enforced by: `Money` schema + review.

**D8. Retention is explicit.** Every cache that only grows (card data versions, images, price history, sync outbox) has a cleanup rule. The event log is kept forever. · Enforced by: tests in the storage tracer.

## S. Security, privacy and third-party data

**S1. Secrets and sync tokens stay out of logs, events and storage** that other code can read; on phones they live in the platform keychain (Expo SecureStore). · Enforced by: review.

**S2. Tokens we issue (device pairing, sync) are stored as SHA-256 hashes, are scoped and revocable** (Matière reset links, notetaker S2). · Enforced by: review + tests.

**S3. Follow the Scryfall API guidelines:** use bulk data for the catalog instead of per-card requests, keep request rates within their limits, send a descriptive `User-Agent`, cache card data, and never crop or hide the artist and copyright lines on card images. · Enforced by: the Scryfall adapter's tests + review.

**S4. Card art and text come from Scryfall at runtime and are never committed to the repository.** · Enforced by: review.

## U. UI

**U1. The Claude Design canvas ("Night Vault", linked from `ARCHITECTURE.md`) is the visual spec.** Don't redesign screens that aren't part of the current issue. · Enforced by: review.

**U2. Accessible as built:** real `<button>`, `<a>`, `<input>` + `<label>`; 44 px touch targets; AA contrast; visible focus; no nested interactive controls (dualityheart CL13); colours that must be told apart (mana colours, owned vs missing) also differ in text or lightness. · Enforced by: `jsx-a11y` + axe in e2e (`apps/mobile/e2e/accessibility.spec.ts`: WCAG 2.2 A/AA, violations and undecided results both fail).

**U3. Respect `prefers-reduced-motion`** (the binder page turn falls back to an instant change). Clear timers on unmount; move focus with refs, not timers (dualityheart CL14). · Enforced by: review.

**U4. Every hover action has a touch equivalent** (tap or long-press sheet), and every drag has a keyboard and button alternative (Matière's ← / → reordering). · Enforced by: review + e2e at phone width.

**U5. Never fire commands from effects; never copy props into state in effects; key subtrees on identity, never on live content** (dualityheart CL6/CL7). · Enforced by: `react-hooks` lint + review.

**U6. Error boundaries around every data-driven panel, a shared loading state with `role="status"`, and a designed empty state for every list** (dualityheart CL1/CL2, Matière empty states). · Enforced by: review + tests.

**U7. Stable ids as list keys, never indexes.** · Enforced by: review.

## Q. Testing

**Q1. Unit-test pure logic and every zod schema** (dualityheart TE12). · Enforced by: review.

**Q2. One contract suite per port, run by every implementation** (A4).

**Q3. Use fakes at the ports (in-memory `EventStore`, fixture `CardCatalog`, `ManualClock`, `SequentialIds`), never time-based sleeps or the real network in unit tests.** Card fixtures are small, hand-picked Scryfall records committed as test data. · Enforced by: review.

**Q4. Every event produced in tests is parsed with the protocol schema**, so the domain can't drift from the contract. · Enforced by: tests.

**Q5. Regression-test lost updates and double taps:** two intents from one stale view, and the same command applied twice (dualityheart CL3/CL4). · Enforced by: review.

**Q6. Coverage thresholds on `packages/*/src` (`pnpm test:coverage`), only ever raised** (dualityheart TE14). · Enforced by: `vitest.config.ts` thresholds.

**Q8. Vitest for packages, Jest (`jest-expo` + React Native Testing Library) for the app**, because Vitest does not run React Native. App tests import from `@jest/globals` and find elements by role and label, as in Q7.

**Q7. Playwright e2e for critical flows at phone and desktop widths, with role/label locators, web-first assertions and no `waitForTimeout`** (dualityheart TE10). Specs live in `apps/mobile/e2e/` and run with `pnpm e2e` against the exported web build (`expo export` + `scripts/serve-web.mjs`, which serves deep links as Vercel does), never the dev server. · Enforced by: `eslint-plugin-playwright` on `apps/mobile/e2e/` (`no-wait-for-timeout`, `no-raw-locators`, `prefer-web-first-assertions` as errors).

## T. Tooling and dependencies

**T1. `pnpm check` = lint + typecheck + tests, green before any task is called done** (all three projects). · Enforced by: definition of done; the pre-commit hook (`scripts/pre-commit.sh`, installed by `pnpm install`) runs ESLint on staged files and the typecheck. Skip once with `git commit --no-verify`.

**T2. New lint rules land as warnings and become errors once clean** (dualityheart CH4).

**T3. Exact versions, ≥ 2 weeks old** (`minimumReleaseAge: 20160` in `pnpm-workspace.yaml`); pick an older version rather than adding an exclusion. Ask before adding any dependency, service or framework (all three projects). · Enforced by: pnpm config + review.

**T4. `knip` stays clean: no unused files, exports or dependencies** (dualityheart CH8). · Enforced by: knip in CI (once scaffolded).

**T5. `AGENTS.md` is the authoritative agent file; `CLAUDE.md` repeats its binding rules and points to it** (dualityheart CH10, notetaker T4). Update docs when commands, structure or decisions change (Matière). · Enforced by: review.

## W. Workflow

**W1. Tracer bullets:** each beads issue is a thin slice that works end to end, with acceptance criteria in its description, and it is closed only when they pass (dualityheart `docs/workflow.md`). Parallel agent work uses git worktrees with exclusive file ownership per issue.

**W2. Stay inside the current issue.** Ask before building features outside it (Matière "stay inside the current phase"; dualityheart "task boundary rule").

**W3. Discussions and decisions are logged in beads.** Every product or architecture decision is a `decision` issue with the date, what was decided, why, and who decided (user or proposal); open questions are open issues labelled `question`. `ARCHITECTURE.md` keeps the dated summary table (Matière "Decided" list, notetaker W3).
Why: the spec is being built in conversation; without a record, decisions get re-litigated or silently lost. · Enforced by: review.

**W4. Never guess unspecified behaviour.** Before designing a mechanic the user has not specified, ask how it should work (dualityheart "Unspecified mechanics"). Discuss it in prose and bounce ideas; don't present multiple-choice menus (user preference, 2026-11-30).

**W5. Commits are authored by petar (the existing git config) and never carry a `Co-Authored-By` trailer** (same rule as dualityheart, Matière and notetaker).
Why: one rule across all the user's repos; Vercel Hobby blocks commits with a co-author it can't match to the account. · Enforced by: `.beads/hooks/commit-msg` → `scripts/commit-msg.sh` rejects the commit.

**W6. Commit after every finished change, without asking** (Matière and notetaker standing rule). A change is finished when `pnpm check` is green (once the workspace exists). One focused commit per change; pushing (git or `bd dolt push`) still needs the user's go-ahead.
Why: small commits are easy to review and revert, and work is never left uncommitted between sessions. · Enforced by: review.
