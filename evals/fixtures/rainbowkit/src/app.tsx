import { ConnectButton } from "@rainbow-me/rainbowkit";
import { useAccount } from "wagmi";
import { Providers } from "./providers";
import { WalletButton } from "./wallet-button";

function Status() {
  const { address } = useAccount();
  return <p>{address ?? "Not connected"}</p>;
}

export function App() {
  return (
    <Providers>
      <ConnectButton />
      <WalletButton />
      <Status />
    </Providers>
  );
}
