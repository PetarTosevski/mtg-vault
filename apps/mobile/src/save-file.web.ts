// The web build's file download: the browser saves `text` as a file named `name`.

export const canSaveFiles = true;

export function saveTextFile(name: string, mediaType: string, text: string): void {
  downloadBlob(name, new Blob([text], { type: `${mediaType};charset=utf-8` }));
}

/** Has the browser save `content` as a file named `name`. */
export function downloadBlob(name: string, content: Blob): void {
  const url = URL.createObjectURL(content);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.style.display = "none";
  document.body.append(link);
  link.click();
  link.remove();
  // After the click has handed the file to the browser.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
