import { metaMask, rabby, rainbow } from "@cropskit/walletconnect/catalog";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { LocalMint } from "./local-mint";

export function Bento(): ReactNode {
  return (
    <section className="seam bento" aria-label="What you get">
      <div className="px-4 py-10 sm:px-8 sm:py-14">
        <h2 className="text-3xl font-semibold tracking-[-0.03em] text-balance sm:text-4xl">
          A burner wallet for you and your coding agent.
        </h2>
        <p className="mt-4 max-w-[76ch] text-fd-muted-foreground text-pretty">
          <code>devWallet</code> auto-approves transactions on Anvil and Hardhat without extensions
          or popups. Use the CLI to fund it with ETH or impersonate an address, then send a real
          transaction through your frontend and check the contract state.{" "}
          <Link to="/docs/$" params={{ _splat: "learn/testing-and-dev-wallet" }} hash="dev-wallet">
            Set up a burner wallet →
          </Link>
        </p>
        <LocalMint />
      </div>
      <div className="grid border-t md:grid-cols-2">
        <div className="px-4 py-10 sm:px-8 md:row-span-3 md:grid md:grid-rows-subgrid md:border-e">
          <h2 className="text-2xl font-semibold tracking-[-0.025em] text-balance">
            Customizable UI you can own
          </h2>
          <p className="mt-3 text-fd-muted-foreground text-pretty">
            <code>{"<ConnectButton />"}</code> inherits your shadcn/ui theme. Copy the source into
            your app or build your own dialog with <code>useConnectDialog</code>.
          </p>
          <ButtonTheme />
        </div>
        <div className="border-t px-4 py-10 sm:px-8 md:row-span-3 md:grid md:grid-rows-subgrid md:border-t-0">
          <h2 className="text-2xl font-semibold tracking-[-0.025em] text-balance">
            Reliable on wagmi v3 by default
          </h2>
          <p className="mt-3 text-fd-muted-foreground text-pretty">
            Your header and forms read from one wagmi store. Each EIP-6963 wallet appears once, and
            only the last-used wallet gets up to 3 seconds to reconnect. On a first visit, cropskit
            makes no wallet requests.
          </p>
          <SharedAccount />
        </div>
      </div>
    </section>
  );
}

function ButtonTheme(): ReactNode {
  return (
    <div className="button-theme">
      <div className="button-guides">
        <span role="img" aria-label="Connect wallet" className="button-sample">
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M17 7V3H5a2 2 0 0 0 0 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5m14 9v.01" />
          </svg>
          Connect wallet
        </span>
      </div>
      <div className="sample-tokens">
        <fieldset>
          <legend>--primary</legend>
          {["Purple", "Green", "Neutral"].map((color) => (
            <label key={color}>
              <input
                type="radio"
                name="sample-primary"
                value={color}
                defaultChecked={color === "Purple"}
                aria-label={color}
              />
              <i />
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend>--radius</legend>
          {["0rem", "0.5rem", "2rem"].map((radius) => (
            <label key={radius}>
              <input
                type="radio"
                name="sample-radius"
                value={radius}
                defaultChecked={radius === "0rem"}
              />
              <span>{radius}</span>
            </label>
          ))}
        </fieldset>
      </div>
    </div>
  );
}

function SharedAccount(): ReactNode {
  return (
    <div className="shared-account">
      <svg
        viewBox="0 0 394 184"
        className="w-full max-w-[28rem]"
        role="img"
        aria-label="Rabby, MetaMask and Rainbow share one wagmi store. The header and send form read the same address."
        fill="none"
      >
        <g stroke="var(--color-fd-muted-foreground)">
          <path d="M38 32h32l36 60-36 60H38M38 92h84M202 92h18l25-40h26m-51 40 25 40h26" />
          <circle cx="106" cy="92" r="3" fill="var(--paper)" />
          <circle cx="220" cy="92" r="3" fill="var(--paper)" />
        </g>
        {[rabby, metaMask, rainbow].map((wallet, i) => (
          <image key={wallet.id} x="6" y={16 + i * 60} width="32" height="32" href={wallet.icon} />
        ))}
        <g stroke="var(--violet)">
          <path d="M122 64h80v62h-80z" fill="var(--violet)" />
          <path d="M122 59h80v62h-80z" fill="var(--tint)" />
          <path d="M122 54h80v62h-80z" fill="var(--paper)" />
        </g>
        <text x="162" y="91" fill="currentColor" textAnchor="middle" fontWeight="600" fontSize="18">
          wagmi
        </text>
        {["Header", "Send form"].map((view, i) => (
          <g key={view} transform={`translate(270 ${22 + i * 80})`}>
            <path d="M0 0h118v60H0Z" fill="var(--paper)" stroke="var(--color-fd-border)" />
            <text x="11" y="21" fill="var(--color-fd-muted-foreground)" fontSize="14">
              {view}
            </text>
            <circle cx="17" cy="40" r="5" fill="var(--jade)" />
            <text x="30" y="45" fill="currentColor" className="font-mono" fontSize="14">
              0x34…fDF3
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}
