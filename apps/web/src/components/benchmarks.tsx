import { useState } from "react";
import { benchmarks, kilobytes } from "@/lib/benchmarks";
import "./benchmarks.css";

const { date, kits, idleSeconds, core, mobile, others } = benchmarks;
const largest = Math.max(...kits.map(({ kitOnly }) => kitOnly.jsLoaded));
type Kit = (typeof kits)[number];

function InitialBytes({ setups }: { setups: Kit[] }) {
  const [selected, select] = useState(0);
  const [preview, setPreview] = useState<number>();
  const current = setups[preview ?? selected] ?? core;
  return (
    <>
      <div className="bench-bars">
        {setups.map(({ name, kitOnly }, index) => (
          <button
            type="button"
            key={name}
            aria-pressed={index === selected}
            data-preview={index === (preview ?? selected)}
            onPointerEnter={() => setPreview(index)}
            onPointerLeave={() => setPreview(undefined)}
            onFocus={() => setPreview(index)}
            onBlur={() => setPreview(undefined)}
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
        {(current === core || current === mobile) && (
          <span>Includes Base UI dialogs, popovers and focus management.</span>
        )}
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
      {kits.map(({ name, kitOnly, idle, nodeModules }) => (
        <div key={name}>
          <strong>{name}</strong> · {kitOnly.baseline}
          <dl>
            <dt>Initial JS</dt>
            <dd>{kitOnly.jsLoaded.toLocaleString("en-US")} B</dd>
            <dt>JS including lazy chunks</dt>
            <dd>{kitOnly.jsTotal.toLocaleString("en-US")} B</dd>
            <dt>Initial CSS</dt>
            <dd>
              {kilobytes(kitOnly.cssLoaded)} ({kitOnly.cssLoaded} B)
            </dd>
            <dt>Installed packages</dt>
            <dd>{nodeModules.packages}</dd>
            <dt>HTTP requests / WebSockets</dt>
            <dd>
              {idle.requests} / {idle.webSockets}
            </dd>
          </dl>
        </div>
      ))}
    </details>
  );
}

export function Benchmarks() {
  const [withWalletConnect, setWithWalletConnect] = useState(false);
  const setups = [withWalletConnect ? mobile : core, ...others];
  return (
    <div className="not-prose bench">
      <section aria-labelledby="initial-js">
        <div className="bench-heading">
          <h3 id="initial-js">Initial JavaScript</h3>
          <div className="bench-toggle" role="group" aria-label="cropskit setup">
            <button
              type="button"
              aria-pressed={!withWalletConnect}
              onClick={() => setWithWalletConnect(false)}
            >
              Core + UI
            </button>
            <button
              type="button"
              aria-pressed={withWalletConnect}
              onClick={() => setWithWalletConnect(true)}
            >
              + WalletConnect
            </button>
          </div>
        </div>
        <p>
          Extra gzipped JS compared with the same app without a kit. Select a bar for exact bytes
          and its baseline.
        </p>
        <InitialBytes setups={setups} />
      </section>
      <section aria-labelledby="idle-network">
        <h3 id="idle-network">Requests before Connect</h3>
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
