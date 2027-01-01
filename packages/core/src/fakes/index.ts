// In-memory and fixture implementations of the ports: used by tests, and by
// the app until the real adapters land (SQLite store, Scryfall catalog).
// No test-framework imports here, so apps can bundle it.
export {
  FakeCatalogServer,
  FakeSyncServer,
  FixtureCatalog,
  InMemoryCatalogCache,
  InMemoryEventStore,
  catalogFileOf,
  ManualClock,
  MemoryPriceHistory,
  type RecordedPrices,
  SequentialIds,
} from "./fakes.ts";
export { fixtureCombos, fixturePrintings, fixtureRules, fixtureTexts } from "./fixtures.ts";
