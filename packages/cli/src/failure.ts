export type FailureCode =
  | "E_USAGE"
  | "E_NODE_UNREACHABLE"
  | "E_NODE_TIMEOUT"
  | "E_NOT_LOCAL_NODE"
  | "E_RESET_UNSUPPORTED"
  | "E_RPC_FAILED"
  | "E_NOT_A_PROJECT"
  | "E_MANIFEST_INVALID"
  | "E_INSTALL_FAILED"
  | "E_UNEXPECTED";

/** Something that kept a command from doing its work. `remediation` says what to do about it. */
export class Failure extends Error {
  override readonly name = "Failure";
  readonly code: FailureCode;
  readonly remediation: string;

  constructor(code: FailureCode, message: string, remediation: string, options?: ErrorOptions) {
    super(message, options);
    this.code = code;
    this.remediation = remediation;
  }
}

/** What went wrong first, in one line, unless the failure already says it. */
export function rootCauseOf(failure: Failure): string | undefined {
  let root: unknown = failure;
  while (root instanceof Error && root.cause !== undefined) root = root.cause;
  const reason = root instanceof Error ? root.message : String(root);
  return reason === "" || failure.message.includes(reason) ? undefined : reason;
}

export const usage = (message: string): Failure =>
  new Failure("E_USAGE", message, "Run `cropskit --help` for the commands and their options.");
