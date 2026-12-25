import { useEffect, useId, useState, type ReactNode } from "react";
import { Mark } from "@/components/brand/mark";
import "./illustrations.css";

const styles = [
  ["ui-sharp", "Sharp"],
  ["ui-soft", "Soft"],
  ["ui-win95", "Win95"],
  ["ui-cmd", "⌘K"],
] as const;
const lenses = [
  ["ui-sharp", "UI"],
  ["source", "Source"],
  ["dev", "Dev"],
  ["eip", "EIP-6963"],
] as const;

type Frame = (typeof styles | typeof lenses)[number][0];
type Playback = { mode: "auto" | "locked" | "reduced"; frame: Frame };
const sequence = [...styles, ...lenses.slice(1)].map(([frame]) => frame);

function usePlayback() {
  const [{ mode, frame }, setPlayback] = useState<Playback>({ mode: "auto", frame: "ui-sharp" });
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const live = mode === "auto" && !hover && !focus;

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    function update() {
      setPlayback((current) =>
        query.matches ? { mode: "reduced", frame: "ui-sharp" } : { ...current, mode: "auto" },
      );
    }
    if (query.matches) update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!live) return undefined;
    const timer = window.setTimeout(
      () => {
        const next = sequence[sequence.indexOf(frame) + 1] ?? "ui-sharp";
        setPlayback({ mode: "auto", frame: next });
      },
      frame.startsWith("ui-") ? 1500 : 3000,
    );
    return () => window.clearTimeout(timer);
  }, [frame, live]);

  function select(next: Frame) {
    setPlayback({ mode: mode === "reduced" ? "reduced" : "locked", frame: next });
  }
  function resume() {
    // The focused Resume button disappears, so it can't reliably fire blur.
    setFocus(false);
    setHover(false);
    setPlayback({ mode: "auto", frame });
  }
  return { frame, mode, live, select, resume, setFocus, setHover };
}

export function HeroStackIllustration(): ReactNode {
  const { frame, mode, live, select, resume, setFocus, setHover } = usePlayback();
  const ui = frame.startsWith("ui-");
  return (
    <div
      className="ck-crop"
      data-frame={frame}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") setHover(true);
      }}
      onPointerLeave={() => setHover(false)}
      onFocus={() => setFocus(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocus(false);
      }}
    >
      <CropFrame frame={frame} live={live} reduced={mode === "reduced"} />
      <div className="ck-crop-controls">
        <div role="group" aria-label="Crop frame lens">
          {lenses.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={id === "ui-sharp" ? ui : frame === id}
              onClick={() => select(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <div role="group" aria-label="Wallet picker style" className="ck-crop-styles" hidden={!ui}>
          {ui &&
            styles.map(([id, label]) => (
              <button key={id} type="button" aria-pressed={frame === id} onClick={() => select(id)}>
                {label}
              </button>
            ))}
        </div>
        {mode === "locked" && (
          <button className="ck-crop-resume" type="button" onClick={resume}>
            Resume
          </button>
        )}
      </div>
    </div>
  );
}

const frames = {
  "ui-sharp": {
    x: 108,
    y: 66,
    w: 264,
    h: 214,
    tag: "01 / UI · SHARP · 0px CUT",
    foot: "@layer cropskit · default 0px cut-corner",
  },
  "ui-soft": {
    x: 104,
    y: 68,
    w: 272,
    h: 210,
    tag: "01 / UI · SOFT · SHADCN RADIUS",
    foot: "Inherits host --radius and accent tokens",
  },
  "ui-win95": {
    x: 108,
    y: 66,
    w: 264,
    h: 214,
    tag: "01 / UI · WIN95 · DATA-SLOT",
    foot: "Zero !important · pure data-slot CSS skin",
  },
  "ui-cmd": {
    x: 84,
    y: 84,
    w: 312,
    h: 180,
    tag: "01 / UI · ⌘K · HEADLESS HOOKS",
    foot: "Built directly on useConnectDialog()",
  },
  source: {
    x: 74,
    y: 78,
    w: 332,
    h: 194,
    tag: "02 / SHADCN SOURCE",
    foot: "cropskit add ui · copy TSX into your repo",
  },
  dev: {
    x: 62,
    y: 94,
    w: 356,
    h: 164,
    tag: "03 / DEV WALLET + AGENT CLI",
    foot: "Anvil :8545 · ephemeral burner · auto-approve",
  },
  eip: {
    x: 72,
    y: 72,
    w: 336,
    h: 204,
    tag: "04 / EIP-6963 + FENCED STORE",
    foot: "Single wagmi store · 3s deadline · 0 idle reqs",
  },
};

function CropFrame({
  frame,
  live,
  reduced,
}: {
  frame: Frame;
  live: boolean;
  reduced: boolean;
}): ReactNode {
  const grid = useId();
  const { x, y, w, h, tag, foot } = frames[frame];
  const right = x + w;
  const bottom = y + h;
  return (
    <svg
      viewBox="0 0 480 356"
      role="img"
      aria-label={`${tag}. ${foot}. ${live ? "Live" : "Paused"}`}
      fill="none"
      fontSize="11.5"
    >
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
        <path transform={`translate(${x} 0)`} d="M0 16V320" />
        <path transform={`translate(${right} 0)`} d="M0 16V320" />
        <path transform={`translate(0 ${y})`} d="M16 0H464" />
        <path transform={`translate(0 ${bottom})`} d="M16 0H464" />
      </g>
      <g transform={`translate(${x} ${y})`}>
        <g key={frame} className="ck-crop-specimen">
          <Specimen frame={frame} reduced={reduced} />
        </g>
      </g>
      <g className="ck-crop-brackets" stroke="var(--ck-violet)" strokeWidth="2">
        <path transform={`translate(${x - 10} ${y - 10})`} d="M0 16V0H16" />
        <path transform={`translate(${right + 10} ${y - 10})`} d="M-16 0H0V16" />
        <path transform={`translate(${x - 10} ${bottom + 10})`} d="M0 -16V0H16" />
        <path transform={`translate(${right + 10} ${bottom + 10})`} d="M-16 0H0V-16" />
      </g>
      <g className="ck-crop-mono" fontSize="10" fill="var(--ck-muted)">
        <text x={x + 12} y={y - 17} fill="var(--ck-violet)">
          {tag}
        </text>
        <text x={right - 12} y={y - 17} textAnchor="end">
          {w} × {h}
        </text>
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

function Specimen({ frame, reduced }: { frame: Frame; reduced: boolean }): ReactNode {
  switch (frame) {
    case "ui-sharp":
    case "ui-soft":
      return <Picker soft={frame === "ui-soft"} />;
    case "ui-win95":
      return <Win95 />;
    case "ui-cmd":
      return <CommandPalette />;
    case "source":
      return <Source />;
    case "dev":
      return <Terminal reduced={reduced} />;
    case "eip":
      return <Discovery />;
  }
}

const marks = {
  Rabby: (
    <g>
      <path fill="#8595ff" d="M-11 2Q-8-6 3-4Q10-8 11-4L7 1Q8 7 1 8L-4 6-10 8-7 3Z" />
      <path fill="#5364e6" d="M-3-3Q2-11 10-8L3-3Q8 2 3 6Q4 0-3-3" />
      <circle cx="-5" cy="0" r="1.2" fill="#20212e" />
    </g>
  ),
  MetaMask: (
    <g>
      <path fill="#f5841f" d="M-10-10 0-5 10-10 8 0 10 7 4 7 0 10-4 7-10 7-8 0Z" />
      <path fill="#ad4519" d="M-10-10-2-3-8 0ZM10-10 2-3 8 0ZM-4 7 0 4 4 7 0 10Z" />
      <path fill="#282433" d="M-6 0-2 1-1 4ZM6 0 2 1 1 4ZM-2 6H2L0 8Z" />
    </g>
  ),
  Rainbow: (
    <g>
      <rect x="-10" y="-10" width="20" height="20" rx="5" fill="#215cff" />
      <path stroke="#ff5458" strokeWidth="3" fill="none" d="M-8-6A14 14 0 0 1 6 8" />
      <path stroke="#ffde54" strokeWidth="3" fill="none" d="M-8-3A11 11 0 0 1 3 8" />
      <path stroke="#57eeaa" strokeWidth="3" fill="none" d="M-8 0A8 8 0 0 1 0 8" />
    </g>
  ),
  WalletConnect: (
    <g>
      <rect x="-10" y="-10" width="20" height="20" rx="5" fill="#3b99fc" />
      <path
        fill="#ffffff"
        transform="translate(-9.5 -10.5) scale(0.79)"
        d="M5.6 9.8a9 9 0 0 1 12.8 0l.4.4a.4.4 0 0 1 0 .6l-1.5 1.4a.2.2 0 0 1-.3 0l-.6-.6a6.3 6.3 0 0 0-8.8 0l-.6.6a.2.2 0 0 1-.3 0L5.2 10.8a.4.4 0 0 1 0-.6zm15.8 2.9 1.3 1.3a.4.4 0 0 1 0 .6l-6 5.9a.4.4 0 0 1-.6 0l-4.2-4.2a.1.1 0 0 0-.2 0l-4.2 4.2a.4.4 0 0 1-.6 0l-6-5.9a.4.4 0 0 1 0-.6l1.3-1.3a.4.4 0 0 1 .6 0l4.2 4.2a.1.1 0 0 0 .2 0l4.2-4.2a.4.4 0 0 1 .6 0l4.2 4.2a.1.1 0 0 0 .2 0l4.2-4.2a.4.4 0 0 1 .6 0z"
      />
    </g>
  ),
  Privy: (
    <g transform="translate(-7.8 -10) scale(.417)" fill="currentColor">
      <path d="M18.658 37.189C28.96 37.189 37.316 28.862 37.316 18.594C37.316 8.326 28.96 0 18.658 0C8.355 -0.001 0 8.326 0 18.594C0 28.861 8.355 37.188 18.658 37.188ZM18.658 48C25.699 48 31.408 46.803 31.408 45.333C31.408 43.865 25.703 42.667 18.658 42.667C11.612 42.667 5.907 43.865 5.907 45.333C5.907 46.803 11.612 48 18.658 48Z" />
    </g>
  ),
  shadcn: (
    <g transform="translate(-10 -10) scale(.833)" fill="currentColor">
      <path d="M22.219 11.784 11.784 22.219c-.407.407-.407 1.068 0 1.476.407.407 1.068.407 1.476 0L23.695 13.26c.407-.408.407-1.069 0-1.476-.408-.407-1.069-.407-1.476 0ZM20.132.305.305 20.132c-.407.407-.407 1.068 0 1.476.408.407 1.069.407 1.476 0L21.608 1.781c.407-.407.407-1.068 0-1.476-.408-.407-1.069-.407-1.476 0Z" />
    </g>
  ),
};

const sharpWallets = ["Rabby", "MetaMask", "WalletConnect"] as const;
const softWallets = ["MetaMask", "Rainbow", "WalletConnect"] as const;
const shortcuts = ["Rabby", "Rainbow", "MetaMask"] as const;

function WalletLabel({ wallet }: { wallet: keyof typeof marks }): ReactNode {
  return (
    <>
      <g transform="translate(16 15) scale(.76)" fill="none">
        {marks[wallet]}
      </g>
      <text x="33" y="19">
        {wallet === "Rabby" ? "Rabby Wallet" : wallet}
      </text>
    </>
  );
}

function Picker({ soft }: { soft: boolean }): ReactNode {
  const { w: width, h: height } = frames[soft ? "ui-soft" : "ui-sharp"];
  const wallets = soft ? softWallets : sharpWallets;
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
          <circle cx="250" cy="21" r="9" fill="var(--ck-wash)" />
          <path d="M247 18l6 6m0-6-6 6" stroke="var(--ck-muted)" strokeWidth="1.3" />
        </>
      ) : (
        <>
          <path d="M0 36H264" stroke="var(--ck-line)" />
          <svg x="14" y="12" width="15.6" height="12">
            <Mark className="ck-crop-mark" />
          </svg>
          <text x="36" y="22" fill="currentColor" fontSize="12.5" fontWeight="600">
            Connect wallet
          </text>
          <rect x="238" y="11" width="14" height="14" stroke="var(--ck-line)" />
          <path d="M242 15l6 6m0-6-6 6" stroke="var(--ck-muted)" strokeWidth="1.2" />
        </>
      )}
      <g
        transform={soft ? "translate(14 44)" : "translate(14 48)"}
        fill="currentColor"
        fontWeight="500"
      >
        {wallets.map((wallet, i) => (
          <g key={wallet} transform={`translate(0 ${i * 38})`}>
            <rect
              width={width - 28}
              height={soft ? 31 : 30}
              rx={soft ? 10 : 0}
              fill={i === 0 ? "var(--ck-tint)" : "var(--ck-wash)"}
              stroke={i === 0 ? accent : soft ? "none" : "var(--ck-line)"}
            />
            <WalletLabel wallet={wallet} />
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
          <rect y="120" width="244" height="32" rx="16" fill={accent} />
        ) : (
          <path d="M0 120H236V144L228 152H0Z" />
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
      {!soft && <path className="ck-crop-scan" d="M1 38H263" stroke={accent} />}
    </>
  );
}

function Win95(): ReactNode {
  return (
    <g className="ck-crop-win" shapeRendering="crispEdges" fill="#000">
      <rect width="264" height="214" fill="#c0c0c0" />
      <g fill="none" strokeWidth="2">
        <path d="M0 214V0H264" stroke="#fff" />
        <path d="M0 214H264V0" stroke="#0a0a0a" />
        <path d="M2 212H262V2" stroke="#808080" />
      </g>
      <rect x="5" y="5" width="254" height="24" fill="#000080" />
      <text x="12" y="21" fontWeight="700" fill="#fff">
        Connect Wallet
      </text>
      <rect x="241" y="8" width="16" height="17" fill="#c0c0c0" stroke="#000" />
      <path d="M245 12l8 8m0-8-8 8" stroke="#000" strokeWidth="1.8" />
      {sharpWallets.map((wallet, i) => (
        <g key={wallet} transform={`translate(14 ${42 + i * 38})`}>
          <path d="M0 30V0H236" fill="none" stroke="#fff" strokeWidth="1.5" />
          <path d="M0 30H236V0" fill="none" stroke="#0a0a0a" strokeWidth="1.5" />
          <WalletLabel wallet={wallet} />
          {i === 0 && (
            <rect
              x="3"
              y="3"
              width="230"
              height="24"
              stroke="#000"
              fill="none"
              strokeDasharray="1.5 1.5"
            />
          )}
        </g>
      ))}
      <path d="M14 198V166H250" fill="none" stroke="#fff" strokeWidth="1.5" />
      <path d="M14 198H250V166" fill="none" stroke="#0a0a0a" strokeWidth="1.5" />
      <text x="132" y="186" textAnchor="middle" fontWeight="700">
        Connect
      </text>
    </g>
  );
}

function CommandPalette(): ReactNode {
  return (
    <>
      <rect width="312" height="180" stroke="var(--ck-violet)" fill="var(--ck-card)" />
      <path d="M0 36H312M0 156H312" stroke="var(--ck-line)" />
      <g className="ck-crop-mono" fill="var(--ck-muted)" fontSize="10">
        <text x="14" y="22" fill="var(--ck-violet)" fontSize="12">
          &gt; <tspan fill="currentColor">connect rab</tspan>
          <tspan className="ck-crop-caret">▍</tspan>
        </text>
        <rect x="272" y="10" width="26" height="16" fill="var(--ck-wash)" stroke="var(--ck-line)" />
        <text x="285" y="21" textAnchor="middle">
          ⌘K
        </text>
        <text x="14" y="171">
          useConnectDialog() · headless layout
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
            <rect width="292" height="30" stroke="var(--ck-violet)" fill="var(--ck-tint)" />
          )}
          <WalletLabel wallet={wallet} />
          <rect
            x="268"
            y="7"
            width="18"
            height="16"
            fill="var(--ck-wash)"
            stroke="var(--ck-line)"
          />
          <text
            x="277"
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

function Source(): ReactNode {
  return (
    <g className="ck-crop-mono" fill="currentColor" fontSize="11">
      <rect width="332" height="194" fill="var(--ck-card)" stroke="var(--ck-edge)" />
      <path d="M0 30H332" stroke="var(--ck-line)" />
      <g transform="translate(19 15) scale(.66)">{marks.shadcn}</g>
      <text x="33" y="19">
        src/components/cropskit-connect.tsx
      </text>
      <rect x="278" y="7" width="44" height="16" fill="var(--ck-green-tint)" />
      <text x="300" y="18.5" textAnchor="middle" fontSize="10" fill="var(--ck-green)">
        OWNED
      </text>
      <rect x="8" y="56" width="316" height="19" fill="var(--ck-tint)" />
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

function Terminal({ reduced }: { reduced: boolean }): ReactNode {
  const [block, setBlock] = useState(1482);
  useEffect(() => {
    if (reduced) return undefined;
    const timer = window.setInterval(() => setBlock((n) => n + 1), 1500);
    return () => window.clearInterval(timer);
  }, [reduced]);
  return (
    <g className="ck-crop-mono" fill="currentColor">
      <rect width="356" height="164" fill="var(--ck-card)" stroke="var(--ck-edge)" />
      <path d="M0 28H356" stroke="var(--ck-line)" />
      <circle className="ck-crop-dot" cx="16" cy="14" r="3.5" fill="var(--ck-green)" />
      <text x="28" y="18">
        cropskit dev --json
      </text>
      <text x="342" y="18" textAnchor="end" fontSize="10.5" fill="var(--ck-muted)">
        ANVIL :8545
      </text>
      <text x="16" y="53" fontSize="10.25">
        <tspan fill="var(--ck-violet)">$ </tspan>cropskit dev impersonate --address 0xd8dA… --json
      </text>
      <g fill="var(--ck-syn-punct)">
        <text x="16" y="76">
          {"{"}
        </text>
        <text x="30" y="94">
          <tspan fill="var(--ck-syn-type)">"wallet"</tspan>:{" "}
          <tspan fill="var(--ck-syn-str)">"devWallet (burner)"</tspan>,
        </text>
        <text x="30" y="112">
          <tspan fill="var(--ck-syn-type)">"mode"</tspan>:{" "}
          <tspan fill="var(--ck-syn-str)">"auto-approve · 0 popups"</tspan>,
        </text>
        <text x="30" y="130">
          <tspan fill="var(--ck-syn-type)">"block"</tspan>:{" "}
          <tspan fill="var(--ck-syn-kw)">{block}</tspan>
        </text>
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

function Discovery(): ReactNode {
  return (
    <>
      <rect width="336" height="204" fill="var(--ck-card)" stroke="var(--ck-edge)" />
      <g className="ck-crop-mono" fontSize="10.5">
        <text x="14" y="22" fill="var(--ck-muted)">
          EIP-6963 + EIP-1193
        </text>
        <circle className="ck-crop-dot" cx="244" cy="18" r="3" fill="var(--ck-green)" />
        <text x="322" y="22" textAnchor="end" fill="var(--ck-green)">
          0 IDLE REQS
        </text>
        <path d="M0 33H336" stroke="var(--ck-line)" />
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
            <g transform="translate(30 0) scale(.68)">{marks[wallet]}</g>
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
          stale popup
        </text>
        <path d="M118 172H206" stroke="var(--ck-hair)" strokeDasharray="2 3" />
        <rect x="206" y="159" width="3" height="26" />
        <rect className="ck-crop-packet" x="124" y="167" width="11" height="10" />
        <text x="161" y="195" textAnchor="middle" fontSize="9.5">
          attemptId fenced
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
          3s deadline
        </text>
        <text x="271" y="163" fill="var(--ck-muted)">
          rdns dedupe
        </text>
      </g>
    </>
  );
}
