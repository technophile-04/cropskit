import { VERSION } from "@cropskit/core/config";
import { Wallet } from "./wallet";

export default function Page() {
  return (
    <main data-server-version={VERSION}>
      <Wallet />
    </main>
  );
}
