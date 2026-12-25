import "@cropskit/ui/styles.css";
import { useConnectDialog } from "@cropskit/react";
import { useCapabilities } from "@cropskit/react/capabilities";
import { AccountPanel, ConnectButton, ConnectPanel, NetworkSwitcher } from "@cropskit/ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import { type Config, WagmiProvider } from "wagmi";
import { base, mainnet } from "wagmi/chains";
import type { Recorder, Sight } from "./recorder";
import type { ScenarioId } from "./scenarios";
import { type Pilot, type Setup, SETUPS, STILL_WAITING } from "./setups";

type Props = {
  id: ScenarioId;
  recorder: Recorder;
  /** Where dialogs go, inside the themed part of the page. */
  portal: RefObject<HTMLElement | null>;
};

/** One app with one Hostile Wallet, which plays itself. Give it another `key` for each run. */
export default function LabRun(props: Props): ReactNode {
  const { id } = props;
  const [setup, setSetup] = useState<Setup>();
  // Not while rendering: React may start a render over, and a wallet that nobody disposes of stays on
  // the page, where it keeps the next one from being heard.
  useEffect(() => {
    const next = SETUPS[id]();
    setSetup(next);
    return next.dispose;
  }, [id]);
  return setup && <App {...props} setup={setup} />;
}

function App({ id, recorder, portal, setup }: Props & { setup: Setup }): ReactNode {
  const { config, play } = setup;
  const [queryClient] = useState(() => new QueryClient());
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const app = root.current;
    if (!app) return undefined;
    const run = new AbortController();
    const stopWatching = watch(app, config, recorder);
    void play(pilotOf(app, run.signal)).then(
      () => settle(run.signal).then(recorder.finish, ignore),
      ignore,
    );
    return () => {
      run.abort();
      stopWatching();
    };
  }, [config, play, recorder]);
  return (
    <WagmiProvider config={config} reconnectOnMount={false}>
      <QueryClientProvider client={queryClient}>
        <div ref={root} className="lab-app">
          <header>
            <strong>Your app</strong>
            <ConnectButton showBalance portalContainer={portal} />
          </header>
          <WalletPanels />
          <NetworkSwitcher chainId={mainnet.id} />
          {id === "capabilities" && <Abilities />}
        </div>
      </QueryClientProvider>
    </WagmiProvider>
  );
}

/** The dialog and the account of the kit, laid out in the page, where a visitor sees every step. */
function WalletPanels(): ReactNode {
  const dialog = useConnectDialog();
  return (
    <>
      <ConnectPanel dialog={dialog} />
      {/* The other panel first says that it worked. */}
      {!dialog.isOpen && <AccountPanel showBalance />}
    </>
  );
}

/** A run that was replaced by the next one has nothing left to say. */
const ignore = (): void => undefined;

/** Long enough for anything that is still on its way to show up. */
const settle = (signal: AbortSignal): Promise<void> => sleep(1_500, signal);

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      reject(signal.reason);
    });
  });
}

/** Texts too, because a panel changes its words in place. */
const CHANGES = { subtree: true, childList: true, attributes: true, characterData: true };

/** The first element that matches and has this text, as soon as there is one. */
function appear(
  app: Element,
  selector: string,
  signal: AbortSignal,
  text = "",
): Promise<HTMLElement> {
  return new Promise((resolve, reject) => {
    const observer = new MutationObserver(look);
    function look(): void {
      const found = app.querySelector<HTMLElement>(selector);
      if (!found?.textContent.includes(text)) return;
      observer.disconnect();
      resolve(found);
    }
    observer.observe(app, CHANGES);
    signal.addEventListener("abort", () => {
      observer.disconnect();
      reject(signal.reason);
    });
    look();
  });
}

const pilotOf = (app: Element, signal: AbortSignal): Pilot => ({
  async click(selector) {
    const target = await appear(app, selector, signal);
    target.click();
  },
  async see(selector, text) {
    await appear(app, selector, signal, text);
  },
  sleep: (ms) => sleep(ms, signal),
});

function watch(app: Element, config: Config, recorder: Recorder): () => void {
  const look = (): void => recorder.record(sightOf(app, config));
  const observer = new MutationObserver(look);
  observer.observe(app, CHANGES);
  look();
  return () => observer.disconnect();
}

function sightOf(app: Element, config: Config): Sight {
  const slot = (name: string): HTMLElement | null =>
    app.querySelector<HTMLElement>(`[data-slot="${name}"]`);
  const button = slot("connect-button")?.dataset.state ?? "";
  const panel = slot("connect-panel") ?? slot("account-panel");
  const abilities = app.querySelector<HTMLElement>("[data-abilities]")?.dataset;
  return {
    button,
    view: panel?.dataset.view ?? "",
    error: panel?.dataset.errorCode,
    isDelayed: slot("status")?.textContent.includes(STILL_WAITING) ?? false,
    wallets: app.querySelectorAll('[data-slot="wallet-option"]').length,
    // While it loads, `wagmi` keeps a stand-in for the session that it is looking for.
    sessions: button === "loading" ? 0 : config.state.connections.size,
    offersNetwork: slot("switch") !== null,
    abilities: abilities?.abilities,
    isBaseApart: abilities?.base === "apart",
  };
}

const CHAINS = [mainnet, base];

/** What `useCapabilities` makes of the answer, per network. */
function Abilities(): ReactNode {
  const onMainnet = useCapabilities({ chainId: mainnet.id });
  const onBase = useCapabilities({ chainId: base.id });
  if (onMainnet.status !== "ready" || onBase.status !== "ready") return null;
  const has = [onMainnet, onBase].map(({ atomic, hasPaymaster }) => ({
    batches: atomic === "supported",
    hasPaymaster,
  }));
  const [first, second] = has;
  return (
    <table
      className="lab-abilities"
      data-abilities={first?.batches && first.hasPaymaster ? "both" : "some"}
      data-base={second?.batches && !second.hasPaymaster ? "apart" : "same"}
    >
      <thead>
        <tr>
          <th scope="col">Network</th>
          <th scope="col">Atomic batches</th>
          <th scope="col">Paymaster</th>
        </tr>
      </thead>
      <tbody>
        {CHAINS.map(({ id, name }, index) => (
          <tr key={id}>
            <th scope="row">{name}</th>
            <td>{has[index]?.batches ? "Yes" : "No"}</td>
            <td>{has[index]?.hasPaymaster ? "Yes" : "No"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
