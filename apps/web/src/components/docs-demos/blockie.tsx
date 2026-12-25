import "@cropskit/ui/styles.css";
import { type ReactNode, useState } from "react";
import { Choice } from "@/components/choice";
import { DemoStage } from "@/components/demo-stage";
import { LOCAL_ACCOUNT, PHONE_ACCOUNT, VITALIK } from "@/lib/sandbox/demo-chain";
import { Avatar } from "./avatar";

const ADDRESSES = {
  [VITALIK]: { name: "0xd8dA…6045" },
  [LOCAL_ACCOUNT]: { name: "0xf39F…2266" },
  [PHONE_ACCOUNT]: { name: "0x7099…79C8" },
};

/** The `Avatar` of the page. */
export default function BlockieDemo(): ReactNode {
  const [address, setAddress] = useState<keyof typeof ADDRESSES>(VITALIK);
  return (
    <DemoStage
      controls={
        <Choice label="address" options={ADDRESSES} value={address} onChange={setAddress} />
      }
      note="The same address always gives the same picture."
    >
      <Avatar address={address} />
    </DemoStage>
  );
}
