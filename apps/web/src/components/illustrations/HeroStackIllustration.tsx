import { metaMask, rabby, rainbow } from "@cropskit/walletconnect/catalog";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { LOGOS } from "@/components/brand/logo-paths";
import { Mark } from "@/components/brand/mark";
import { FUND_SAMPLE, type Value } from "./fund-sample";
import "./illustrations.css";

const styles = [
  ["sharp", "Sharp"],
  ["soft", "Soft"],
  ["win95", "Win95"],
  ["cmd", "⌘K"],
] as const;
const lenses = [
  ["ui", "UI"],
  ["source", "Source"],
  ["dev", "Dev"],
  ["eip", "EIP-6963"],
] as const;

type Lens = (typeof lenses)[number][0];
type UiStyle = (typeof styles)[number][0];
type Frame = `ui-${UiStyle}` | Exclude<Lens, "ui">;
type Playback = { mode: "auto" | "locked" | "reduced"; lens: Lens; uiStyle: UiStyle };

function advance(current: Playback): Playback {
  if (current.lens === "ui") {
    const next = styles[styles.findIndex(([id]) => id === current.uiStyle) + 1];
    if (next) return { ...current, uiStyle: next[0] };
  }
  const next = lenses[lenses.findIndex(([id]) => id === current.lens) + 1];
  return { ...current, lens: next?.[0] ?? "ui", uiStyle: "sharp" };
}

export function HeroStackIllustration(): ReactNode {
  const [{ mode, lens, uiStyle }, setPlayback] = useState<Playback>({
    mode: "auto",
    lens: "ui",
    uiStyle: "sharp",
  });
  const frame: Frame = lens === "ui" ? `ui-${uiStyle}` : lens;
  const activeLens = useRef<HTMLButtonElement>(null);
  const resumeButton = useRef<HTMLButtonElement>(null);
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const live = mode === "auto" && !hover && !focus;

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    function update() {
      if (query.matches) {
        // Reduced motion removes Resume, which may still have keyboard focus.
        if (resumeButton.current === document.activeElement) activeLens.current?.focus();
        if (activeLens.current === document.activeElement) setFocus(true);
      }
      setPlayback((current) => ({ ...current, mode: query.matches ? "reduced" : "auto" }));
    }
    if (query.matches) update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!live) return undefined;
    const timer = window.setTimeout(() => setPlayback(advance), lens === "ui" ? 1500 : 3000);
    return () => window.clearTimeout(timer);
  }, [lens, uiStyle, live]);

  function select(next: Lens, style = uiStyle) {
    setPlayback({ mode: mode === "reduced" ? "reduced" : "locked", lens: next, uiStyle: style });
  }
  function resume() {
    // Transfer focus before clearing the pause triggered by the lens's focus event.
    activeLens.current?.focus();
    setFocus(false);
    setHover(false);
    setPlayback({ mode: "auto", lens, uiStyle });
  }

  const ui = lens === "ui";
  return (
    <div
      className="ck-crop"
      data-frame={frame}
      data-paused={live ? undefined : "true"}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") setHover(true);
      }}
      onPointerLeave={() => setHover(false)}
      onFocus={() => setFocus(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocus(false);
      }}
    >
      <CropFrame frame={frame} live={live} />
      <div className="ck-crop-controls">
        <div role="group" aria-label="Preview feature">
          {lenses.map(([id, label]) => (
            <button
              key={id}
              type="button"
              ref={lens === id ? activeLens : undefined}
              aria-pressed={lens === id}
              onClick={() => select(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <div role="group" aria-label="Wallet picker style" className="ck-crop-styles" hidden={!ui}>
          {ui &&
            styles.map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={uiStyle === id}
                onClick={() => select("ui", id)}
              >
                {label}
              </button>
            ))}
        </div>
        {mode === "locked" && (
          <button ref={resumeButton} className="ck-crop-resume" type="button" onClick={resume}>
            Resume
          </button>
        )}
      </div>
      <p className="ck-crop-note">
        {lens === "ui" && "Choose a wallet picker that fits your app."}
        {lens === "source" && "Edit the wallet dialog alongside your own components."}
        {lens === "dev" && "Fund a local account from your terminal."}
        {lens === "eip" && (
          <>
            <a href="https://eips.ethereum.org/EIPS/eip-6963" target="_blank" rel="noreferrer">
              EIP-6963
            </a>{" "}
            discovers browser wallets by ID so extensions never collide.
          </>
        )}
      </p>
    </div>
  );
}

const frames = {
  "ui-sharp": {
    w: 264,
    h: 214,
    tag: "01 / UI · SHARP",
    foot: "Square corners with a 45° cut button",
    label: "Wallet picker in the sharp style showing Rabby, MetaMask, and WalletConnect.",
  },
  "ui-soft": {
    w: 272,
    h: 210,
    tag: "01 / UI · SOFT",
    foot: "Matches your shadcn theme",
    label: "Wallet picker in the soft style showing MetaMask, Rainbow, and WalletConnect.",
  },
  "ui-win95": {
    w: 264,
    h: 214,
    tag: "01 / UI · WIN95",
    foot: "Custom CSS skin, same wallet flow",
    label: "Windows 95 wallet picker showing Rabby, MetaMask, and WalletConnect.",
  },
  "ui-cmd": {
    w: 312,
    h: 180,
    tag: "01 / UI · ⌘K",
    foot: "Headless palette on useConnectDialog()",
    label: "Command palette with Rabby selected above Rainbow and MetaMask.",
  },
  source: {
    w: 332,
    h: 194,
    tag: "02 / SHADCN SOURCE",
    foot: "Copy component TSX into your repo",
    label: "Editable TypeScript source for a wallet dialog built with shadcn.",
  },
  dev: {
    w: 356,
    h: 164,
    tag: "03 / LOCAL DEV + CLI",
    foot: "devWallet burner and JSON CLI for Anvil",
    label: "The cropskit CLI funds a local Anvil account and shows its balance in JSON.",
  },
  eip: {
    w: 336,
    h: 204,
    tag: "04 / EIP-6963 · SINGLE STORE",
    foot: "0 requests on load · 3s reconnect limit",
    label: "Rabby, MetaMask, and Privy share one wagmi store. Late popups are ignored.",
  },
};

function CropFrame({ frame, live }: { frame: Frame; live: boolean }): ReactNode {
  const grid = useId();
  const { w, h, tag, foot, label } = frames[frame];
  return (
    <svg viewBox="0 0 480 356" role="img" aria-label={label} fill="none" fontSize="11.5">
      <defs>
        <pattern id={grid} width="16" height="16" patternUnits="userSpaceOnUse">
          <rect width="1.5" height="1.5" fill="var(--ck-line)" />
        </pattern>
      </defs>
      <rect x="10" y="10" width="460" height="336" fill={`url(#${grid})`} />
      <path
        stroke="var(--ck-edge)"
        d="M5 10h10M10 5v10M465 10h10M470 5v10M5 346h10M10 341v10M465 346h10M470 341v10"
      />
      <g className="ck-crop-guides" stroke="var(--ck-hair)" strokeDasharray="3 4">
        <path className="ck-crop-gl" d="M0 16V320" />
        <path className="ck-crop-gr" d="M0 16V320" />
        <path className="ck-crop-gt" d="M16 0H464" />
        <path className="ck-crop-gb" d="M16 0H464" />
      </g>
      <g className="ck-crop-origin">
        <g key={frame} className="ck-crop-specimen">
          <Specimen frame={frame} live={live} />
        </g>
      </g>
      <g className="ck-crop-brackets" stroke="var(--ck-violet)" strokeWidth="2">
        <path className="ck-crop-btl" d="M0 16V0H16" />
        <path className="ck-crop-btr" d="M-16 0H0V16" />
        <path className="ck-crop-bbl" d="M0 -16V0H16" />
        <path className="ck-crop-bbr" d="M-16 0H0V-16" />
      </g>
      <g className="ck-crop-mono" fontSize="10" fill="var(--ck-muted)">
        <g className="ck-crop-origin">
          <text x="12" y="-17" fill="var(--ck-violet)">
            {tag}
          </text>
          <text x={w - 12} y="-17" textAnchor="end">
            {w} × {h}
          </text>
        </g>
        <text x="24" y="333">
          {foot}
        </text>
        <text x="456" y="333" textAnchor="end">
          {live ? "LIVE" : "PAUSED"}
        </text>
      </g>
    </svg>
  );
}

type Dimensions = { w: number; h: number };

function Specimen({ frame, live }: { frame: Frame; live: boolean }): ReactNode {
  const { w, h } = frames[frame];
  switch (frame) {
    case "ui-sharp":
    case "ui-soft":
      return <Picker w={w} h={h} soft={frame === "ui-soft"} />;
    case "ui-win95":
      return <Win95 w={w} h={h} />;
    case "ui-cmd":
      return <CommandPalette w={w} h={h} />;
    case "source":
      return <Source w={w} h={h} />;
    case "dev":
      return <Terminal w={w} h={h} live={live} />;
    case "eip":
      return <Discovery w={w} h={h} />;
  }
}

function BrandMark({ id }: { id: "shadcn" | "privy" }): ReactNode {
  const { viewBox, path } = LOGOS[id];
  return (
    <svg x="-10" y="-10" width="20" height="20" viewBox={viewBox} fill="currentColor">
      <path d={path} />
    </svg>
  );
}

const wallets = { Rabby: rabby, MetaMask: metaMask, Rainbow: rainbow };
type WalletName = keyof typeof wallets | "WalletConnect";

function WalletMark({ name, rounded }: { name: WalletName; rounded: boolean }): ReactNode {
  const clip = useId();
  if (name !== "WalletConnect") {
    const wallet = wallets[name];
    return (
      <>
        <clipPath id={clip}>
          <rect x="-10" y="-10" width="20" height="20" rx={rounded ? 5 : 0} />
        </clipPath>
        <image
          href={wallet.icon}
          x="-10"
          y="-10"
          width="20"
          height="20"
          clipPath={`url(#${clip})`}
        />
      </>
    );
  }
  return (
    <g>
      <rect x="-10" y="-10" width="20" height="20" rx="5" fill="#3b99fc" />
      <path
        fill="#ffffff"
        transform="translate(-9.5 -10.5) scale(0.79)"
        d="M5.6 9.8a9 9 0 0 1 12.8 0l.4.4a.4.4 0 0 1 0 .6l-1.5 1.4a.2.2 0 0 1-.3 0l-.6-.6a6.3 6.3 0 0 0-8.8 0l-.6.6a.2.2 0 0 1-.3 0L5.2 10.8a.4.4 0 0 1 0-.6zm15.8 2.9 1.3 1.3a.4.4 0 0 1 0 .6l-6 5.9a.4.4 0 0 1-.6 0l-4.2-4.2a.1.1 0 0 0-.2 0l-4.2 4.2a.4.4 0 0 1-.6 0l-6-5.9a.4.4 0 0 1 0-.6l1.3-1.3a.4.4 0 0 1 .6 0l4.2 4.2a.1.1 0 0 0 .2 0l4.2-4.2a.4.4 0 0 1 .6 0l4.2 4.2a.1.1 0 0 0 .2 0l4.2-4.2a.4.4 0 0 1 .6 0z"
      />
    </g>
  );
}

const sharpWallets = ["Rabby", "MetaMask", "WalletConnect"] as const;
const softWallets = ["MetaMask", "Rainbow", "WalletConnect"] as const;
const shortcuts = ["Rabby", "Rainbow", "MetaMask"] as const;

function WalletLabel({
  wallet,
  rounded = false,
}: {
  wallet: WalletName;
  rounded?: boolean;
}): ReactNode {
  return (
    <>
      <g transform="translate(17 15) scale(.9)" fill="none">
        <WalletMark name={wallet} rounded={rounded} />
      </g>
      <text x="33" y="19">
        {wallet === "Rabby" ? "Rabby Wallet" : wallet}
      </text>
    </>
  );
}

function Picker({ soft, w: width, h: height }: Dimensions & { soft: boolean }): ReactNode {
  const choices = soft ? softWallets : sharpWallets;
  const hints = soft ? ["Recent", "Installed", "Mobile"] : ["Installed", "Installed", "QR"];
  const accent = soft ? "var(--ck-green)" : "var(--ck-violet)";
  return (
    <>
      <rect
        width={width}
        height={height}
        rx={soft ? 18 : 0}
        fill="var(--ck-card)"
        stroke={soft ? "var(--ck-line)" : "var(--ck-edge)"}
      />
      {soft ? (
        <>
          <text x="18" y="26" fill="currentColor" fontSize="13" fontWeight="600">
            Connect a wallet
          </text>
          <circle cx={width - 22} cy="21" r="9" fill="var(--ck-wash)" />
          <path d={`M${width - 25} 18l6 6m0-6-6 6`} stroke="var(--ck-muted)" strokeWidth="1.3" />
        </>
      ) : (
        <>
          <path d={`M0 36H${width}`} stroke="var(--ck-line)" />
          <svg x="14" y="12" width="15.6" height="12">
            <Mark className="ck-crop-mark" />
          </svg>
          <text x="36" y="22" fill="currentColor" fontSize="12.5" fontWeight="600">
            Connect wallet
          </text>
          <rect x={width - 26} y="11" width="14" height="14" stroke="var(--ck-line)" />
          <path d={`M${width - 22} 15l6 6m0-6-6 6`} stroke="var(--ck-muted)" strokeWidth="1.2" />
        </>
      )}
      <g
        transform={soft ? "translate(14 44)" : "translate(14 48)"}
        fill="currentColor"
        fontWeight="500"
      >
        {choices.map((wallet, i) => (
          <g key={wallet} transform={`translate(0 ${i * 38})`}>
            <rect
              width={width - 28}
              height={soft ? 31 : 30}
              rx={soft ? 10 : 0}
              fill={i === 0 ? "var(--ck-tint)" : "var(--ck-wash)"}
              stroke={i === 0 ? accent : soft ? "none" : "var(--ck-line)"}
            />
            <WalletLabel wallet={wallet} rounded={soft} />
            <text
              className="ck-crop-mono"
              x={width - 38}
              y="19"
              textAnchor="end"
              fontSize="10"
              fill={i === 0 ? accent : "var(--ck-muted)"}
            >
              {hints[i]}
            </text>
          </g>
        ))}
        {soft ? (
          <rect y="120" width={width - 28} height="32" rx="16" fill={accent} />
        ) : (
          <path d={`M0 120H${width - 28}V144l-8 8H0Z`} />
        )}
        <text
          x={width / 2 - 14}
          y="140"
          fontWeight="600"
          textAnchor="middle"
          fill="var(--color-fd-background)"
        >
          {soft ? "Connect MetaMask" : "Continue with Rabby"}
        </text>
      </g>
      {!soft && <path className="ck-crop-scan" d={`M1 38H${width - 1}`} stroke={accent} />}
    </>
  );
}

function Win95({ w, h }: Dimensions): ReactNode {
  return (
    <g className="ck-crop-win" shapeRendering="crispEdges" fill="#000">
      <rect width={w} height={h} fill="#c0c0c0" />
      <g fill="none" strokeWidth="2">
        <path d={`M0 ${h}V0H${w}`} stroke="#fff" />
        <path d={`M0 ${h}H${w}V0`} stroke="#0a0a0a" />
        <path d={`M2 ${h - 2}H${w - 2}V2`} stroke="#808080" />
      </g>
      <rect x="5" y="5" width={w - 10} height="24" fill="#000080" />
      <text x="12" y="21" fontWeight="700" fill="#fff">
        Connect Wallet
      </text>
      <rect x={w - 23} y="8" width="16" height="17" fill="#c0c0c0" stroke="#000" />
      <path d={`M${w - 19} 12l8 8m0-8-8 8`} stroke="#000" strokeWidth="1.8" />
      {sharpWallets.map((wallet, i) => (
        <g key={wallet} transform={`translate(14 ${42 + i * 38})`}>
          <path d={`M0 30V0H${w - 28}`} fill="none" stroke="#fff" strokeWidth="1.5" />
          <path d={`M0 30H${w - 28}V0`} fill="none" stroke="#0a0a0a" strokeWidth="1.5" />
          <WalletLabel wallet={wallet} />
          {i === 0 && (
            <rect
              x="3"
              y="3"
              width={w - 34}
              height="24"
              stroke="#000"
              fill="none"
              strokeDasharray="1.5 1.5"
            />
          )}
        </g>
      ))}
      <path d={`M14 ${h - 16}v-32H${w - 14}`} fill="none" stroke="#fff" strokeWidth="1.5" />
      <path d={`M14 ${h - 16}H${w - 14}v-32`} fill="none" stroke="#0a0a0a" strokeWidth="1.5" />
      <text x={w / 2} y={h - 28} textAnchor="middle" fontWeight="700">
        Connect
      </text>
    </g>
  );
}

function CommandPalette({ w, h }: Dimensions): ReactNode {
  return (
    <>
      <rect width={w} height={h} stroke="var(--ck-violet)" fill="var(--ck-card)" />
      <path d={`M0 36H${w}M0 ${h - 24}H${w}`} stroke="var(--ck-line)" />
      <g className="ck-crop-mono" fill="var(--ck-muted)" fontSize="10">
        <text x="14" y="22" fill="var(--ck-violet)" fontSize="12">
          &gt; <tspan fill="currentColor">connect rab</tspan>
          <tspan className="ck-crop-caret">▍</tspan>
        </text>
        <rect
          x={w - 40}
          y="10"
          width="26"
          height="16"
          fill="var(--ck-wash)"
          stroke="var(--ck-line)"
        />
        <text x={w - 27} y="21" textAnchor="middle">
          ⌘K
        </text>
        <text x="14" y={h - 9}>
          ↑ ↓ Choose a wallet · ↵ Connect
        </text>
      </g>
      {shortcuts.map((wallet, i) => (
        <g
          key={wallet}
          transform={`translate(10 ${46 + i * 36})`}
          fill="currentColor"
          fontWeight="500"
        >
          {i === 0 && (
            <rect width={w - 20} height="30" stroke="var(--ck-violet)" fill="var(--ck-tint)" />
          )}
          <WalletLabel wallet={wallet} rounded />
          <rect
            x={w - 44}
            y="7"
            width="18"
            height="16"
            fill="var(--ck-wash)"
            stroke="var(--ck-line)"
          />
          <text
            x={w - 35}
            y="18"
            className="ck-crop-mono"
            fontSize="10"
            textAnchor="middle"
            fill={i === 0 ? "var(--ck-violet)" : "var(--ck-muted)"}
          >
            {i === 0 ? "↵" : i + 1}
          </text>
        </g>
      ))}
    </>
  );
}

function Source({ w, h }: Dimensions): ReactNode {
  return (
    <g className="ck-crop-mono" fill="currentColor" fontSize="11">
      <rect width={w} height={h} fill="var(--ck-card)" stroke="var(--ck-edge)" />
      <path d={`M0 30H${w}`} stroke="var(--ck-line)" />
      <g transform="translate(19 15) scale(.66)">
        <BrandMark id="shadcn" />
      </g>
      <text x="33" y="19">
        src/components/cropskit-connect.tsx
      </text>
      <rect x={w - 54} y="7" width="44" height="16" fill="var(--ck-green-tint)" />
      <text x={w - 32} y="18.5" textAnchor="middle" fontSize="10" fill="var(--ck-green)">
        OWNED
      </text>
      <rect x="8" y="56" width={w - 16} height="19" fill="var(--ck-tint)" />
      <rect x="8" y="56" width="2" height="19" fill="var(--ck-violet)" />
      {[1, 2, 3, 4, 5, 6, 7, 8].map((line) => (
        <text
          key={line}
          x="16"
          y={31 + line * 19}
          fill={line === 2 ? "var(--ck-violet)" : "var(--ck-muted)"}
        >
          {line}
        </text>
      ))}
      <g fill="var(--ck-syn-punct)">
        <text x="32" y="50">
          <tspan fill="var(--ck-syn-kw)">export function </tspan>
          <tspan fill="var(--ck-syn-fn)">ConnectButton</tspan>
          {"() {"}
        </text>
        <text x="45" y="69">
          <tspan fill="var(--ck-syn-kw)">const </tspan>
          <tspan fill="currentColor">dialog</tspan>
          {" = "}
          <tspan fill="var(--ck-syn-fn)">useConnectDialog</tspan>()
          <tspan className="ck-crop-caret" fill="var(--ck-violet)">
            ▍
          </tspan>
        </text>
        <text x="45" y="88" fill="var(--ck-syn-comment)">
          {"// Edit the dialog in your repo"}
        </text>
        <text x="45" y="107">
          <tspan fill="var(--ck-syn-kw)">return </tspan>&lt;
          <tspan fill="var(--ck-syn-fn)">Dialog </tspan>
          <tspan fill="var(--ck-syn-type)">open</tspan>
          {"={dialog.isOpen}"}
        </text>
        <text x="58" y="126">
          <tspan fill="var(--ck-syn-type)">onOpenChange</tspan>
          {"={dialog.setOpen}>"}
        </text>
        <text x="58" y="145">
          &lt;<tspan fill="var(--ck-syn-fn)">DialogContent </tspan>
          <tspan fill="var(--ck-syn-type)">className</tspan>=
          <tspan fill="var(--ck-syn-str)">"p-6"</tspan>
          {" />"}
        </text>
        <text x="45" y="164">
          &lt;/<tspan fill="var(--ck-syn-fn)">Dialog</tspan>&gt;
        </text>
        <text x="32" y="183">
          {"}"}
        </text>
      </g>
    </g>
  );
}

function colorOf(value: Value): string {
  if (typeof value === "boolean") return "var(--ck-syn-kw)";
  return typeof value === "number" ? "var(--ck-syn-fn)" : "var(--ck-syn-str)";
}

/** The fields of a JSON object on one line, in the colors of the site's code. */
function JsonFields({ fields }: { fields: Record<string, Value | Record<string, Value>> }) {
  return Object.entries(fields).map(([name, value], i) => (
    <tspan key={name}>
      {i > 0 && ", "}
      <tspan fill="var(--ck-syn-type)">"{name}"</tspan>
      {": "}
      {typeof value === "object" ? (
        <>
          {"{ "}
          <JsonFields fields={value} />
          {" }"}
        </>
      ) : (
        <tspan fill={colorOf(value)}>{JSON.stringify(value)}</tspan>
      )}
    </tspan>
  ));
}

function Terminal({ live, w, h }: Dimensions & { live: boolean }): ReactNode {
  const [block, setBlock] = useState(FUND_SAMPLE.node.blockNumber);
  useEffect(() => {
    if (!live) return undefined;
    const timer = window.setInterval(() => setBlock((n) => n + 1), 1500);
    return () => window.clearInterval(timer);
  }, [live]);
  const output = Object.entries({
    ...FUND_SAMPLE,
    node: { ...FUND_SAMPLE.node, blockNumber: block },
  });
  return (
    <g className="ck-crop-mono" fill="currentColor">
      <rect width={w} height={h} fill="var(--ck-card)" stroke="var(--ck-edge)" />
      <path d={`M0 28H${w}`} stroke="var(--ck-line)" />
      <circle className="ck-crop-dot" cx="16" cy="14" r="3.5" fill="var(--ck-green)" />
      <text x="28" y="18">
        cropskit dev status --json
      </text>
      <text x={w - 14} y="18" textAnchor="end" fontSize="10.5" fill="var(--ck-muted)">
        ANVIL :8545
      </text>
      <text x="14" y="51" fontSize="10.75">
        <tspan fill="var(--ck-violet)">$ </tspan>cropskit dev fund --address 0x34aA…fDF3 --json
      </text>
      <g fill="var(--ck-syn-punct)" fontSize="10">
        <text x="16" y="72">
          {"{"}
        </text>
        {output.map(([name, value], i) => (
          <text key={name} x="28" y={91 + i * 19}>
            <JsonFields fields={{ [name]: value }} />
            {i < output.length - 1 && ","}
          </text>
        ))}
        <text x="16" y="148">
          {"} "}
          <tspan className="ck-crop-caret" fill="var(--ck-green)">
            ▍
          </tspan>
        </text>
      </g>
    </g>
  );
}

const lanes = ["Rabby", "MetaMask", "Privy"] as const;

function Discovery({ w, h }: Dimensions): ReactNode {
  return (
    <>
      <rect width={w} height={h} fill="var(--ck-card)" stroke="var(--ck-edge)" />
      <g className="ck-crop-mono" fontSize="10.5">
        <text x="14" y="22" fill="var(--ck-muted)">
          EIP-6963 DISCOVERY
        </text>
        <circle className="ck-crop-dot" cx={w - 139} cy="18" r="3" fill="var(--ck-green)" />
        <text x={w - 14} y="22" textAnchor="end" fill="var(--ck-green)">
          0 REQUESTS ON LOAD
        </text>
        <path d={`M0 33H${w}`} stroke="var(--ck-line)" />
      </g>
      <g className="ck-crop-lanes" fontWeight="500">
        {lanes.map((wallet, i) => (
          <g key={wallet} transform={`translate(0 ${62 + i * 36})`}>
            <rect
              x="14"
              y="-13"
              width="104"
              height="26"
              fill="var(--ck-wash)"
              stroke="var(--ck-line)"
            />
            <g transform="translate(30 0) scale(.8)">
              {wallet === "Privy" ? <BrandMark id="privy" /> : <WalletMark name={wallet} rounded />}
            </g>
            <text x="45" y="4" fill="currentColor">
              {wallet}
            </text>
            <path d="M118 0H220" stroke="var(--ck-hair)" />
            <path
              className="ck-crop-flow"
              d="M118 0H220"
              stroke="var(--ck-violet)"
              strokeWidth="2"
            />
            <circle cx="217" r="2.5" fill="var(--ck-violet)" />
          </g>
        ))}
      </g>
      <g className="ck-crop-mono" fontSize="10" fill="var(--ck-red)">
        <rect
          x="14"
          y="160"
          width="104"
          height="24"
          fill="var(--color-fd-background)"
          stroke="var(--ck-line)"
          strokeDasharray="2 2"
        />
        <text x="66" y="176" textAnchor="middle">
          Late popup
        </text>
        <path d="M118 172H206" stroke="var(--ck-hair)" strokeDasharray="2 3" />
        <rect x="206" y="159" width="3" height="26" />
        <rect className="ck-crop-packet" x="124" y="167" width="11" height="10" />
        <text x="157" y={h - 9} textAnchor="middle" fontSize="9.5">
          Late popups ignored
        </text>
      </g>
      <rect
        x="220"
        y="48"
        width="102"
        height="138"
        fill="var(--ck-tint)"
        stroke="var(--ck-violet)"
      />
      <text x="271" y="96" textAnchor="middle" fontSize="14" fontWeight="600" fill="currentColor">
        wagmi
      </text>
      <g className="ck-crop-mono" fontSize="10" textAnchor="middle">
        <text x="271" y="114" fill="var(--ck-violet)">
          single store
        </text>
        <path d="M236 128H306" stroke="var(--ck-violet)" strokeOpacity=".35" />
        <text x="271" y="146" fill="var(--ck-green)">
          3s reconnect
        </text>
        <text x="271" y="163" fill="var(--ck-muted)">
          no duplicates
        </text>
      </g>
    </>
  );
}
