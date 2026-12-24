/** What core needs from its surroundings. Tests pass their own to control time. */
export type CoreEnv = {
  /** Runs `run` after `ms`. Returns a function that cancels it. */
  schedule(run: () => void, ms: number): () => void;
};
