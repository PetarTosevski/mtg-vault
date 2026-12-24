/*
 * Applying many events to one copy of a collection. `applyEvent` returns a new
 * state and never changes the one it is given, which copies whole maps: fine
 * for one event, quadratic for a log. While a working copy is open, `copyOf`
 * and `addedTo` hand back its own maps and sets, which note every change so
 * that an event that throws halfway can be taken back.
 */

/** What undoes the changes of the event being applied, latest last. */
type Journal = (() => void)[];

class WorkingMap<K, V> extends Map<K, V> {
  /** Where changes are noted; null while it is filled, and once the work is done. */
  journal: Journal | null = null;

  override set(key: K, value: V): this {
    if (this.journal) {
      const had = this.has(key);
      const was = this.get(key) as V;
      this.journal.push(() => (had ? super.set(key, was) : super.delete(key)));
    }
    return super.set(key, value);
  }

  override delete(key: K): boolean {
    if (this.journal && this.has(key)) {
      const was = this.get(key) as V;
      this.journal.push(() => super.set(key, was));
    }
    return super.delete(key);
  }
}

class WorkingSet<T> extends Set<T> {
  journal: Journal | null = null;

  override add(value: T): this {
    if (this.journal && !this.has(value)) this.journal.push(() => super.delete(value));
    return super.add(value);
  }
}

/** A copy of the map to change: the map itself while it belongs to an open working copy. */
export function copyOf<K, V>(map: ReadonlyMap<K, V>): Map<K, V> {
  return map instanceof WorkingMap && map.journal ? (map as WorkingMap<K, V>) : new Map(map);
}

/** The set with `value` added: the set itself while it belongs to an open working copy. */
export function addedTo<T>(set: ReadonlySet<T>, value: T): Set<T> {
  const own = set instanceof WorkingSet && set.journal ? (set as WorkingSet<T>) : new Set(set);
  return own.add(value);
}

/**
 * Runs `work` on a working copy of `from`, a record of maps and sets, which
 * stays untouched. `step` must get the maps and sets it changes from `copyOf`
 * and `addedTo`. Returns the finished state.
 */
export function inOneCopy<S extends object, E>(
  from: S,
  step: (state: S, event: E) => S,
  work: (apply: (event: E) => void) => void,
): S {
  const journal: Journal = [];
  const opened: { journal: Journal | null }[] = [];
  const open = <C extends { journal: Journal | null }>(copy: C): C => {
    copy.journal = journal;
    opened.push(copy);
    return copy;
  };
  let state = withEach(from, (value) =>
    value instanceof Map
      ? open(new WorkingMap(value))
      : value instanceof Set
        ? open(new WorkingSet(value))
        : value,
  );
  try {
    work((event) => {
      try {
        state = step(state, event);
      } catch (error) {
        for (const undo of journal.reverse()) undo();
        throw error;
      } finally {
        journal.length = 0;
      }
    });
  } finally {
    for (const copy of opened) copy.journal = null;
  }
  // Ordinary maps and sets again: the working ones are only for in here.
  return withEach(state, (value) =>
    value instanceof WorkingMap
      ? new Map(value)
      : value instanceof WorkingSet
        ? new Set(value)
        : value,
  );
}

/** The record with each of its values replaced. */
function withEach<S extends object>(record: S, change: (value: unknown) => unknown): S {
  return Object.fromEntries(
    Object.entries(record).map(([name, value]: [string, unknown]) => [name, change(value)]),
  ) as S;
}
