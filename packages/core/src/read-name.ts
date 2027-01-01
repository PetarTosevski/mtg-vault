/**
 * A name as a camera reads it (tracer P2): lowercase, accents and punctuation
 * gone, one space between words. "Lim-Dûl's Vault" and "Lim Duls Vault" spell
 * the same.
 */
export function readSpelling(name: string): string {
  return name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .trim()
    .replace(/\s+/g, " ");
}

/** How many characters a camera may get wrong in a name of this length: one in five, three at most. */
export const misreadsAllowed = (length: number) => Math.min(3, Math.floor(length / 5));

/**
 * How many characters differ between two spellings (changed, missing or
 * extra), or `limit + 1` once they differ by more than `limit`.
 */
export function misreads(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let previous = Array.from({ length: b.length + 1 }, (_, at) => at);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let least = i;
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1] ? 0 : 1;
      const edits = Math.min(previous[j]! + 1, row[j - 1]! + 1, previous[j - 1]! + same);
      row.push(edits);
      if (edits < least) least = edits;
    }
    if (least > limit) return limit + 1;
    previous = row;
  }
  return Math.min(previous[b.length]!, limit + 1);
}

/** Whether a camera's reading of a name can be this name: a whole name, or the first of two faces. */
export function readsAs(read: string, name: string): boolean {
  const seen = readSpelling(read);
  return [name, name.split(" // ")[0]!].some((one) => {
    const spelled = readSpelling(one);
    const limit = misreadsAllowed(spelled.length);
    return misreads(seen, spelled, limit) <= limit;
  });
}
