// Saving a file on phones is not built yet (phones are a later tracer); the
// web build uses save-file.web.ts instead (Metro picks it by platform).

/** Whether this platform can save an exported file; screens hide export when it cannot. */
export const canSaveFiles = false;

export const saveTextFile: (name: string, mediaType: string, text: string) => void = () => {
  throw new Error("Saving files is not built for phones yet");
};
