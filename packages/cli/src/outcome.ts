/** What a command found out, for programs and for people. */
export type Outcome = {
  /** Whether everything is fine. Decides the exit code. */
  ok: boolean;
  /** What `--json` prints besides `schemaVersion` and `ok`. */
  data: object;
  /** What a terminal shows. */
  text: readonly string[];
};
