import "@cropskit/ui/styles.css";
import { useConnectDialog } from "@cropskit/react";
import { useCapabilities } from "@cropskit/react/capabilities";
import { ConnectButton, NetworkSwitcher } from "@cropskit/ui";
import { type ReactNode, type RefObject, useEffect, useRef } from "react";
import type { Config } from "wagmi";
import { base, mainnet } from "wagmi/chains";
import { WalletPanels } from "@/components/wallet-panels";
import { Sandbox } from "@/lib/sandbox/sandbox";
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
  return <Sandbox create={SETUPS[props.id]}>{(setup) => <App {...props} setup={setup} />}</Sandbox>;
}

function App({ id, recorder, portal, setup }: Props & { setup: Setup }): ReactNode {
  const { config, play } = setup;
  const root = useRef<HTMLDivElement>(null);
  const dialog = useConnectDialog();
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
    <div ref={root} className="lab-app">
      <header>
        <strong>Your app</strong>
        <ConnectButton showBalance portalContainer={portal} />
      </header>
      <WalletPanels dialog={dialog} showBalance />
      <NetworkSwitcher chainId={mainnet.id} />
      {id === "capabilities" && <Abilities />}
    </div>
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
