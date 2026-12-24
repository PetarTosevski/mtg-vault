// Picking a file on phones is not built yet; paste the text instead. The web
// build uses pick-file.web.ts (Metro picks it by platform).

/** Whether this platform can pick a file; screens offer only pasting when it cannot. */
export const canPickFiles = false;

export const pickTextFile: () => Promise<{ name: string; text: string } | null> = () => {
  throw new Error("Picking files is not built for phones yet");
};
