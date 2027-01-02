# AGENTS.md

The authoritative instructions for agents and humans in this repository.
`CLAUDE.md` points here. Only the user's explicit current instructions
override these rules.

## Project

MTG Vault: a Magic: The Gathering collection manager and deck builder for
phone, web and desktop. Every card is a physical copy in a physical place
(deck, binder pocket, bulk box). Design, decisions and the stack proposal:
`ARCHITECTURE.md`.

## Binding rules

Top rules, verbatim from `docs/best-practices.md`. The full rulebook there
(architecture/SOLID, code, errors, data, security, UI, testing, tooling and
workflow, each with its reason and enforcement) is binding too; read the
sections that apply before you change code. Keep this list identical in
`AGENTS.md` and `CLAUDE.md`.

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

## Project rules

- **Commits:** commit after every finished change (`pnpm check` green once the workspace exists), without asking, one focused commit per change (W6). The author is petar (the existing git config). Never add a `Co-Authored-By` trailer; the `commit-msg` hook rejects it (W5).
- **Pushing:** never push (git or `bd dolt push`) unless the user asks.
- These override the conservative commit default in the beads block below.
- **Task tracking:** `bd` (beads) for all tasks, `bd remember` for persistent knowledge. No markdown TODO lists.
- **Discussion log (W3):** every decision from the spec conversation is a beads `decision` issue (date, what, why, decided by the user or only proposed); every open question is an open issue labelled `question`. Keep the summary table in `ARCHITECTURE.md` in step.
- **Unspecified behaviour (W4):** never guess; ask the user. Discuss in prose and bounce ideas; no multiple-choice menus.
- **Stack:** nothing is approved yet beyond TypeScript and pnpm. The proposal lives in `ARCHITECTURE.md`; don't scaffold or add dependencies until the user approves it.

## Build & Test

```bash
pnpm install          # also points git at .beads/hooks (pre-commit lint + typecheck, commit-msg W5)
pnpm check            # format check + lint + typecheck + tests + knip: run before calling anything done
pnpm test:coverage    # with thresholds (only ever raised)
pnpm e2e              # E2E_WORKERS=1 on a busy machine; sets up the backend, then Playwright on the exported web build, 390px and 1440px
pnpm backend:setup    # once: local Convex backend in test mode (keys, secret); idempotent
pnpm backend:dev      # run it (no account, no cloud); prints test sign-in codes
pnpm --filter @mtg/mobile web     # run the Expo app in the browser
pnpm --filter @mtg/mobile start   # Expo dev server (phones via a dev build)
pnpm --filter @mtg/mobile eas build --profile preview --platform android       # the install file (production backend)
pnpm --filter @mtg/mobile eas build --profile development --platform android   # the development app, "Black Lotus (dev)"
pnpm --filter @mtg/mobile ota --message "what changed"   # JavaScript-only change to installed preview builds, no reinstall
```

Workspace: `packages/protocol` (zod schemas), `packages/core` (domain;
`@mtg/core/fakes` holds in-memory ports, `@mtg/core/testing` the contract
suites), `packages/store-sqlite` (`SqliteEventStore`; takes a `SqlDatabase`
shaped like expo-sqlite's async API, so its tests run on Node's built-in
`node:sqlite`), `packages/backend` (Convex functions, schema and sign-in; validated with the
protocol's zod schemas; client-callable functions only through `convex/lib/functions.ts`;
tests with convex-test), `packages/export-csv` (collection export formats: plain CSV, Moxfield, ManaBox; platform-free, the app saves the file through `src/save-file.web.ts`), `packages/import-cards` (reads deck lists, Moxfield/ManaBox collection CSVs, decks from Scryfall, ManaBox and Archidekt links and preconstructed products from MTGJSON, which the backend's `precons.ts` lists and `deckLinks.ts` loads; matches their cards and works out what is new; platform-free, the app picks the file through `src/pick-file.web.ts`), `packages/sync-convex` (`ConvexSyncTransport`: the client side of sync; its contract suite runs against the real backend functions through convex-test), `packages/store-tabs` (`TabSharedEventStore`: on the web one
tab owns the database and serves the other tabs, which refresh on every
append), `apps/mobile` (Expo app; one file per screen address in `app/`, screens in `src/screens`, navigation in `src/shell`; `src/composition.ts` is the composition
root for phones, `src/composition.web.ts` for the web build; goldfish is `src/screens/goldfish` over `packages/core/src/goldfish.ts` (a game is a seed and its actions, replayed; kept on the device through `src/local-store.ts` / `.web.ts`); scanning is `src/screens/scan`, whose camera (`ScanCamera.tsx`) is native only: the web build gets `ScanCamera.web.tsx`, and Jest gets `src/testing/camera-stub.tsx` in place of the camera libraries, where a test says what the camera reads). Raise `version` in `apps/mobile/app.json` with every native change (a library, permission, icon, minimum Android): over-the-air updates reach only builds of the same version. Use only expo-sqlite's async API: on the web its sync API needs
cross-origin isolation headers the Expo dev server does not send. Packages export their TypeScript sources directly (no build step);
`tsc -b` only typechecks. The app reads `EXPO_PUBLIC_CONVEX_URL` from `apps/mobile/.env.local`
(git-ignored); for development it is the local backend's URL from `packages/backend/.env.local`. Tests: Vitest for packages, Jest (`jest-expo`) for
the app, because Vitest does not run React Native.

## Definition of done

- The beads issue's acceptance criteria pass.
- `pnpm check` is green; coverage thresholds hold.
- New behaviour has tests; new ports have a contract suite.
- Loading, empty, error and accessibility states are handled.
- `ARCHITECTURE.md`, this file and `docs/best-practices.md` match what was built.

## Non-Interactive Shell Commands

**ALWAYS use non-interactive flags** with file operations to avoid hanging on confirmation prompts.

Shell commands like `cp`, `mv`, and `rm` may be aliased to include `-i` (interactive) mode on some systems, causing the agent to hang indefinitely waiting for y/n input.

**Use these forms instead:**
```bash
# Force overwrite without prompting
cp -f source dest           # NOT: cp source dest
mv -f source dest           # NOT: mv source dest
rm -f file                  # NOT: rm file

# For recursive operations
rm -rf directory            # NOT: rm -r directory
cp -rf source dest          # NOT: cp -r source dest
```

**Other commands that may prompt:**
- `scp` - use `-o BatchMode=yes` for non-interactive
- `ssh` - use `-o BatchMode=yes` to fail instead of prompting
- `apt-get` - use `-y` flag
- `brew` - use `HOMEBREW_NO_AUTO_UPDATE=1` env var

<!-- BEGIN BEADS INTEGRATION v:1 profile:minimal hash:46cd31e7 -->
## Beads Issue Tracker

This project uses **bd (beads)** for issue tracking. Run `bd prime` to see full workflow context and commands.

### Quick Reference

```bash
bd ready              # Find available work
bd show <id>          # View issue details
bd update <id> --claim  # Claim work
bd close <id>         # Complete work
```

### Rules

- Use `bd` for ALL task tracking — do NOT use TodoWrite, TaskCreate, or markdown TODO lists
- Run `bd prime` for detailed command reference and session close protocol
- Use `bd remember` for persistent knowledge — do NOT use MEMORY.md files

**Architecture in one line:** issues live in a local Dolt DB; sync uses `refs/dolt/data` on your git remote; `.beads/issues.jsonl` is a passive export. See https://github.com/gastownhall/beads/blob/main/docs/core-concepts/sync-concepts.md for details and anti-patterns.

## Agent Context Profiles

The managed Beads block is task-tracking guidance, not permission to override repository, user, or orchestrator instructions.

- **Conservative (default)**: Use `bd` for task tracking. Do not run git commits, git pushes, or Dolt remote sync unless explicitly asked. At handoff, report changed files, validation, and suggested next commands.
- **Minimal**: Keep tool instruction files as pointers to `bd prime`; use the same conservative git policy unless active instructions say otherwise.
- **Team-maintainer**: Only when the repository explicitly opts in, agents may close beads, run quality gates, commit, and push as part of session close. A current "do not commit" or "do not push" instruction still wins.

## Session Completion

This protocol applies when ending a Beads implementation workflow. It is subordinate to explicit user, repository, and orchestrator instructions.

1. **File issues for remaining work** - Create beads for anything that needs follow-up
2. **Run quality gates** (if code changed) - Tests, linters, builds
3. **Update issue status** - Close finished work, update in-progress items
4. **Handle git/sync by active profile**:
   ```bash
   # Conservative/minimal/default: report status and proposed commands; wait for approval.
   git status

   # Team-maintainer opt-in only, unless current instructions forbid it:
   git pull --rebase
   bd dolt push
   git push
   git status
   ```
5. **Hand off** - Summarize changes, validation, issue status, and any blocked sync/commit/push step

**Critical rules:**
- Explicit user or orchestrator instructions override this Beads block.
- Do not commit or push without clear authority from the active profile or the current user request.
- If a required sync or push is blocked, stop and report the exact command and error.
<!-- END BEADS INTEGRATION -->

<!-- BEGIN BEADS CODEX SETUP: generated by bd setup codex -->
## Beads Issue Tracker

Use Beads (`bd`) for durable task tracking in repositories that include it. Use the `beads` skill at `.agents/skills/beads/SKILL.md` (project install) or `~/.agents/skills/beads/SKILL.md` (global install) for Beads workflow guidance, then use the `bd` CLI for issue operations.

### Quick Reference

```bash
bd ready                # Find available work
bd show <id>            # View issue details
bd update <id> --claim  # Claim work
bd close <id>           # Complete work
bd prime                # Refresh Beads context
```

### Rules

- Use `bd` for all task tracking; do not create markdown TODO lists.
- Run `bd prime` when Beads context is missing or stale. Codex 0.129.0+ can load Beads context automatically through native hooks; use `/hooks` to inspect or toggle them.
- Keep persistent project memory in Beads via `bd remember`; do not create ad hoc memory files.

**Architecture in one line:** issues live in a local Dolt DB; sync uses `refs/dolt/data` on your git remote; `.beads/issues.jsonl` is a passive export. See https://github.com/gastownhall/beads/blob/main/docs/core-concepts/sync-concepts.md for details and anti-patterns.
<!-- END BEADS CODEX SETUP -->
