// The app's TypeScript setup has no Node types (it targets React Native and the
// web); the e2e specs run in Node and read and write files with these calls.
declare module "node:fs/promises" {
  export function readFile(path: string, encoding: "utf8" | "base64"): Promise<string>;
  export function writeFile(path: string, text: string): Promise<void>;
}
