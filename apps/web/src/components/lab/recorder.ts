/** What a script would see on the page: the data attributes of the kit, and the open sessions. */
export type Sight = {
  /** `data-state` of the connect button. */
  button: string;
  /** `data-view` of the panel. */
  view: string;
  /** `data-error-code` of the panel. */
  error: string | undefined;
  /** The panel says that the wallet is slow. */
  isDelayed: boolean;
  /** How many wallets the panel lists. */
  wallets: number;
  /** How many wallets are connected at the same time. */
  sessions: number;
  offersNetwork: boolean;
  /** What the wallet can do on Ethereum. */
  abilities: string | undefined;
  /** Base lacks what the wallet reported for Ethereum. */
  isBaseApart: boolean;
};

export type Moment = Sight & {
  /** Milliseconds since the start of the run. */
  at: number;
  /** The script is through, so nothing else is going to happen. */
  isDone: boolean;
};

export type Recorder = {
  record: (sight: Sight) => void;
  finish: () => void;
  subscribe: (onChange: () => void) => () => void;
  moments: () => readonly Moment[];
};

/** Keeps every change of what the page shows, with its time. */
export function createRecorder(): Recorder {
  const listeners = new Set<() => void>();
  let start: number | undefined;
  let moments: readonly Moment[] = [];
  const add = (moment: Omit<Moment, "at">): void => {
    start ??= performance.now();
    moments = [...moments, { ...moment, at: performance.now() - start }];
    for (const listener of listeners) listener();
  };
  return {
    record(sight) {
      const last = moments.at(-1);
      const seen = last && new Map<string, unknown>(Object.entries(last));
      if (seen && Object.entries(sight).every(([key, value]) => seen.get(key) === value)) return;
      add({ ...sight, isDone: last?.isDone ?? false });
    },
    finish() {
      const last = moments.at(-1);
      if (last) add({ ...last, isDone: true });
    },
    subscribe(onChange) {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    moments: () => moments,
  };
}
