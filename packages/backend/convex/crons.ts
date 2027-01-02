import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Scryfall refreshes its bulk files around 09:00–10:00 UTC (decision mtg-i1y.76).
crons.daily("refresh the card list", { hourUTC: 11, minuteUTC: 0 }, internal.catalogBuild.daily);
// MTGJSON rebuilds its files daily, a few hours after Scryfall's (decision mtg-i1y.116).
crons.daily(
  "refresh the preconstructed products",
  { hourUTC: 13, minuteUTC: 0 },
  internal.precons.daily,
);

export default crons;
