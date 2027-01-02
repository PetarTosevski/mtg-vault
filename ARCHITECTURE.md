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

The spec is the Night Vault canvas plus the decisions below (spec conversation started 2026-11-30).
Phase 1 (private collections) is being built in tracer bullets under the beads epic `mtg-e3t`, and
the web build is live at vault.dualityheart.com; the Android app and scanning are built but
not yet tried on a phone; phases 2 and 3 are not started. The conversation is logged in beads (`bd list --type decision`,
`bd list --label question`).

## Decided

| Date | Topic | Decision | By |
|---|---|---|---|
| 2026-11-30 | Repository | `PetarTosevski/mtg-vault` (created as `mtg-deckbuilder`, renamed the same day), private, default branch `master`; beads data syncs to its own private repo `PetarTosevski/mtg-vault-beads`, as in Matière, so Dolt refs never reach the app repo | user |
| 2026-11-30 | Platforms | One app for phone, web and desktop; holds the user's entire collection | user |
| 2026-11-30 | Users | Multiple users: accounts and a real backend server; all data belongs to an owner | user |
| 2026-11-30 → 2026-12-03 | Server database | ~~Postgres, not Convex~~ superseded by Backend (2026-12-03) | user |
| 2026-11-30 → 2026-12-03 | Backend host | ~~Supabase~~ superseded by Backend (2026-12-03) | user |
| 2026-11-30 | Sync (phase 1) | Our own event push/pull: local outbox, idempotent push to a validating server function, pull by cursor with a live nudge, rejected events roll back with a notice; review sync engines before phase 2 (server function and nudge now on Convex, 2026-12-03) | user |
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
| 2026-12-02 | Several web tabs | All open tabs work and see each other's changes live: one tab owns the device database (Web Locks), the others go through it (BroadcastChannel) | user |
| 2026-12-03 | Sign-in | Email with a one-time code; Google and Apple later | user |
| 2026-12-03 | Accounts required | Signing in is required before adding cards; after that the app works offline and syncs later | user |
| 2026-12-03 | Signing out | Removes that account's collection from the device, warning first if changes are unsynced; the local database is kept per account | user |
| 2026-12-03 | Backend | Convex: accounts, sign-in and each account's event log; devices keep a full synced copy in SQLite and read only from it. Chosen over Supabase because a free Supabase project pauses after a quiet week, and this app is for a few friends. Server-side SQL is not needed: stats, decks and searches run in SQL on each device | user |
| 2026-12-04 | Binder pages | 3×3 pockets per page, unlimited pages, numbered like a book (each side is a page) | user |
| 2026-12-04 | Taken pocket | Filing into a taken pocket offers a swap: the two cards trade places in one action | user |
| 2026-12-04 | Bulk boxes | Dividers and sections from the start; one box per colour, or one box sorted W, U, B, R, G, colourless, multicolour, as each user prefers | user |
| 2026-12-07 | Server check | The server keeps where every copy is (derived from the log, rebuilt when its version changes) and checks each pushed change with core's own rules; a refused change is not stored, and the device undoes it and shows which one, naming the card, until dismissed | user |
| 2026-12-07 | Cloud backend | Convex project mtg-vault, production deployment in the EU (Ireland); sign-in mail from the dualityheart.com domain in Resend with its own key, for now | user |
| 2026-12-07 | Web hosting | Vercel project mtg-vault at vault.dualityheart.com (a free subdomain; DNS at GoDaddy). Shares nothing with dualityheart: MTG Vault has its own accounts. Deploys: see 2026-12-11 | user |
| 2026-12-09 | Adding a card | Search shows each card once, as its default (most recognisable) printing, with "More printings" to add any other paper printing, like Moxfield | user |
| 2026-12-09 | Card list | A daily backend job slims Scryfall's `default_cards` file into a compact versioned list (38.5k cards, 111k paper printings, 4.6 MB gzipped; 5.0 MB since 2026-12-13 with each card's deck-building facts; 5.9 MB since 2026-12-15 with each printing's prices; 8.1 MB since 2026-12-28 with what search asks about each card); devices download it when it changes and search it offline (web: Cache API; phones: SQLite) | user |
| 2026-12-09 | Removing cards | "Added by mistake" (a correction) and "left the collection" (Sold, Traded, Lost/damaged) are built back to back | user |
| 2026-12-10 | Prices in search | Search results show the default printing's price and "More printings" shows each printing's price, from the region's source (Cardmarket € in Europe, TCGplayer \$ in the US); built with prices; the non-foil price, foil only when there is none; a missing price shows nothing | user |
| 2026-12-11 | Deploys | A push to `master` deploys both: Vercel builds the repo with `convex deploy --cmd`, which builds the web app against the production backend and then deploys the backend, so the web app never runs against an older backend. Vercel holds a Convex production deploy key; other branches are not deployed. Replaces the manual `pnpm backend:cloud` + `pnpm web:cloud` route | user |
| 2026-12-11 | Removing cards (details) | Tapping a card opens its panel: Move, plus Added by mistake, Sold, Traded, Lost/damaged. Each removal asks first, then a notice offers Undo (back where it was, or Unfiled if the pocket was filled). Sold: optional price in € and free-text buyer. Traded: the whole flow, the cards received land in From Trade, linked to the trade. Lost/damaged: no details. No history screen yet | user |
| 2026-12-12 | Decks, first slice | A built deck is a place for real copies: format first, then name; cards go in from the card panel or the deck's own search over owned cards (shows where each copy is, one tap to bring it in). First formats: Commander, Standard, Modern, Pauper, Vintage, Oathbreaker, Limited, Casual, setting only the counter. Next slices: commander slot, face and checks; list decks and pull lists; taking a deck apart | user |
| 2026-12-15 | Wave 1 details | Decks are Built or List (chosen after the format); a list deck lists cards by oracle id, each line filled by a real copy or shown missing with where the other copies are. Export: plain CSV with every field and the printing's Scryfall ID, plus Moxfield and ManaBox CSV, whole collection. Prices in search: non-foil (else foil), Cardmarket € or TCGplayer $ by the device's region. A copy's details: session defaults for finish, condition, language when adding; everything editable later; purchase price in €; graded = PSA, BGS, CGC or other + a grade | user |
| 2026-12-23 | Pull list (tracer 8d) | A list deck says which copies to fetch for its missing cards: Unfiled first, then From Trade, bulk boxes, binders; a copy in a deck is offered, never picked by itself. The pick is changed on the card itself, like Moxfield: a menu button on hover (always shown on touch and keyboard focus) lists the user's other copies; it also swaps a copy already in the deck, whose old copy goes to Unfiled. Tick each card once fetched, only ticked ones move, or tick all. The deck stays a list deck; a design for a fully built one may come later | user |
| 2026-12-24 | Taking a deck apart, deleting it (tracer 8e) | Each card goes back to the binder pocket or box it came from, else Unfiled, shown before confirming. Old pocket filled since: the user chooses the next free pocket (after the binder's last card) or Unfiled. Came from another deck: that deck's sideboard / extra, or Unfiled. One switch answers for all. A built deck becomes a list deck of its cards. An empty deck is deleted at once; one with a list or cards after a warning, its cards going back first. Decks have a new part beside the deck, called sideboard or extra by format, outside its count and checks | user |
| 2026-12-24 | Other formats (tracers 8f, 8h) | Pioneer and Legacy added. Signs in every format with a card pool, same severity everywhere: red for more than 4 copies over deck and sideboard (1 if restricted in Vintage; singleton in Oathbreaker), yellow for banned or not legal; a sideboard over 15 turns red. Beside a Commander deck is Maybe, outside count and checks. In 8h: a companion found beside the deck shows as a smaller card by the face, its condition unchecked; changing to a format without a commander slot moves the commander among the deck's cards; face picker; Oathbreaker's two slots | user (agreed) |
| 2026-12-24 | Import (tracer I2) | Deck lists, Moxfield CSV and ManaBox CSV, from a file or pasted. A deck asks whether its cards are in the vault already: yes makes a list deck and adds nothing, no makes a built deck of new copies, or tick per card which are owned (those copies move into the deck) and which were just bought (added as new). Importing the same thing again adds only the difference and never removes; a deck is recognised by its name. Loose cards go to Unfiled until filing rules exist. Lines that match no card are listed with guesses. Importing from a link is an open question (mtg-i1y.87) | user |
| 2026-12-25 | Night Vault screens (tracer D1) | The app is split into screens with their own address: vault, add cards, binders and bulk, build, me, import, and one per deck, binder and box. Phones have the canvas's tab bar, wide windows its sidebar. Not shown until built: scanning (the middle button adds cards), wishlist, trade pile, collection search, value, brackets. All screens load together, so every one opens offline. Next: the binder's turning pages (D2), the deck screen (D3), all cards as a grid (D4) | user (design); agent (split) |
| 2026-12-26 | Wave 3 details | Wishlist: a printing, or any, cheapest, original or most recognisable; quantity, priority high/normal/low, minimum condition; a list deck's button wishes for the cards owned nowhere; what else prices do is decided later. New cards: a destination remembered per kind of intake; into a binder after its last filled pocket. Lent: free text, pocket kept, Returned puts it back. For sale: free text where, asking price in euros, stays in place with a badge. A proxy is a mark on a deck's card, not an owned card. Filing rules later | user |
| 2026-12-26 | New cards' destination (tracer F1) | Search, loose-card import and trade each remember where new cards go, for the account (an event, so on every device): Unfiled, a binder, or a box section; trades also From Trade, their default. The app names the pocket a card takes. Decks are not offered: they have their own ways in | agent (reading of the wave 3 decision) |
| 2026-12-26 | Lent, for sale, for trade (tracer C2) | Marks on a copy, not places: it keeps its place and pocket, shows a badge, and the marks follow it when it moves and come back when a sale, trade or loss is undone. Who it is lent to, where it is for sale and the asking price may be left out. Selling a listed card starts from its asking price. A lent copy is never picked for a deck by itself, only offered. The trade pile lists marked cards and all cards in a trade binder; lent cards (by who has them) and cards for sale have a list each (tracer C2b) | user (marks, trade binder, lists); agent (the rest) |
| 2026-12-26 | Proxies (tracer C3) | A deck, built or list, says which of its cards are proxies, by card and part. They count toward its size, checks, curve and export, with a yellow '▲ Warning: X proxies', and never as cards owned. In a list deck a proxy stands in for a missing card, which is then neither fetched nor wished for; a real copy takes its place. Taking a deck apart removes its proxies, a built deck's staying on the list it becomes | user (mark, count, warning); agent (the rest) |
| 2026-12-27 | Import from a link (tracers I3 to I5) | The user wants decks from Moxfield, Archidekt, ManaBox and Scryfall links (mtg-i1y.89). Scryfall links load, asked for by the device itself. ManaBox (mtg-i1y.91) and Archidekt (mtg-i1y.90) agreed: their links load through our server, limited per account (tracers I4, I5). Moxfield bars it in its terms, so its links say to paste the deck as text until it gives permission (mtg-i1y.92) | user |
| 2026-12-28 | Wave 4 | Searching the collection, then a history screen: both read what the device already has (the card list and the event log) and need no new dependency. Filing rules, the phone app with scanning and the deck extras come later (mtg-i1y.93) | user |
| 2026-12-28 | Searching your cards (tracer S1a) | A search box over All cards, at both widths, narrowing the user's own copies together with the colour filter. Every part must match; a minus turns a part around; quotes keep a phrase together. From Scryfall, as far as the card list on the device answers exactly: words of the name, `t:`, `id:` (cards that fit a deck of those colours), `mv`, `r:`, `s:`, `cn:`, `f:`, with comparisons where they make sense. Our own: `in:binder`, `in:box`, `in:deck`, `in:unfiled`, `in:fromtrade`; `binder:`, `deck:`, `box:` by name; `cond:` (also `cond>=lp`, that or better); `lang:`. A part the app cannot read is named and left out. Not yet: `owned` and `wish`, `c:`, `o:` and other keys that need more card data, `or` and brackets (open questions mtg-i1y.94, mtg-i1y.95; logged as mtg-i1y.97) | user (the keys, mtg-i1y.59); agent (their reading) |
| 2026-12-28 | Search answers | The search gets a choice of two, your cards or all cards (mtg-i1y.98). The card data its keys need (rules text, mana cost, colours, power and toughness, keywords) is kept on devices, so the card list download grows (mtg-i1y.99). Still open: whether `in:` also takes a place's name, `or` and brackets | user |
| 2026-12-28 | A card's history (tracer H1) | The card panel shows, on request, the copy's own story, oldest first, each step with its day: when and how it came in (added, or received in a trade), every move with the place it left and the one it went to, when and why it left (sold with price and buyer, traded, lost, mistake) and when it came back. Read from the event log, never stored; a deleted deck keeps its name. Still open: one list of everything across the collection, edits and marks, undo from a line (mtg-i1y.100) | user (what it tells); agent (on the panel, the wording) |
| 2026-12-28 | Card data for search (tracer S1b) | The card list has a version 6: every card also carries its rules text, mana cost, own colours, power, toughness, loyalty and keywords, with the faces of a two-faced card put together. Measured on Scryfall's file of 2026-12-28 (38.5k cards, 111k paper printings): 8.1 MB gzipped, up from 5.9 MB, of which the rules text is 1.9 MB; 27 MB unpacked, up from 18 MB. A device with an older list keeps working with the old keys until the new one arrives. The search learns `o:`, `c:` (at least those colours, as on Scryfall; `c:m` for multicolour), `m:` (the cost has at least those symbols: `m:2rr`), `pow`, `tou`, `loy` and `kw:`. Not carried: the artist, which is per printing (`a:`) | user (the data, mtg-i1y.99); agent (which facts, the reading of the keys) |
| 2026-12-28 | Your cards or every card (tracer S1c) | All cards has a choice of two, Your cards and Every card; what is typed stays when switching. Every card searches the whole card list in the same language: each card once, as its default printing if that matches and else the newest that does, the best name matches first, at most 50. The keys about a copy (`in:`, `binder:`, `deck:`, `box:`, `cond:`, `lang:`) are named as not understood there. A result is what Add cards shows: how many copies the user owns, its price, Add and its other printings. Add cards and the decks' own searches read the same language. Not built: `owned` and `wish` as keys | user (the choice, mtg-i1y.98); agent (what a result offers, the rest) |
| 2026-12-28 | Price history (tracer PH1) | The daily card list run also records Scryfall's prices (Cardmarket €, TCGplayer \$) for every printing someone owns or wishes for: a wish for a printing tracks that printing, a wish by rule every printing of the card. A day is stored only when a price differs from the printing's newest day, so a missing day means no change; kept forever; nothing is back-filled. The card panel shows, on request, the price of the copy's printing in its own finish from the region's source, newest first, each with the day it changed. It is read from the server when opened and not kept on the device. Still open: collection value and how condition and language count, the bulk warning, a chart, Cardmarket's own listings (parked) | user asked for it; the details are the agent's reading (mtg-i1y.101) |
| 2026-12-28 | Wave 5 | Filing rules, from the November decisions: first a scheme on each binder, then suggestions where a card could go, then the rules by rarity and the user's own, then 'always accept' per kind of suggestion (mtg-i1y.102) | user chose the wave; the order is the agent's proposal |
| 2026-12-28 | Binder schemes (tracer F1) | A binder stores what it is for: cards of exactly the colours ticked (Blue; blue and red for Izzet; Colourless), any multicolour card, or nothing. The new-binder form proposes a scheme from the name as it is typed (a colour, one of the ten pairs' names, colourless, multicolour or gold; nothing when the name names several) until the user chooses, and the binder's screen shows and changes it. Its own event, synced like the rest. A scheme by set comes later: it needs set names in the card list | user (mtg-i1y.54); the form and the name words are the agent's reading |
| 2026-12-29 | Filing by rarity, colour and lands (tracer F2) | A scheme can also name a rarity (commons, uncommons, rares and mythics together), alone or with colours, or be for lands (basic, non-basic, all), and boxes have schemes like binders: blue commons go in the Blue commons box. The panel of a card in Unfiled or From Trade lists the places whose scheme fits it, best first (naming its rarity before not, naming its colours before any colour); a land is offered only lands places; a multicolour card its exact or Multicolour place, otherwise each of its colours' places. Nothing moves unless the user presses a suggestion: a binder takes the card in its next pocket, a box in the section named for its colour. Still to come: land kinds inside the non-basic box (mtg-e3t.62), tokens (mtg-e3t.61), set schemes, always-accept | user (mtg-i1y.103) for colour with rarity, lands and tokens boxes; where suggestions show, the order of fit, filing by a card's own colours and special rarities are the agent's proposal |
| 2026-12-29 | Foils place and a notice after adding (tracer F3) | A scheme can be for foils of any card (a "Foils" binder), and a foil copy is offered it first. Right after a card is added to Unfiled by search, a notice offers the places that fit it; one press files it. A box whose section would have to be picked is offered only on the card's panel. Tokens stay out of the collection's totals and value when they come (mtg-e3t.61) | user (mtg-i1y.104); that the foils place comes first is the agent's proposal |
| 2026-12-29 | Land kinds (tracer F4) | A non-basic land has a kind as players name them (shock land, fetch land, pain land and 48 more), found by rules over its type line and current rules text, checked in the user's order with the first match winning; reminder text is ignored, and cards whose front is no land are left out. A box for non-basic lands (or all lands) has no dividers of its own: its sections are the kinds of land in it, only those it holds; a suggestion names the section, and a land's panel says its kind. The rules were run over all 1,148 non-basic lands of Scryfall and every example the user gave landed in its kind. No browser test: the test backend's card list has no land | user (mtg-i1y.105) |
| 2026-12-29 | Tokens (tracer F5) | Tokens and emblems were already in the card list (Scryfall lists them as paper printings), so they can be owned like any card. A scheme can be for tokens (a "Tokens" box): a token is offered only tokens places, never a colour, rarity or lands place. The home figures and colour counts leave tokens out and name their number apart. A deck's own tokens wait for the user: real copies beside the deck, or a note of what it needs | user (mtg-i1y.103, .104); counting emblems as tokens is the agent's reading |
| 2026-12-29 | Collection value (tracer V1) | The user chooses the market prices come from (Cardmarket or TCGplayer) on Me; the choice is an event in the collection log, so every device shows and values by the same market, and until it is made the device's region decides as before. A copy is worth its printing's price in its own finish, whatever its condition and language; one without such a price is not valued and is counted apart. The home figures show the collection's value (tokens out; lent cards and cards for sale in; proxies are not copies), and a deck, binder and box show theirs. A card's panel shows what it is worth and, when a paid price is recorded in the same currency, how far it is up or down. Still to come: gain and loss in total, the bulk warning, the value over time | user (mtg-i1y.106); the event, two buttons for the choice and counting unpriced cards apart are the agent's reading |
| 2026-12-29 | Gain and loss, bulk warning (tracer V2) | Home and each deck, binder and box say what was paid for the cards with a paid price against what those are worth now, in the chosen market's currency. A card worth more than 5 of that currency is warned about where a box is picked or suggested for it, and a box says how many of its cards are over the line and shows their price. The line is fixed for now; making it changeable is still to come, with the value over time | user (mtg-i1y.38, .106); 5 in either currency is the agent's reading |
| 2026-12-29 | Value over time (tracer V3) | The daily price run also records what each account's collection is worth that day by both markets (every copy still in it at its finish's price, tokens out), one row per account and day in `valueDays`; the same day again replaces it. Home shows the days by the chosen market as bars drawn with plain views (no charting dependency) and as a list, newest first, read from the server when opened. The history starts the day this went live: earlier days cannot be rebuilt, since prices were not recorded for every card then | user (mtg-i1y.106); recording a daily total rather than recomputing from price history is the agent's choice |
| 2026-12-29 | Tokens linked to decks (tracer F6) | A deck lists the tokens it makes as links to token printings (`deck.token.linked`, `deck.token.unlinked`), each shown with its art. A link is not a copy: no number is kept, one token can be on any number of decks, and an owned token stays where it is filed, so rule 9 holds. The deck says how many of a linked token the user owns. Linking does not need the token to be owned; the picker finds tokens only (emblems are not offered) | user (mtg-1fb); links not needing ownership and the token-only picker are the agent's reading |
| 2026-12-30 | Deck builder v2, the book (tracer G1) | From the design export's "Deck builder v2 (Grimoire)" artboards. A built deck's Add tab shows cards as faces on a parchment page, 8 to a page and 16 where the book is wide, each with its mana value: the user's own cards (one face per printing, state and place, as the search before it) or, by choice, all cards, where the ones not owned are greyed out and cannot be added to a built deck. Colour tabs, mana value gems and a typed search narrow it by building one query in the app's own query language; a deck with a commander shows only cards in its colours. The current view of the deck's cards stays. Next slices: the book in a list deck, the deck drawer and strips, mana curve, brackets, roles | user (mtg-i1y.107); tab colours darker than the design's for contrast, and "All" in place of the asterisk gem, are the agent's |
| 2026-12-30 | The book in a list deck, and cards with no copy to add (tracer G1b) | In a list deck the book sits beside the all-cards search: one face per card, and a tap lists it, owned or not. In a built deck a tap on a card with no copy to move in (not owned, or all copies already in the deck) asks: add a proxy, or add it to the wishlist for this deck | user 2026-12-30 (mtg-i1y.107); the book opening on owned cards in a list deck too is the agent's choice |
| 2026-12-30 | Game Changers and what a card does in a deck (tracer G4a) | The card list (version 7) carries Scryfall's `game_changer` flag and tags from Scryfall's community tag searches (`otag:` ramp, draw, removal, counterspell, board-wipe, tutor, extra-turn, mass-land-denial, mana-rock, ritual), each read with the daily build; a list that can't be read is left out with a warning, so a renamed tag does not stop the card list or the prices. Fast mana is the official "permanent fast mana" kind of Game Changer (a permanent that makes more mana than it costs, lands included), which Scryfall lists as `gamechanger:fastmana` | user 2026-12-30 (Game Changers from Scryfall and the fast mana definition, mtg-i1y.108); the choice of role tags is the agent's |
| 2026-12-30 | The builder: strips, the deck under the book, the inspector (tracer G2) | A deck opens in the builder until it is full, then on its decklist; either is one press away, and the choice is kept while the deck is open. Phone: the book, with the deck under it as strips, opening over the book with its figures and curve. Wide: inspector, book and deck side by side; a tap in the book or on a strip inspects, and the inspector adds, proxies, wishlists or takes out. A strip's minus sends a copy to Unfiled, takes a missing card off the list, or removes a proxy. Strips show no art, since card pictures are never cropped (S3). The book and the inspector mark a card banned or not legal in the deck's format | user 2026-12-29/30 (mtg-i1y.107, .108); taking out to Unfiled is the agent's choice (question mtg-e3t.74) |
| 2026-12-30 | Estimated bracket, its target and tiles (tracer G4b) | For a Commander deck: the lowest of brackets 2 to 4 whose limits the cards keep (4: mass land denial or more than 3 Game Changers; 3: any Game Changer or more than one extra-turn card), with the reason in words. A deck can aim for a bracket (`deck.bracket.targeted`); above it is a warning, and the tiles show each limit. A tile pressed points its cards out in the list. 2-card combos is a label only | user 2026-11-30 (mtg-i1y.59 point 1), 2026-12-29 (combos as a label); the formula follows the canvas (question mtg-e3t.75 for combos) |
| 2026-12-30 | Deck list by role (tracer G5) | Strips as every card, by role or by type. One role per card, in the order land, board wipe, ramp, interaction (removal or counterspell), card draw, tutor, plan. A Commander deck shows each role against the canvas numbers (ramp 10, draw 10, interaction 10, wipes 3, lands 37), with low and high said in words | user 2026-11-30 (mtg-i1y.59 point 2); fixed targets for now: adjusting them and per-deck overrides are open (question mtg-e3t.73) |
| 2026-12-30 | A list deck that is fully built | It becomes a built deck by itself (event `deck.became-built`, sent with the write that completes it): every card it lists is one of the user's own copies in it, and it has its format's size (100 for Commander with the commander, the 60 minimum of a constructed format). A proxy does not count, and a format without a size never switches | user 2026-12-30 (mtg-i1y.109) |
| 2026-12-31 | Phone app, Android first | The Android app is built before the iPhone one, with EAS Build (profile `preview`: an install file for the user's own phone, pointed at the production backend). The app is named Black Lotus, package name `com.dualityheart.blacklotus`. Slices: the app as it is on the web, then scan one card, continuous scanning, scan destinations | user 2026-12-31 (Android first, mtg-i1y.110) and 2027-01-01 (the name); the slices are the agent's |
| 2027-01-01 | 2-card combos (tracer C1) | From Commander Spellbook, the database behind EDHREC's combo pages (EDHREC's own terms forbid copying and automated requests). Only exact two-card combos count: one each of two cards and no other kind of card required; mana and game-state prerequisites are not a third card (4,092 of 139,937 combos, measured 2027-01-01). A combo that needs one of its cards as commander counts only in a deck that card leads. The server reads Spellbook's bulk file (one 850 MB JSON document, cut apart as it downloads) with the daily card list build and ships the combos in the card list (version 8, +159 kB gzipped); a day the file can't be read, the list goes out without combos and the tile says they are not known. On a Commander deck the tile counts the pairs and opens a list of them, each with what it produces and a link to its page; Commander Spellbook is credited with a link, as its terms ask. | user 2027-01-01 (mtg-i1y.111): the source and "exact two-card combos only"; the reading of "exact", the commander rule and the list are the agent's |
| 2027-01-01 | Two-card combos and the bracket (tracer C2) | Two-card combos are barred below bracket 4 (Wizards' update of 2026-12-14), so one puts the deck in bracket 4. Which combos count follows Commander Spellbook's own rating of each combo, carried in the card list: rated 4 or 5 makes the estimate 4, rated 3 (locks) makes it 3, and a loop with no payoff by itself (rated 1: 2,678 of the 4,092) or a combo without a rating (a banned card) leaves it alone. The reason line beside the estimate names the combo, the list says each combo's bracket, and against a lower target the tile says "over". | user 2027-01-01 (mtg-i1y.112): a two-card combo means bracket 4, and show what puts the deck in its bracket; counting by Spellbook's rating, and showing the reason always instead of on hover, are the agent's |
| 2027-01-01 | The bracket estimate follows the December 2026 rules (tracer G4c) | Replaces the formula of tracer G4b, after Wizards' Commander Brackets update of 2026-12-14. Limits: Game Changers none in brackets 1 and 2, up to three in 3, up to six in 4; fast-mana Game Changers none below 4, up to three in 4; more than one extra-turn card only from 4; mass land denial only in 5; two-card combos from 4; tutors no limit. The estimate is the lowest of brackets 2 to 5 whose limits the deck keeps, so it can now be 5, with its reasons in words. A combo Commander Spellbook rates 5 (mass land denial) makes the deck 5. The new bracket names are not shown yet | user 2027-01-01 (mtg-i1y.113); that breaking bracket 4's limits means 5, and one extra-turn card as the line, are the agent's readings of the update |
| 2027-01-01 | Scan one card (tracer P2) | Add cards has "Scan a card" in the phone app only. The camera reads text on the phone (VisionCamera with ML Kit, Latin script only; the translation and non-Latin models are left out of the build). The card list offers a printing once two readings in a row agree: the one with the set code and collector number read when its name was read too, else the card named (in the set read, else its default printing), else the one with that code and number. A name may be read with one character in five wrong, three at most. Nothing is added until the user presses Add; "Other printings" changes the printing, "Not this card" looks again. The card goes to Unfiled with the session's finish, condition and language. The camera is asked for only on a button press. The app installs on Android 8 (API 26) and newer: the text reader's native code does not build for older ones (`apps/mobile/plugins/android-build.js`, which also leaves the emulator-only processors out of the install file) | user 2027-01-01 (the libraries, mtg-i1y.114) and 2026-11-30 (the approach, mtg-i1y.49); where Scan is reached from, two agreeing readings, the misreading allowance and Unfiled until tracer P4 are the agent's |
| 2027-01-02 | Getting changes onto the phone | Two ways besides a new install file. Over-the-air updates (expo-updates): the installed app fetches new JavaScript from Expo when it opens and runs it from the next start; `pnpm --filter @mtg/mobile ota --message "…"` sends one to the `preview` channel, built against the production backend. A development build (expo-dev-client, profile `development`): its own app on the phone, "Black Lotus (dev)", package `com.dualityheart.blacklotus.dev`, which loads its code live from a dev server. An update reaches only builds with the same app version (`runtimeVersion` follows `version`), so `version` in `app.json` is raised with every change to native code: a new library, permission, icon or minimum Android. The app has an icon, an original drawing (a black lotus outlined in gold) | user 2027-01-02 (both libraries, an icon, mtg-i1y.115); the drawing, the dev app's own package and tying updates to the app version are the agent's |
| 2027-01-02 | Preconstructed products (mtg-i1y.116) | Import has "Pick a preconstructed product": first Commander, 60 cards or Other products, then one of them by name, newest first, narrowed by typing a name, kind or set. A deck then asks what every imported deck asks (are these cards in the vault already) and comes in under the product's name, its commander in place, foils as foil; its tokens are listed on the deck and, for a new deck of new cards, added as copies where imports go. Any other product (Jumpstart packs, Secret Lair drops, bundles, box sets) comes in as loose cards, tokens with them. The data is MTGJSON's (mtgjson.com, open data): the server reads its list of products once a day (and at the first request while it has none) and asks for a product's cards when one is picked, at most 60 per account in ten minutes; no device calls MTGJSON. Measured 2027-01-01: 3,175 products, 2,789 offered (210 Commander, 698 of 60 cards, 1,881 other), every card with a Scryfall id | user 2027-01-02 (the source, the question asked, every product with known cards, foils and tokens); the agent's: which kinds count as 60 cards, leaving out the computer games' products (MTGO, Arena, Shandalar), leaving out planes, schemes and oversized display commanders, tokens as copies only for a new deck of new cards, the 60-card decks' format still picked by the user |
| 2027-01-02 | Goldfish (mtg-i1y.117) | A deck has "Goldfish": it is played alone on a table, on the phone and the desktop alike. Seven cards are dealt with the commander apart; London mulligans, the first free in Commander; then the battlefield, the hand, and the library, graveyard, exile and command zone as piles. Cards are dragged between them and dropped; pressing a card picks it, and a row of buttons does every move a drag does (rule U4); a press on the battlefield taps or untaps. Next turn untaps, counts and draws; life, counters, the commander's tax, the deck's linked tokens, looking at the top of the library, searching and shuffling it. No rule of the game is enforced. "Step back" takes back one thing at a time, as far as the game goes. The game is scratch: never in the collection's log, kept on the device (one per deck) as its shuffle seed and what was done, so it is there after leaving the screen or closing the app. "Opening hand odds" deals a thousand hands: lands in seven, and how often every land drop is made through turn six | user 2027-01-02 (full table, both sizes, drag and drop, the game survives, step back without limit, London mulligan, statistics); the agent's: dragging built on React Native's own PanResponder (no new library), the game kept per device and not synced, a tapped card shown tilted and dimmed, 40 life in Commander and 20 otherwise, what the odds count |
| 2027-01-02 | Cost of cards not owned, cheapest printing (mtg-i1y.118) | A list deck's "To get" says what its cards to buy would cost (those no loose copy fills), each at its cheapest printing, by the market the app shows, and how many have no price. A missing card of which the user has no copy names its cheapest printing. A card's printings in search can be listed cheapest first, and the cheapest is marked | user 2027-01-02 (both features); the user again the same day: a card whose only copies are in other decks is costed too, with a warning ("You have 1 copy, and 3 decks use it"); the agent's: a loose copy still covers a card, cheapest is over every finish and every printing in the card list |
| 2027-01-02 | Deck description, roles, public decks, spotlight (mtg-i1y.119) | A deck takes an optional description and up to eight roles ("Big Mana", "Burn"), typed by hand. A deck is private until its owner makes it public; then anyone with its link sees its name, description, roles and cards at `/d/<deck id>`, with no account (the first page that needs none), in the app when it is installed and else on the website. The server answers from the rows it already derives from the log, and tells nothing of the owner or of a copy but its printing and finish. Every deck has a spotlight: a poster with its leader, words, figures, four highlights and price, the same one the public page shows. A public deck and its poster carry a QR code of the link. The owner can pick up to four highlights; with none picked the four dearest show. The poster's bracket counts two-card combos and says the owner's aim beside it. Anyone who sees a poster can save it as a PNG: a download on the web, the share menu on a phone. The Android app (0.0.4 on) opens `/d/` links itself, vouched for by the site's `/.well-known/assetlinks.json` | user 2027-01-02 (description and roles as manual entries, the public switch, the QR code, app or browser); the agent's: roles describe the deck and not single cards, picked highlights replace the automatic ones altogether; the user again the same day: pick highlights by hand, count combos, show the owner's username, QR library approved |
| 2027-01-02 | Usernames (mtg-i1y.120) | Every account chooses a username after its first sign-in, before its vault opens, and can change it on Me: 3 to 20 letters, digits and underscores, unique whatever the capitals. A public deck says "by @name" | user 2027-01-02 (usernames at account creation, shown on public decks); the agent's: the rule for a name, accounts from before are asked at their next visit, a changed name frees the old one |
| 2027-01-02 | Scanning one card after another, and where scanned cards go (tracers P3, P4) | Cards add themselves once three readings agree, with a buzz and an Undo; a card left lying there counts once; "One more" adds another like it; one at a time is a switch away. A card on the wishlist goes to its deck and leaves the wishlist, and the user picks when several decks want it. Other cards go to the best binder or box whose rule fits, else to the place chosen for scanned cards; a card above the bulk line is never put in a box by a rule | user 2027-01-02 (finish both); adding without asking, the rules being on by default and the numbers are the agent's |
| 2027-01-02 | Cards taken out of a deck (mtg-e3t.74) | Back to the place they came from; to Unfiled when they have none, or it is gone or taken. The same for a card another copy replaces | user |
| 2027-01-02 | Wrong roles (mtg-e3t.73) | The role a card is counted under can be corrected, per deck. So can how many cards of a role a deck aims for, in any format; a Commander deck starts at the usual numbers (ramp 10, draw 10, interaction 10, wipes 3, lands 37), which came from the canvas and were checked against EDHREC's guide and Playgroup's measured decks (sources in `deck-insight.ts`) | user |
| 2027-01-02 | Public binders (mtg-i1y.122) | A binder is private until its owner makes it public, in two steps; then anyone with its link sees it at `/b/<binder id>` with no account: its name, its owner's username, and its pages with each card's finish, condition, language and today's price by the viewer's market, as pages or as a list to search. Never what was paid, the notes, or any other card. Next: one public trade list per person, of every card marked for trade, without where it is stored | user 2027-01-02 (what shows, the trade list as one page per person); the agent's: pages as the owner laid them out, at most 3,000 cards, signed, altered, graded, lent and for-sale marks are not shown |
| 2027-01-02 | Goldfish mana (mtg-i1y.123) | Mana works as in MTG Arena: playing a card taps for it by itself, and what would be tapped is marked first; lands and other sources can be tapped by hand ahead of time and their mana floats; manual taps are taken back with a button or Z; floating mana empties with the phase (main, combat, second main). What a card makes is read from its rules text on the device; the auto-tapper spends floating mana first, keeps lands of several colours and the colours the hand asks for, and taps creatures, life and sacrifices last. | user 2027-01-02 (as Arena does); the agent's: a card that cannot be paid for stays in hand, with a way to put it down unpaid; mana can be added by hand for what is not read; the three phases |
| 2027-01-02 | Goldfish table (mtg-i1y.124) | The table takes Hearthstone's card layout on a phone and its turn to the side, not its look. The hand is held as in Duality Heart; the library is on the right showing the Magic card back (loaded from Scryfall, rule S4), the graveyard above it and exile above that on its side; the command zone is on the left. The whole table fits the screen without scrolling, upright too. | user 2027-01-02 |
| 2027-01-02 | Precon picker (mtg-i1y.126) | Preconstructed products are picked on New deck and on Add as well as on Import a list, with the same review and question about cards already in the vault | user |
| 2027-01-02 | Filling a box or binder by its scheme, and colour combinations (mtg-i1y.125) | What a binder or box is for is a working rule: one press moves every card in Unfiled that its scheme is for into it ("Move 37 blue uncommons here"), on the create form ("Create and move…") and on the place's own screen. No preview: the button has the count, the notice says how many moved and how many stayed and why, and Undo takes it all back. A box takes only cards priced below 5 of the market's currency; one without a known price stays. Boxes exist only when the user makes them, and cards may stay in Unfiled. Under Multicolour, all of them or one combination: the pairs, shards, wedges, four colours (named by the one missing) or five. A combination is stored as the colours scheme that existed before (`identity: "WUB"`), so no stored shape changed; its place comes before a plain multicolour one in scanning and suggestions too | user 2027-01-02 (the button, no preview, below 5 euros, boxes only by choice, the combinations); the agent's: cards only from Unfiled, no price limit for binders, Esper is exactly white, blue and black by the card's own colours, the pressed place gets a card several would take, a binder fills the pockets after its last card, lent cards stay, and for a box also those for sale or trade, signed, altered, misprinted or graded |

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
  catalog-scryfall/  builds the device card list from Scryfall bulk data
                     (run by the backend's daily job)
  store-sqlite/      EventStore over SQLite (expo-sqlite in the app,
                     node:sqlite in tests); plain SQL, versioned schema
  store-tabs/        EventStore shared by browser tabs: one tab owns the
                     database (Web Locks), the rest go through it
                     (BroadcastChannel) and refresh on every append
  ...                storage, recognizer, price, scraper and sync adapters
apps/
  mobile/            Expo (React Native) app: iOS, Android and the web build
  web/               later: separate desktop-first website (planned split)
docs/best-practices.md   the rulebook
```

## Libraries (approved 2026-11-30, checked on npm that day)

Exact versions, each published on or before 2026-11-16 (two-week rule). Expo SDK 58 pins the React Native family; those versions are Expo's, not ours.

**Tooling (repo root)**

| Package | Version | Why |
|---|---|---|
| typescript | 6.0.3 | Strict TS. Not 7.x: typescript-eslint 8 supports only < 6.1, and typed lint rules are binding (rule 12) |
| eslint | 10.15.0 | Lint |
| @eslint/js | 10.0.1 | ESLint base rules |
| typescript-eslint | 8.72.2 | Typed lint rules (no-floating-promises, switch-exhaustiveness-check, …) |
| eslint-plugin-react-hooks | 7.1.1 | Hook rules in the app and shared hooks (rule U5) |
| prettier | 3.10.1 | Formatting |
| vitest | 5.1.0 | Tests for protocol, core and adapters |
| @vitest/coverage-v8 | 5.1.0 | Coverage thresholds (Q6) |
| knip | 6.45.1 | Unused files, exports, dependencies (T4) |

**Shared packages**

| Package | Version | Why |
|---|---|---|
| zod | 4.6.7 | Schemas in `packages/protocol` (rule 6) |

**App (`apps/mobile`, Expo SDK 58)**

| Package | Version | Why |
|---|---|---|
| expo | 58.0.25 | SDK (58.1.0 is too new) |
| react | 19.3.0 | Pinned by SDK 58 |
| react-native | 0.88.1 | Pinned by SDK 58 |
| react-native-web | 0.21.4 | Web build |
| expo-router | 58.0.31 | Navigation, tabs (Vault / Binders / Scan / Build / Me), web URLs |
| react-native-screens | 4.30.1 | Required by expo-router |
| react-native-safe-area-context | 5.11.1 | Required by expo-router |
| expo-status-bar | 58.0.5 | Status bar |
| expo-sqlite | 58.0.17 | Local event store, catalog, outbox (also on web) |
| expo-secure-store | 58.0.3 | Auth tokens in the keychain (S1) |
| expo-crypto | 58.0.8 | Random UUIDs for event ids (behind the IdGenerator port) |
| expo-font | 58.0.12 | Loads the Night Vault fonts (approved 2026-12-02) |
| @expo-google-fonts/fraunces | 0.4.1 | Fraunces for headings and figures (approved 2026-12-02) |
| @expo-google-fonts/inter | 0.4.2 | Inter for body text (approved 2026-12-02) |
| expo-localization | 58.0.5 | Phone region → default price source |
| ~~@supabase/supabase-js~~ | ~~2.119.0~~ | Removed 2026-12-03: backend is Convex (decision mtg-i1y.68) |

**Backend (Convex), approved 2026-12-03**

| Package | Version | Why |
|---|---|---|
| convex | 1.51.0 | Backend functions, client and CLI |
| @convex-dev/auth | 0.0.98 | Sign-in by emailed code (the mature line; 2.x is a three-week-old rewrite; 0.0.97 was published broken) |
| @auth/core | 0.41.3 | Required by @convex-dev/auth |
| convex-helpers | 0.1.136 | Signed-in function builders (`convex/lib/functions.ts`) |
| @convex-dev/rate-limiter | 0.4.3 | Sign-in codes per address per hour |
| convex-test | 0.0.73 | Backend function tests (dev) |
| @edge-runtime/vm | 5.0.0 | Runtime convex-test needs (dev) |

Resend is called over plain `fetch`, so it needs no package. esbuild (bundles Convex functions) ships its binary as a platform package; its install script is denied in `pnpm-workspace.yaml`.
| @types/react | 19.3.0 | Types |

**Required companions (approved 2026-12-01)**

| Package | Version | Required by |
|---|---|---|
| expo-linking | 58.0.17 | expo-router |
| expo-constants | 58.0.16 | expo-router |
| @expo/metro-runtime | 58.0.17 | expo-router on the web |
| react-dom | 19.3.0 | Web build (pinned by SDK 58) |
| jest | 30.5.2 | jest-expo |
| @jest/globals | 30.5.2 | Typed Jest globals for app tests (part of Jest) |
| @react-native/jest-preset | 0.88.1 | jest-expo for React Native 0.88 |

**App testing**

| Package | Version | Why |
|---|---|---|
| jest-expo | 58.0.14 | Component tests (Expo's supported runner; Vitest does not run React Native well) |
| @testing-library/react-native | 14.1.0 | Component tests by role and label |
| @playwright/test | 1.65.1 | E2E on the web build at phone and desktop widths (Q7) |
| eslint-plugin-playwright | 2.12.2 | E2E lint rules |
| @axe-core/playwright | 4.14.0 | Accessibility checks in e2e, rule U2 (approved 2026-12-02) |

**Server and build tools**

| Package | Version | Why |
|---|---|---|
| ~~supabase (CLI)~~ | ~~3.1.0~~ | Removed 2026-12-03: backend is Convex (decision mtg-i1y.68) |
| eas-cli | 27.10.0 | Cloud iOS/Android builds (EAS Build, a service). Run pinned with `pnpm --filter @mtg/mobile eas`, not installed in the workspace, so the hosted web build does not carry it |

**Scanning (approved 2027-01-01, checked on npm that day; decision mtg-i1y.114)**

| Package | Version | Why |
|---|---|---|
| react-native-vision-camera | 5.2.5 | The camera in the scan screen |
| react-native-vision-camera-worklets | 5.2.5 | Runs the text reader on camera frames |
| react-native-nitro-modules | 0.37.2 | Required by VisionCamera 5 |
| react-native-nitro-image | 0.15.2 | Required by VisionCamera 5 |
| react-native-vision-camera-ocr-plus | 2.1.2 | ML Kit on-device text recognition (maintained fork; 31 releases since 2025-10) |
| react-native-worklets | 0.13.0 | Required by the frame reader; the version Expo SDK 58 pins |

**Phone delivery (approved 2027-01-02; decision mtg-i1y.115)**

| Package | Version | Why |
|---|---|---|
| expo-updates | 58.0.23 | Over-the-air JavaScript updates to installed builds (EAS Update, a service; free tier) |
| react-native-view-shot | 6.1.1 | Draws the poster into a picture on phones (approved 2027-01-02) |
| expo-sharing | 58.0.23 | The phone's share menu for that picture (approved 2027-01-02) |
| expo-keep-awake | 58.0.4 | Keeps the phone's screen on while the scanning camera is shown; part of Expo already (approved 2027-01-02) |
| html2canvas-pro | 2.6.8 | The same picture in the browser, loaded only when asked for (approved 2027-01-02) |
| qrcode-generator | 2.0.4 | The QR code of a public deck's link, drawn with plain views (approved 2027-01-02) |
| expo-dev-client | 58.0.23 | The development build, which loads code from a dev server |

**Later slices (approve when we reach them)**

| Package | Version | Slice |
|---|---|---|
| react-native-reanimated | 4.7.1 | Binder page turn, drag |
| react-native-gesture-handler | 3.3.0 | Drag cards, page turn |

Not proposed: an ORM (plain SQL behind our storage port first), a state library (local SQLite is the source of truth; React hooks over it), a UI kit (the Night Vault design is custom).

## Open questions

Tracked as beads issues labelled `question` (`bd list --label question`).
