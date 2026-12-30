import { Fragment, useId, useState } from "react";
import { benchmarks, type Kit, kilobytes, metrics } from "../lib/benchmarks";
import "./benchmarks.css";

const { date, kits, idleSeconds, core, mobile, headless, headlessMobile, others } = benchmarks;
const largest = Math.max(...kits.map(({ kitOnly }) => kitOnly.jsLoaded));

function InitialBytes({ setups }: { setups: Kit[] }) {
  const [selected, select] = useState(0);
  const [hovered, setHovered] = useState<number>();
  const [focused, setFocused] = useState<number>();
  const preview = hovered ?? focused ?? selected;
  const current = setups[preview] ?? core;
  return (
    <>
      <div className="bench-bars">
        {setups.map(({ name, kitOnly }, index) => (
          <button
            type="button"
            key={name}
            aria-pressed={index === selected}
            data-preview={index === preview}
            onPointerEnter={() => setHovered(index)}
            onPointerLeave={() => setHovered(undefined)}
            onFocus={() => {
              setFocused(index);
              setHovered(undefined);
            }}
            onBlur={() => setFocused(undefined)}
            onClick={() => select(index)}
          >
            <span>{name}</span>
            <strong>{kilobytes(kitOnly.jsLoaded)}</strong>
            <svg aria-hidden="true" width="100%" height="12">
              <rect
                width={`${(100 * kitOnly.jsLoaded) / largest}%`}
                height="12"
                fill="currentColor"
              />
            </svg>
          </button>
        ))}
      </div>
      <div className="bench-readout" role="status">
        <strong>{current.name}</strong>
        <span>
          {current.kitOnly.jsLoaded.toLocaleString("en-US")} bytes gzipped over{" "}
          {current.kitOnly.baseline}
        </span>
        {current.note && <span>{current.note}</span>}
      </div>
    </>
  );
}

function IdleNetwork() {
  const [current, select] = useState<Kit>(core);
  const hosts = Object.entries(current.idle.hosts);
  return (
    <div className="bench-network">
      <div className="bench-kits" role="group" aria-label="Inspect outbound requests">
        {kits.map((kit) => (
          <button
            type="button"
            key={kit.name}
            aria-pressed={current === kit}
            onClick={() => select(kit)}
          >
            <span>{kit.name}</span>
            <strong>
              {kit.idle.requests}
              <span className="sr-only"> requests</span>
            </strong>
          </button>
        ))}
      </div>
      <div className="bench-trace" role="status">
        <div className="bench-origin">
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            aria-hidden="true"
          >
            <rect x="2" y="4" width="20" height="16" rx="2" />
            <path d="M2 9h20M5 6.5h2m1 0h2" />
          </svg>
          <strong>{current.name}</strong>
        </div>
        {hosts.length === 0 ? (
          <div className="bench-quiet">No external hosts</div>
        ) : (
          <ul>
            {hosts.map(([host, count]) => (
              <li key={host}>
                <span>{host}</span>
                <strong>{count}</strong>
              </li>
            ))}
          </ul>
        )}
        <div className="bench-total">
          {current.idle.requests} requests · {current.idle.webSockets} WebSockets
        </div>
      </div>
    </div>
  );
}

function Measurements() {
  return (
    <details className="bench-raw">
      <summary>All measurements · {date}</summary>
      {kits.map((kit) => (
        <div key={kit.name}>
          <strong>{kit.name}</strong> · {kit.kitOnly.baseline}
          <dl>
            {metrics.map(({ label, value }) => (
              <Fragment key={label}>
                <dt>{label}</dt>
                <dd>{value(kit)}</dd>
              </Fragment>
            ))}
          </dl>
        </div>
      ))}
    </details>
  );
}

type SwitchProps = {
  label: string;
  /** What to call it while off, and while on. */
  names: readonly [string, string];
  isOn: boolean;
  onChange: (isOn: boolean) => void;
};

function Switch({ label, names, isOn, onChange }: SwitchProps) {
  const id = useId();
  return (
    <div className="bench-option" role="group" aria-labelledby={id}>
      <span id={id}>{label}</span>
      <div className="bench-toggle">
        {names.map((name, index) => {
          const value = index === 1;
          return (
            <button
              type="button"
              key={name}
              aria-pressed={isOn === value}
              onClick={() => onChange(value)}
            >
              {name}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function Benchmarks() {
  const initialJs = useId();
  const idleNetwork = useId();
  const [isHeadless, setHeadless] = useState(false);
  const [hasWalletConnect, setWalletConnect] = useState(true);
  const [alone, paired] = isHeadless ? [headless, headlessMobile] : [core, mobile];
  const setups = [hasWalletConnect ? paired : alone, ...others];
  return (
    <div className="not-prose bench">
      <section aria-labelledby={initialJs}>
        <div className="bench-heading">
          <h3 id={initialJs}>Initial JavaScript</h3>
          <div className="bench-options">
            <Switch
              label="UI"
              names={["Prebuilt", "Headless"]}
              isOn={isHeadless}
              onChange={setHeadless}
            />
            <Switch
              label="WalletConnect"
              names={["Off", "On"]}
              isOn={hasWalletConnect}
              onChange={setWalletConnect}
            />
          </div>
        </div>
        <p>
          Extra gzipped JS compared with the same app without a kit. Select a bar for exact bytes
          and its baseline.
        </p>
        <InitialBytes setups={setups} />
      </section>
      <section aria-labelledby={idleNetwork}>
        <h3 id={idleNetwork}>Requests before Connect</h3>
        <p>
          External requests in {idleSeconds} seconds on an idle page. Select a kit to inspect each
          host.
        </p>
        <IdleNetwork />
      </section>
      <Measurements />
    </div>
  );
}
