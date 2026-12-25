import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { Counter } from "../counter.tsx";
import {
  BREAKS,
  DAYS,
  isScenario,
  type Issue,
  type Report,
  type ScenarioId,
  VIEWS,
} from "../scenarios.ts";
import { useReport } from "../use-report.ts";
import { ADDED, APPKIT_LICENSE, Numbers } from "./numbers.tsx";
import { applyTheme, contrast, cssOf, DEFAULTS, JADE, type Scheme, type Theme } from "./theme.ts";

type Start = { scenario: ScenarioId; run: number };

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)";
const query = new URLSearchParams(location.search);

function firstStart(): Start {
  const scenario = query.get("scenario");
  return { scenario: isScenario(scenario) ? scenario : "form", run: Date.now() };
}

export function Lab(): ReactNode {
  const [{ scenario, run }, setStart] = useState(firstStart);
  const [scheme, setScheme] = useState<Scheme>(query.get("theme") === "dark" ? "dark" : "light");
  const [theme, setTheme] = useState<Record<Scheme, Theme>>();
  const [isPhone, setIsPhone] = useState(() => query.has("phone"));
  const stage = useRef<HTMLElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const demoWindow = useCallback(() => frame.current?.contentWindow, []);
  const report = useReport(demoWindow);

  const dress = (): void => {
    const page = frame.current?.contentDocument;
    // Between two pages, the document has no element yet. `onLoad` dresses the next one.
    if (page?.documentElement) applyTheme(page, scheme, theme?.[scheme]);
    const browser = frame.current?.contentWindow?.navigator;
    if (!browser) return;
    // The kit offers links to wallet apps on phones only.
    if (isPhone) Object.defineProperty(browser, "userAgent", { value: IPHONE, configurable: true });
    else Reflect.deleteProperty(browser, "userAgent");
  };
  useEffect(() => {
    dress();
    document.documentElement.className = scheme;
  });

  const go = (next: ScenarioId): void => {
    setStart({ scenario: next, run: Date.now() });
    // Below the cards on a phone, where nobody would see what they started.
    stage.current?.scrollIntoView({ block: "nearest" });
  };
  return (
    <div className="lab">
      <header className="brand">
        <p>
          <svg viewBox="0 0 26 20" aria-hidden="true">
            <path d="M0 0h12l2 4H2zm14 0h12l-2 4h-8zM4 8h18l-2 4H6zm4 8h10l-2 4h-6z" />
          </svg>
          cropskit
        </p>
        <Choice
          label="Appearance"
          options={{ light: "Light", dark: "Dark" }}
          value={scheme}
          onChange={setScheme}
        />
      </header>

      <main>
        <section className="hero">
          <p className="facts">MIT · wagmi 3 · React 19</p>
          <h1>The wallet button for wagmi 3.</h1>
          <p>
            As of 24 Dec 2026,{" "}
            <a href="https://github.com/rainbow-me/rainbowkit" target="_blank" rel="noreferrer">
              RainbowKit still needs wagmi 2
            </a>
            , and{" "}
            <a href={APPKIT_LICENSE} target="_blank" rel="noreferrer">
              AppKit has a proprietary license
            </a>
            . cropskit is MIT, adds {ADDED} to your page with WalletConnect included, and sends
            nothing anywhere until someone asks to connect.
          </p>
          <p>
            <a href="https://github.com/technophile-04/cropskit" target="_blank" rel="noreferrer">
              Get cropskit on GitHub
            </a>
          </p>
        </section>

        <section ref={stage} className="stage" aria-label="Live demo">
          <div className="bar">
            <Choice
              label="Width"
              options={{ desktop: "Desktop", phone: "Phone" }}
              value={isPhone ? "phone" : "desktop"}
              onChange={(width) => setIsPhone(width === "phone")}
            />
            <button
              type="button"
              className="outlined"
              onClick={() => frame.current?.contentWindow?.location.reload()}
            >
              Reload the page
            </button>
          </div>
          <div className="device" data-phone={isPhone}>
            {/* Our own page, which the lab restyles and reloads. A sandbox that allows both holds nothing. */}
            {/* react-doctor-disable-next-line react-doctor/iframe-missing-sandbox */}
            <iframe
              ref={frame}
              title="Demo app"
              src={`/preview.html?scenario=${scenario}&run=${run}`}
              onLoad={dress}
            />
          </div>
          <div className="bar">
            <Counter report={report} />
            {/* Not in the frame: many extensions, such as Rainbow and Phantom, stay out of those. */}
            <a href={`/preview.html?real&theme=${scheme}`}>Try it with my own wallet</a>
          </div>
          {query.has("lab") && <Views scenario={scenario} report={report} onGo={go} />}
        </section>

        <section className="breaks" aria-labelledby="breaks">
          <h2 id="breaks">Try what breaks in other kits</h2>
          <p>
            Each button sets up a real failure with a simulated wallet. Nothing here can touch real
            funds.
          </p>
          <ul>
            {listOf(BREAKS).map(([id, { title, elsewhere, issues, run: action, watch }]) => (
              <li key={id} className="card" data-current={scenario === id}>
                <h3>{title}</h3>
                <p>
                  {elsewhere}
                  {issues.map((issue) => (
                    <IssueLink key={issue.id} {...issue} />
                  ))}
                </p>
                <p className="watch">
                  <strong>Watch for</strong> {watch}
                </p>
                <div className="row">
                  <button
                    type="button"
                    className="outlined"
                    aria-pressed={scenario === id}
                    onClick={() => go(id)}
                  >
                    {action}
                  </button>
                  {id === "qr" && (
                    <button
                      type="button"
                      className="outlined"
                      disabled={report?.view !== "qr"}
                      onClick={() =>
                        frame.current?.contentWindow?.postMessage("scan", location.origin)
                      }
                    >
                      Scan it for me
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <h3>And on ordinary bad days</h3>
          <ul className="days">
            {listOf(DAYS).map(([id, { title, watch }]) => (
              <li key={id}>
                <button
                  type="button"
                  className="outlined"
                  aria-pressed={scenario === id}
                  onClick={() => go(id)}
                >
                  {title}
                </button>
                <span>{watch}</span>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <Numbers />
      <MakeItYours
        theme={(theme ?? DEFAULTS)[scheme]}
        isJade={theme === JADE}
        onJade={() => setTheme(theme === JADE ? undefined : JADE)}
        onChange={(change) => {
          const current = theme ?? DEFAULTS;
          setTheme({ ...current, [scheme]: { ...current[scheme], ...change } });
        }}
      />
      <footer>
        The wallets in the demo are simulated, and its phone pairs through a relay inside this page.
        Nothing reaches WalletConnect unless you use your own wallet.
      </footer>
    </div>
  );
}

const KIT_NAMES: Record<Issue["repo"], string> = {
  "rainbow-me/rainbowkit": "RainbowKit",
  "reown-com/appkit": "AppKit",
  "family/connectkit": "ConnectKit",
};

function IssueLink({ repo, id }: Issue): ReactNode {
  return (
    <>
      {" "}
      <a href={`https://github.com/${repo}/issues/${id}`} target="_blank" rel="noreferrer">
        {KIT_NAMES[repo]} #{id}
      </a>
    </>
  );
}

type ViewsProps = {
  scenario: ScenarioId;
  report: Report | undefined;
  onGo: (scenario: ScenarioId) => void;
};

/** For us: a shortcut to every view, and what the demo says about itself. */
function Views({ scenario, report, onGo }: ViewsProps): ReactNode {
  return (
    <>
      <nav aria-label="Views">
        {listOf(VIEWS).map(([id, { label }]) => (
          <button key={id} type="button" aria-pressed={scenario === id} onClick={() => onGo(id)}>
            {label}
          </button>
        ))}
      </nav>
      <p className="bar" data-debug="">
        <span>
          Sessions <output>{report?.sessions ?? "…"}</output>
        </span>
        <code>
          {report?.state ?? "loading"} / {report?.view ?? "form"}
        </code>
      </p>
    </>
  );
}

function listOf<Id extends string, Value>(record: Record<Id, Value>): [Id, Value][] {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- `Object.entries` forgets the keys.
  return Object.entries(record) as [Id, Value][];
}

type ChoiceProps<Id extends string> = {
  label: string;
  options: Record<Id, string>;
  value: Id;
  onChange: (id: Id) => void;
};

function Choice<Id extends string>({
  label,
  options,
  value,
  onChange,
}: ChoiceProps<Id>): ReactNode {
  return (
    <div className="choice" role="group" aria-label={label}>
      {listOf(options).map(([id, text]) => (
        <button key={id} type="button" aria-pressed={id === value} onClick={() => onChange(id)}>
          {text}
        </button>
      ))}
    </div>
  );
}

type MakeItYoursProps = {
  theme: Theme;
  isJade: boolean;
  onJade: () => void;
  onChange: (change: Partial<Theme>) => void;
};

function MakeItYours({ theme, isJade, onJade, onChange }: MakeItYoursProps): ReactNode {
  const ratio = contrast(theme.primary, theme.foreground);
  return (
    <section className="theme" aria-labelledby="theme">
      <div>
        <h2 id="theme">Make it yours.</h2>
        <p>Three CSS variables. Change them here, watch the demo, then copy them out.</p>
        <button type="button" className="outlined" aria-pressed={isJade} onClick={onJade}>
          Try another theme
        </button>
      </div>
      <div>
        <label className="token">
          Button color
          <input
            type="color"
            value={theme.primary}
            onChange={(event) => onChange({ primary: event.target.value })}
          />
        </label>
        <label className="token">
          Text on it
          <input
            type="color"
            value={theme.foreground}
            onChange={(event) => onChange({ foreground: event.target.value })}
          />
        </label>
        <label className="token">
          Corners
          <select
            value={theme.radius}
            onChange={(event) => onChange({ radius: event.target.value })}
          >
            {["0px", "4px", "10px", "16px"].map((radius) => (
              <option key={radius}>{radius}</option>
            ))}
          </select>
        </label>
      </div>
      <div>
        <pre>
          <code>{cssOf(theme)}</code>
        </pre>
        <p>
          Contrast {ratio.toFixed(1)}:1. {ratio >= 4.5 ? "Easy to read." : "Too low to read."}
        </p>
      </div>
    </section>
  );
}
