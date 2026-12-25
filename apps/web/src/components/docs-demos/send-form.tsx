import { NetworkSwitcher } from "@cropskit/ui";
import { base } from "wagmi/chains";

export function SendForm() {
  return (
    <form>
      <NetworkSwitcher chainId={base.id} /> {/* [!code focus] */}
      <label>
        Amount <input name="amount" />
      </label>
    </form>
  );
}
