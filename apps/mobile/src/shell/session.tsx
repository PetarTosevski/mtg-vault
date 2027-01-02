import type { CopyState, DeckLayout } from "@mtg/core";
import type { CopyAttributes, DeckId, PrintingId } from "@mtg/protocol";
import { createContext, use, useMemo, useState } from "react";
import type { ReactNode } from "react";
import type { Removed } from "../screens/places/LeavePanel.tsx";
import { useCardNames } from "../use-card-names.ts";
import { useVault } from "../vault-context.tsx";

/** The details a new copy gets unless the user chose others: near mint, non-foil, English. */
export const NEW_COPY: CopyAttributes = { finish: "nonfoil", condition: "NM", language: "en" };

/** "batch" adds card after card; "single" asks before each (decision mtg-i1y.59 point 8). */
export type ScanMode = "batch" | "single";

/** What the screens share until the page reloads: never stored, never an event. */
interface Session {
  /** What new cards are added as (tracer C1). */
  newCopy: CopyAttributes;
  setNewCopy: (value: CopyAttributes) => void;
  /** Scanning adds each card by itself, or asks about each (tracer P3). */
  scanMode: ScanMode;
  setScanMode: (mode: ScanMode) => void;
  /** Scanned cards go where the filing rules say, when a place fits them (tracer P4). */
  scanByRules: boolean;
  setScanByRules: (on: boolean) => void;
  /** Each deck's view (tracer 8g). */
  layouts: ReadonlyMap<DeckId, DeckLayout>;
  setLayout: (deck: DeckId, layout: DeckLayout) => void;
  /** Whether Unfiled shows its cards (mtg-e3t.18). */
  unfiledOpen: boolean;
  setUnfiledOpen: (open: boolean) => void;
  /** The card whose panel is open, over whichever screen. */
  opened: CopyState | null;
  setOpened: (copy: CopyState | null) => void;
  /** What just left the collection, to offer Undo. */
  removed: Removed | null;
  setRemoved: (removed: Removed | null) => void;
  /** Names of the printings the user owns. */
  nameOf: (id: PrintingId) => string;
}

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const { vault } = useVault();
  const [newCopy, setNewCopy] = useState(NEW_COPY);
  const [scanMode, setScanMode] = useState<ScanMode>("batch");
  const [scanByRules, setScanByRules] = useState(true);
  const [layouts, setLayouts] = useState<ReadonlyMap<DeckId, DeckLayout>>(new Map());
  const [unfiledOpen, setUnfiledOpen] = useState(true);
  const [opened, setOpened] = useState<CopyState | null>(null);
  const [removed, setRemoved] = useState<Removed | null>(null);
  const nameOf = useCardNames(vault.copies().map((copy) => copy.printingId));
  const session = useMemo(
    () => ({
      newCopy,
      setNewCopy,
      scanMode,
      setScanMode,
      scanByRules,
      setScanByRules,
      layouts,
      setLayout: (deck: DeckId, layout: DeckLayout) =>
        setLayouts((all) => new Map(all).set(deck, layout)),
      unfiledOpen,
      setUnfiledOpen,
      opened,
      setOpened,
      removed,
      setRemoved,
      nameOf,
    }),
    [newCopy, scanMode, scanByRules, layouts, unfiledOpen, opened, removed, nameOf],
  );
  return <SessionContext value={session}>{children}</SessionContext>;
}

export function useSession(): Session {
  const session = use(SessionContext);
  if (!session) throw new Error("useSession() must be used inside <SessionProvider>");
  return session;
}
