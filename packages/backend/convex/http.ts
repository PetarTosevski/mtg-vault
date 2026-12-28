import { httpRouter } from "convex/server";
import { auth } from "./auth";
import { catalogRoute } from "./catalog";
import { recordFixtureRoute } from "./prices";
import { codeRoute } from "./testCodes";

const http = httpRouter();
auth.addHttpRoutes(http);
// Local test backend only: the gate is inside the handler; everywhere else it answers 404.
http.route({ path: "/test/code", method: "GET", handler: codeRoute });
http.route({ path: "/test/prices", method: "GET", handler: recordFixtureRoute });

// The card list devices download (decision mtg-i1y.76); public, like the Scryfall data it holds.
http.route({ path: "/catalog", method: "GET", handler: catalogRoute });

export default http;
