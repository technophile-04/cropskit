import { type ReactNode, useEffect, useRef, useState } from "react";
import { BUGS, isScenario, type Report, type ScenarioId, SCENARIOS, VIEWS } from "../scenarios.ts";
import { applyTheme, contrast, DEFAULTS, JADE, type Scheme, type Theme } from "./theme.ts";

type Start = { scenario: ScenarioId; run: number; projectId: string; isReal: boolean };

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)";

function firstStart(): Start {
  const query = new URLSearchParams(location.search);
  const scenario = query.get("scenario");
  return {
    scenario: isScenario(scenario) ? scenario : "form",
    run: Date.now(),
    projectId: "",
    isReal: query.has("real"),
  };
}

function addressOf({ scenario, run, projectId, isReal }: Start): string {
  const query = new URLSearchParams({ scenario, run: String(run) });
  if (projectId) query.set("projectId", projectId);
  if (isReal) query.set("real", "");
  return `/preview.html?${query}`;
}

function firstScheme(): Scheme {
  return new URLSearchParams(location.search).get("theme") === "dark" ? "dark" : "light";
}

export function Lab(): ReactNode {
  const [start, setStart] = useState(firstStart);
  const [report, setReport] = useState<Report>();
  const [scheme, setScheme] = useState<Scheme>(firstScheme);
  const [theme, setTheme] = useState<Record<Scheme, Theme>>();
  const [isPhone, setIsPhone] = useState(() => new URLSearchParams(location.search).has("phone"));
  const frame = useRef<HTMLIFrameElement>(null);

  const dress = (): void => {
    const page = frame.current?.contentDocument;
    if (page) applyTheme(page, scheme, theme?.[scheme]);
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
  useEffect(() => {
    const onMessage = ({ origin, source, data }: MessageEvent<Report>): void => {
      if (origin === location.origin && source === frame.current?.contentWindow) setReport(data);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  const go = (change: Partial<Start>): void =>
    setStart((current) => ({ ...current, isReal: false, ...change, run: Date.now() }));
  const { scenario, isReal } = start;
  return (
    <div className="lab">
      <header className="brand">
        <h1>
          <svg viewBox="0 0 26 20" aria-hidden="true">
            <path d="M0 0h12l2 4H2zm14 0h12l-2 4h-8zM4 8h18l-2 4H6zm4 8h10l-2 4h-6z" />
          </svg>
          cropskit <span>/</span> <small>Bug Lab</small>
        </h1>
        <p className="proof" data-ok={report?.requests === 0}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 3 5 6v5c0 4.5 3 8.3 7 10 4-1.7 7-5.5 7-10V6zm-3 9 2 2 4-4" />
          </svg>
          Pre-intent requests: <output>{report?.requests ?? "…"}</output>
        </p>
        <Choice
          label="Appearance"
          options={{ light: "Light", dark: "Dark" }}
          value={scheme}
          onChange={setScheme}
        />
        <button
          type="button"
          className="outlined"
          onClick={() => {
            setTheme(undefined);
            setIsPhone(false);
            go({ scenario: "form", projectId: "" });
          }}
        >
          Reset
        </button>
      </header>

      <section className="panel stage" aria-label="Live preview">
        <div className="bar">
          <h2>Live preview</h2>
          <Choice
            label="Width"
            options={{ desktop: "Desktop", phone: "320 px" }}
            value={isPhone ? "phone" : "desktop"}
            onChange={(width) => setIsPhone(width === "phone")}
          />
        </div>
        <nav aria-label="Views">
          {listOf(VIEWS).map(([id, { label }]) => (
            <button
              key={id}
              type="button"
              aria-pressed={!isReal && scenario === id}
              onClick={() => go({ scenario: id })}
            >
              {label}
            </button>
          ))}
        </nav>
        <div className="device" data-phone={isPhone}>
          <iframe ref={frame} title="Demo app" src={addressOf(start)} onLoad={dress} />
        </div>
        <footer className="bar">
          <p>
            Sessions <output>{report?.sessions ?? "…"}</output>
          </p>
          <code>
            {report?.state ?? "loading"} / {report?.view ?? "form"}
          </code>
        </footer>
      </section>

      <aside>
        <section className="panel" aria-labelledby="hostile">
          <h2 id="hostile">Hostile Wallets</h2>
          <p>Run a failure against the live form.</p>
          <ul>
            {listOf(BUGS).map(([id, { label }]) => (
              <li key={id}>
                <button
                  type="button"
                  aria-pressed={!isReal && scenario === id}
                  onClick={() => go({ scenario: id })}
                >
                  {label}
                </button>
              </li>
            ))}
          </ul>
          <p role="status">
            {isReal
              ? "Only the wallets in this browser. Nothing is simulated."
              : SCENARIOS[scenario].note}
          </p>
          <div className="row">
            <button
              type="button"
              className="outlined"
              onClick={() => frame.current?.contentWindow?.location.reload()}
            >
              Reload demo
            </button>
            <button
              type="button"
              className="outlined"
              aria-pressed={isReal}
              onClick={() => go({ isReal: !isReal })}
            >
              Use my wallets
            </button>
          </div>
        </section>

        <ThemeTokens
          theme={(theme ?? DEFAULTS)[scheme]}
          isJade={theme === JADE}
          onJade={() => setTheme(theme === JADE ? undefined : JADE)}
          onChange={(change) => {
            const current = theme ?? DEFAULTS;
            setTheme({ ...current, [scheme]: { ...current[scheme], ...change } });
          }}
        />

        <section className="panel" aria-labelledby="relay">
          <h2 id="relay">Pairing</h2>
          <p>
            {start.projectId
              ? "Codes go through WalletConnect’s relay. Scan one with your phone."
              : "Codes go through a relay inside this page, and so does the phone."}
          </p>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const projectId = new FormData(event.currentTarget).get("projectId");
              go({
                scenario: "qr",
                projectId: typeof projectId === "string" ? projectId.trim() : "",
              });
            }}
          >
            <label>
              Project ID for the real relay
              <input name="projectId" autoComplete="off" spellCheck={false} />
            </label>
            <div className="row">
              <button type="submit" className="outlined">
                Show a code
              </button>
              <button
                type="button"
                className="outlined"
                disabled={start.projectId !== "" || report?.view !== "qr"}
                onClick={() => frame.current?.contentWindow?.postMessage("scan", location.origin)}
              >
                Scan with phone
              </button>
            </div>
          </form>
        </section>
      </aside>
      <p className="fine-print">
        Local simulation. No live wallets or funds, unless you use your own.
      </p>
    </div>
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

type ThemeTokensProps = {
  theme: Theme;
  isJade: boolean;
  onJade: () => void;
  onChange: (change: Partial<Theme>) => void;
};

function ThemeTokens({ theme, isJade, onJade, onChange }: ThemeTokensProps): ReactNode {
  const ratio = contrast(theme.primary, theme.foreground);
  return (
    <section className="panel" aria-labelledby="tokens">
      <div className="title">
        <h2 id="tokens">Theme tokens</h2>
        <button type="button" className="outlined" aria-pressed={isJade} onClick={onJade}>
          Try jade
        </button>
      </div>
      <p>
        Three <code>--cropskit-*</code> values, changed live.
      </p>
      <label className="token">
        <code>primary</code>
        <code>{theme.primary}</code>
        <input
          type="color"
          value={theme.primary}
          onChange={(event) => onChange({ primary: event.target.value })}
        />
      </label>
      <label className="token">
        <code>primary-foreground</code>
        <code>{theme.foreground}</code>
        <input
          type="color"
          value={theme.foreground}
          onChange={(event) => onChange({ foreground: event.target.value })}
        />
      </label>
      <label className="token">
        <code>radius</code>
        <select value={theme.radius} onChange={(event) => onChange({ radius: event.target.value })}>
          {["0px", "4px", "10px", "16px"].map((radius) => (
            <option key={radius}>{radius}</option>
          ))}
        </select>
      </label>
      <p>
        Button contrast {ratio.toFixed(2)}:1. {ratio >= 4.5 ? "Passes AA." : "Too low to read."}
      </p>
    </section>
  );
}
