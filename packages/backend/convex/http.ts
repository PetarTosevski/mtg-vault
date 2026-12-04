import { httpRouter } from "convex/server";
import { auth } from "./auth";
import { codeRoute } from "./testCodes";

const http = httpRouter();
auth.addHttpRoutes(http);
// Local test backend only: the gate is inside the handler; everywhere else it answers 404.
http.route({ path: "/test/code", method: "GET", handler: codeRoute });

export default http;
