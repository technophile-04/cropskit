export type FailureCode =
  | "E_USAGE"
  | "E_NODE_UNREACHABLE"
  | "E_NOT_LOCAL_NODE"
  | "E_RESET_UNSUPPORTED"
  | "E_RPC_FAILED"
  | "E_NOT_A_PROJECT"
  | "E_INSTALL_FAILED";

/** Something that kept a command from doing its work. `remediation` says what to do about it. */
export class Failure extends Error {
  override readonly name = "Failure";
  readonly code: FailureCode;
  readonly remediation: string;

  constructor(code: FailureCode, message: string, remediation: string) {
    super(message);
    this.code = code;
    this.remediation = remediation;
  }
}

export const usage = (message: string): Failure =>
  new Failure("E_USAGE", message, "Run `cropskit --help` for the commands and their options.");
