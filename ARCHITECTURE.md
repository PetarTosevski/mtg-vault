# MTG Vault: Architecture (draft)

A Magic: The Gathering collection manager and deck builder for phone, web and
desktop. Every card is a physical copy in a physical place (a deck, a binder
pocket, a bulk box), so the app answers "what do I own and where is it", and
the deck builder works from that.

Visual spec: the Claude Design canvas "Night Vault"
(https://claude.ai/artifact/EwNERZDB2mHpHYuAUrxDyP): mobile collection home,
scan, binder (page turn) and deck builder; desktop collection and deck
builder. It will be improved as we build.

## Engineering rules

Binding rules (SOLID layering, error codes, validation, the event log, UI,
testing, tooling, workflow) live in `docs/best-practices.md`, adapted from
notetaker, dualityheart and Matière Atelier.

## Status

Spec phase (started 2026-11-30). The spec is the Night Vault canvas plus the decisions below; nothing is
built yet. The conversation is logged in beads (`bd list --type decision`,
`bd list --label question`).

## Decided

| Date | Topic | Decision | By |
|---|---|---|---|
| 2026-11-30 | Repository | `PetarTosevski/mtg-vault` (created as `mtg-deckbuilder`, renamed the same day), private, default branch `master`; beads data syncs to its own private repo `PetarTosevski/mtg-vault-beads`, as in Matière, so Dolt refs never reach the app repo | user |
| 2026-11-30 | Platforms | One app for phone, web and desktop; holds the user's entire collection | user |
| 2026-11-30 | Users | Multiple users: accounts and a real backend server; all data belongs to an owner | user |
| 2026-11-30 | Server database | Postgres, not Convex: devices read a local event store, and SQL suits price history, value over time and cross-user queries | user |
| 2026-11-30 | Backend host | Supabase: Postgres, auth, row-level security, realtime, storage in one service; vendor code stays in adapters behind ports | user |
| 2026-11-30 | Sync (phase 1) | Our own event push/pull: local outbox, idempotent push to a validating Postgres function, pull by cursor with a Realtime nudge, rejected events roll back with a notice; review PowerSync before phase 2 | user |
| 2026-11-30 | Offline | Everything works offline where possible: local copy of all data the user can see, changes queue and sync later, conflicts rejected with a notice | user |
| 2026-11-30 | Offline card data | Catalog always on device; images of owned printings always cached; others fetched on demand; optional Wi-Fi download caches only the first regular paper printing per card (no promos, digital-only or alt arts); searching unowned cards shows that art | user |
| 2026-11-30 | Sharing | Built in order: (1) private collections, (2) read-only sharing of binders, decks and trade lists, (3) trades between users; data model owner-aware from day one | user |
| 2026-11-30 | Decks | Built decks hold real owned copies; list decks reference cards (may be unowned or in other decks) and show where copies are; building makes a pull list; taking apart returns cards to previous slots, unfiled or a chosen place | user (agreed) |
| 2026-11-30 | Deck formats | Format chosen first (Commander, Standard, Modern, Vintage, Oathbreaker, Pauper, …); it drives the counter (x/99 + commander slot, x/60), copy limits (singleton vs multiples) and format rules; the commander is the deck's face | user |
| 2026-11-30 | Commander checks | Red circle (illegal): non-singleton, outside colour identity unless the commander allows it. Yellow triangle (warning): banned card, illegal commander. For now only signs on the card, nothing prevented | user |
| 2026-11-30 | Deck size and copies | 60 is a minimum in Standard/Modern (62/60 is legal); basics and 'any number' cards skip copy limits; Commander may exceed its limits when the commander allows it (data on the card) | user |
| 2026-11-30 | Deck sections and faces | 15-card sideboard in 60-card formats; 'maybe' section in Commander; two commanders both shown as the face; a companion always shown as a smaller card beside it; other formats use a card the user picks; casual / no-format option; format can be changed later | user |
| 2026-11-30 | Commander size | Over 99 is red (illegal) unless a Rulebreaker commander lifts it, e.g. Whtz, the Bibliophile (no maximum deck size); Rulebreaker effects are per-card data | user |
| 2026-11-30 | Limited | Sealed and draft decks are a format: at least 40 cards, no copy limit; opened cards join the collection | user |
| 2026-11-30 | Intake | Each intake picks a destination (remembered); Unfiled is the default inbox; trades land in From Trade unless chosen; suggested destinations are a small popup the user accepts; a per-kind "always accept" setting (off by default) can apply them automatically | user |
| 2026-11-30 | Default filing rules | Rares and mythics to binders, uncommons to one bulk box, commons to another; users can set their own rules | user |
| 2026-11-30 | Scheme matching | Binders matched by colour or set scheme (e.g. 'Blue', a set name); several matches are all offered; basics and tokens to their own box; cards over 5 (\$) get a 'worth something, don't bulk' suggestion; list-deck-missing and duplicate suggestions kept | user |
| 2026-11-30 | Binder schemes | Explicit scheme per binder (prefilled from its name); matches are suggestions; multicolour: exact or Multicolour binder, else set binder, else both colour binders | user |
| 2026-11-30 | Price history | Daily snapshots only for printings someone owns, wishlists or lists for sale | user (agreed) |
| 2026-11-30 | Binder gaps | A removed card's pocket stays empty; following cards do not shift | user |
| 2026-11-30 | Card actions | Send to, Sold, Traded, Lent, Lost/damaged, Proxy, Wishlist (can be marked for a deck), Listed for sale; multi-select for batches. Wishlist is a key feature | user |
| 2026-11-30 | Wishlist | Specific printing or a rule (Cheapest, Original, Scryfall default, Most recognisable); decks show 'Missing - Wishlisted'; a scanned wishlisted card goes to its deck automatically, and the user picks when several decks want one copy (or sets it aside to Unfiled); priority per entry; shared in phase 2, matched with trade lists in phase 3; list decks work the same (other decks show 'included in <deck>'); missing cards added only via a button; optional target price | user |
| 2026-11-30 | Most recognisable printing | The artwork with the most regular paper printings (Scryfall illustration ids; ties to the older art); show its newest regular paper printing; precomputed per catalog update | user (agreed) |
| 2026-11-30 | Imports | All common formats from the start: Moxfield, Archidekt, ManaBox CSVs, plain decklists, and other common exports | user |
| 2026-11-30 | Import behaviour | Imported decks become full decks; other cards follow filing rules or land in Unfiled; re-import merges by default (setting: always new copies); unmatched rows reviewed with best guesses | user |
| 2026-11-30 | Copy fields | Set/printing (preselected by scan, editable), finish, condition, language, optional purchase price and date, flags (signed, altered, misprint, graded), note | user |
| 2026-11-30 | Export | Users can export the collection from the start (CSV, Moxfield/Archidekt formats) | user |
| 2026-11-30 | Scanning | On-device text recognition (name, set code, collector number) fuzzy-matched to the local catalog; continuous with undo; session defaults for finish/condition/language; image matching later as fallback; phone only (the app is mainly phone-based) | user (agreed) |
| 2026-11-30 | Prices | Cardmarket €, TCGplayer \$, MTGO tix via Scryfall, updated daily; default source from the phone's region setting (Europe Cardmarket, US TCGplayer); configurable bulk-warning threshold; show trend and the cheapest price matching the user's language/condition filters (cheapest via scraping marketplace listings, server-side adapter, Scryfall as fallback) | user |
| 2026-11-30 | Lent, proxy, for sale | Lent cards keep their pocket; proxies count toward deck size with an 'X proxies' warning; listed-for-sale cards stay in place with a badge and asking price | user |
| 2026-11-30 | Physical copies | Every card is a physical copy with one location: deck, binder, bulk box | user (agreed from the design) |
| 2026-11-30 | Binder tracking | Slot level (page, row, column). Users drag cards around to mirror the real binder, or let the app order it digitally when they have a scheme | user |
| 2026-11-30 | Card actions | Hover actions on each card ("Send to deck", "Sold", …) remove the copy from its binder slot at the moment it happens; recording a removal must be one tap | user |
| 2026-11-30 | History | Keep a history of every movement, sale and trade | user |
| 2026-11-30 | App stack | Expo (React Native) + TypeScript for phones, VisionCamera + on-device ML Kit text recognition, SQLite on device, EAS Build for iOS; libraries signed off before install | user |
| 2026-11-30 | Web and desktop | Expo builds everything now (phones and web; desktop uses the web build). A separate desktop-first website is planned for later; logic stays in core and shared hooks so only views are rebuilt | user |
| 2026-11-30 | Design features | Target and estimated Commander bracket (Game Changers); deck role checks from Scryfall Tagger lists fetched weekly; goldfish playtest; offline Scryfall-style search plus location keys; collection stats; 'for trade' flag and Trade pile; 'fits these decks'; Batch and Single scan, torch, xN; deck views and per-deck export; binder tabs, filter, foil marker; nav Vault / Binders / Scan / Build / Me | user (agreed) |
| 2026-11-30 | Engineering rules | Rulebook adapted from the other projects; beads for tasks and the discussion log | user |

## Proposed (not approved)

| Topic | Proposal |
|---|---|
| Card data | Scryfall bulk data (free, no key; every printing, images, Cardmarket € prices), stored on the device so search and scan matching work offline |
| Event log | The history is the source of truth: every change is an event; binder layouts, decks and totals are derived. Gives history, undo and simple sync |
| Card action UI | Desktop hover, mobile tap or long-press sheet |
| Auto-sort | Previews the new layout and lists the physical moves to make |

## Proposed layout (pnpm monorepo)

```
packages/
  protocol/          zod schemas: cards, copies, locations, events, imports
  core/              framework-free domain: event log, location model,
                     binders, decks, deck checks; ports + contract suites
  app-logic/         shared React hooks (screen logic, no views), used by
                     the Expo app now and a separate web app later
  catalog-scryfall/  CardCatalog over Scryfall bulk data
  ...                storage, recognizer, price, scraper and sync adapters
apps/
  mobile/            Expo (React Native) app: iOS, Android and the web build
  web/               later: separate desktop-first website (planned split)
docs/best-practices.md   the rulebook
```

## Open questions

Tracked as beads issues labelled `question` (`bd list --label question`).
