/**
 * Sent with every card image request from the phone app. Scryfall's image
 * server refuses the name an HTTP library gives itself ("okhttp/…") and asks
 * each app to say who it is (rule S3).
 */
export const imageHeaders: { headers?: Record<string, string> } = {
  headers: { "User-Agent": "BlackLotus/0.0.1 (+https://vault.dualityheart.com)" },
};
