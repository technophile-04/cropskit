import { useConnectDialog, useWallet, type WalletOption } from "@cropskit/react";
import type { ReactNode } from "react";
import { DemoStage, Readout } from "@/components/demo-stage";
import { demoApp } from "@/lib/sandbox/demo-app";
import { Sandbox } from "@/lib/sandbox/sandbox";
import { WalletControls } from "./wallet-controls";

/** The controls of the page, next to what the two hooks return. */
export default function Headless(): ReactNode {
  return <Sandbox create={demoApp}>{({ scan }) => <Controls onScan={scan} />}</Sandbox>;
}

function Controls({ onScan }: { onScan: () => void }): ReactNode {
  const wallet = useWallet();
  const dialog = useConnectDialog();
  return (
    <DemoStage
      output={
        <div className="preview-readouts">
          <Readout label="WalletState">{jsonOf(wallet)}</Readout>
          <Readout label="ConnectView">{jsonOf(dialog.view)}</Readout>
        </div>
      }
      note="Plain buttons, with no component of @cropskit/ui. Wallets and chains are cut down to their names here."
    >
      <div className="preview-plain">
        <WalletControls dialog={dialog} />
        {dialog.isOpen && dialog.view.name === "qr" && (
          <button type="button" onClick={onScan}>
            Simulate phone scan
          </button>
        )}
      </div>
    </DemoStage>
  );
}

const isNamed = (value: unknown): value is { name: string } =>
  typeof value === "object" && value !== null && "name" in value;

/** Leaves out what nobody can read, such as the methods of a connector. */
function shorten(key: string, value: unknown): unknown {
  if ((key === "connector" || key === "chain") && isNamed(value)) return value.name;
  if (key === "wallets" && Array.isArray(value))
    return value.map(({ connector }: WalletOption) => connector.name);
  if (key === "uri" && typeof value === "string") return `${value.slice(0, 20)}…`;
  return value;
}

function jsonOf(value: unknown): string {
  const short = JSON.stringify(value, shorten);
  return print(JSON.parse(short));
}

/** As many characters as a phone has room for. */
const WIDTH = 34;

/** Like `JSON.stringify`, but keeps what fits on one line there, after its indent and its key. */
function print(value: unknown, indent = "", key = ""): string {
  const line = key + JSON.stringify(value, undefined, 1).replaceAll(/\n\s*/g, " ");
  if (typeof value !== "object" || value === null || indent.length + line.length <= WIDTH)
    return indent + line;
  const inner = `${indent}  `;
  const parts = Array.isArray(value)
    ? value.map((item) => print(item, inner))
    : Object.entries(value).map(([name, item]) => print(item, inner, `"${name}": `));
  const [start, end] = Array.isArray(value) ? "[]" : "{}";
  return `${indent}${key}${start}\n${parts.join(",\n")}\n${indent}${end}`;
}
