import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Scryfall refreshes its bulk files around 09:00–10:00 UTC (decision mtg-i1y.76).
crons.daily("refresh the card list", { hourUTC: 11, minuteUTC: 0 }, internal.catalogBuild.daily);

export default crons;
