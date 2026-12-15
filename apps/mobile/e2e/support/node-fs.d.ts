// The app's TypeScript setup has no Node types (it targets React Native and the
// web); the e2e specs run in Node and read downloaded files with this one call.
declare module "node:fs/promises" {
  export function readFile(path: string, encoding: "utf8"): Promise<string>;
}
