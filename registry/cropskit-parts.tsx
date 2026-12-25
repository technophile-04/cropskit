"use client";

import { Check, ChevronLeft, Copy, KeyRound, LoaderCircle, TriangleAlert, X } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import type { Chain } from "viem";
import { CHAIN_MARKS } from "@/components/cropskit-chain-marks";
import { Button } from "@/components/ui/button";

/** Grows and shrinks along with its content, which CSS alone cannot animate. */
export function Frame({ children }: { children: ReactNode }) {
  return (
    // The margin leaves room for focus rings, which the clipping would cut off.
    <div
      className="-m-1 overflow-clip transition-[height] duration-240 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none"
      data-slot="frame"
    >
      <div ref={followHeight} className="grid gap-4 p-1" data-slot="view">
        {children}
      </div>
    </div>
  );
}

function followHeight(content: HTMLElement | null) {
  const frame = content?.parentElement;
  if (!frame) return undefined;
  const observer = new ResizeObserver(() => {
    // Through the style object, which a Content Security Policy allows, unlike a `style` attribute.
    frame.style.height = `${content.offsetHeight}px`;
  });
  observer.observe(content);
  return () => observer.disconnect();
}

/** The way back to the last view, in a corner of any surface. */
export function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <Button
      variant="ghost"
      size="icon-lg"
      className="absolute top-0.5 left-0.5 size-11"
      aria-label="Back"
      data-slot="back"
      onClick={onClick}
    >
      <ChevronLeft />
    </Button>
  );
}

type PanelProps = {
  slot: string;
  title: string;
  /** The one sentence below the title, and whether it is about a failure. */
  text?: string;
  isFailure?: boolean;
  /** Changes when the content is a different view, which then takes the focus. */
  view: string;
  state?: string;
  errorCode?: string | undefined;
  onBack?: (() => void) | undefined;
  onClose?: (() => void) | undefined;
  className?: string | undefined;
  children: ReactNode;
};

/** A surface in the flow of the page: nothing behind it is covered, and nothing traps the focus. */
export function Panel(props: PanelProps) {
  const { slot, title, text, isFailure, view, state, errorCode, onBack, onClose } = props;
  const titleRef = useRef<HTMLHeadingElement>(null);
  const shownView = useRef(view);
  /** Whether the user is in here, or was until the pressed button went away. */
  const hasFocus = useRef(false);
  useEffect(() => {
    const hasChanged = shownView.current !== view;
    shownView.current = view;
    // Nobody else in the page has their focus taken, or the page scrolled to here.
    if (hasChanged && hasFocus.current) titleRef.current?.focus();
  }, [view]);
  useEffect(() => {
    // The pressed button made way for something else in the same view.
    if (hasFocus.current && document.activeElement === document.body)
      titleRef.current?.focus({ preventScroll: true });
  });
  return (
    <section
      className={`relative grid w-full max-w-sm gap-4 rounded-[calc(var(--radius)*1.4)] border bg-popover p-4 text-sm text-popover-foreground ${props.className ?? ""}`}
      aria-label={title}
      data-slot={slot}
      data-view={view}
      data-state={state}
      data-error-code={errorCode}
      // React does not report the blur of an element that it removes, which is what we need here.
      onFocus={() => {
        hasFocus.current = true;
      }}
      onBlur={() => {
        hasFocus.current = false;
      }}
      // Safari does not focus a button that the user presses. Before its own handler, which may move
      // the focus elsewhere.
      onClickCapture={({ isTrusted, target }) => {
        if (isTrusted && target instanceof Element) target.closest("button")?.focus();
      }}
    >
      {onBack && <BackButton onClick={onBack} />}
      <div className="grid gap-2 text-center">
        <h2
          ref={titleRef}
          tabIndex={-1}
          className="px-8 text-base leading-none font-medium outline-none"
          data-slot="title"
        >
          {title}
        </h2>
        {text !== undefined && (
          <p
            // The second line that a small phone needs once the code is there.
            className="text-balance text-muted-foreground in-data-[view=qr]:max-[359.98px]:min-h-10"
            data-slot="status"
            role={isFailure ? "alert" : "status"}
          >
            {text}
          </p>
        )}
      </div>
      {onClose && (
        <Button
          variant="ghost"
          size="icon-lg"
          className="absolute top-0.5 right-0.5 size-11"
          aria-label="Close"
          data-slot="close"
          onClick={onClose}
        >
          <X />
        </Button>
      )}
      <Frame>{props.children}</Frame>
    </section>
  );
}

type CopyButtonProps = {
  slot: string;
  /** `undefined` while there is nothing to copy yet. */
  text: string | undefined;
  /** What screen readers hear once it worked. */
  announcement: string;
  className?: string;
  children: ReactNode;
};

/** Copies `text`. Its icon turns into a check for a moment. */
export function CopyButton({ slot, text, announcement, className, children }: CopyButtonProps) {
  /** A new object for each click, so that the last one decides how long it shows. */
  const [result, setResult] = useState<{ outcome: "copied" | "failed" }>();
  useEffect(() => {
    if (!result) return undefined;
    const timer = setTimeout(() => setResult(undefined), 1_500);
    return () => clearTimeout(timer);
  }, [result]);
  const outcome = result?.outcome;
  const copy = async () => {
    if (text === undefined) return;
    try {
      await navigator.clipboard.writeText(text);
      setResult({ outcome: "copied" });
    } catch {
      setResult({ outcome: "failed" });
    }
  };
  return (
    <>
      <Button
        variant="ghost"
        size="lg"
        className={`group/copy h-11 ${className ?? ""}`}
        disabled={text === undefined}
        data-slot={slot}
        data-outcome={outcome}
        onClick={() => void copy()}
      >
        {outcome === "failed" ? "Couldn’t copy" : children}
        <span
          className="grid *:transition-[opacity,scale,filter] *:duration-150 *:[grid-area:1/1] motion-reduce:*:transition-none"
          data-slot="copy-icon"
        >
          <Copy className="group-data-[outcome=copied]/copy:scale-75 group-data-[outcome=copied]/copy:opacity-0 group-data-[outcome=copied]/copy:blur-[2px]" />
          <Check className="scale-75 opacity-0 blur-[2px] group-data-[outcome=copied]/copy:scale-100 group-data-[outcome=copied]/copy:opacity-100 group-data-[outcome=copied]/copy:blur-none" />
        </span>
      </Button>
      <span role="status" className="sr-only">
        {outcome === "copied" && announcement}
        {outcome === "failed" && "Your browser did not allow copying"}
      </span>
    </>
  );
}

/** A wallet's own mark. Without one, a key for a passkey, and the first letter of any other name. */
export function WalletIcon({ name, icon }: { name: string; icon?: string | undefined }) {
  const [broken, setBroken] = useState<string>();
  // Wallets pad their icons with spaces and line breaks.
  const src = icon?.trim();
  return (
    <span
      className="grid size-8 shrink-0 place-items-center overflow-hidden rounded-[calc(var(--radius)*0.8)] bg-background font-semibold ring-1 ring-foreground/10 ring-inset [&>img]:size-full"
      data-slot="wallet-icon"
      aria-hidden="true"
    >
      {src && src !== broken ? (
        <img src={src} alt="" onError={() => setBroken(src)} />
      ) : /passkey/i.test(name) ? (
        <KeyRound className="size-4" />
      ) : (
        name.charAt(0).toUpperCase()
      )}
    </span>
  );
}

type NoticeIconProps = {
  /** Whether the user waits for this wallet, or what came of that. A user may also say no. */
  progress: "waiting" | "connected" | "failed" | "declined" | undefined;
  children: ReactNode;
};

/** The wallet that a message is about, with a ring that turns while the user waits for it. */
export function NoticeIcon({ progress, children }: NoticeIconProps) {
  return (
    <div
      className="relative mx-auto grid size-20 place-items-center *:data-[slot=wallet-icon]:size-12"
      data-slot="notice-icon"
      data-outcome={
        progress === "waiting" ? undefined : progress === "declined" ? "failed" : progress
      }
    >
      {children}
      {progress === "waiting" && (
        <LoaderCircle
          className="absolute inset-0 size-full animate-spin stroke-1 text-primary motion-reduce:animate-none"
          data-slot="progress"
          aria-hidden="true"
        />
      )}
      {progress === "connected" && (
        <Check className="absolute right-1 bottom-1 size-6 animate-in rounded-[calc(var(--radius)*0.8)] bg-primary p-1 text-primary-foreground zoom-in-50 fade-in-0 motion-reduce:animate-none" />
      )}
      {progress === "failed" && (
        <TriangleAlert className="absolute right-1 bottom-1 size-6 rounded-[calc(var(--radius)*0.8)] bg-destructive p-1 text-background" />
      )}
    </div>
  );
}

/** Where the three eyes of a code are, on a grid of 57 modules. That is the usual size of one. */
const EYES = [
  [0, 0],
  [50, 0],
  [0, 50],
];

/** The corners of the eyes, in modules: the frame of one, and what is in the middle of it. */
export const QR_EYES =
  "[&_[data-slot=qr-modules]_rect]:[rx:min(0.5px,calc(var(--radius)/16))] [&_[data-slot=qr-modules]_rect[fill]]:[rx:min(1.6px,calc(var(--radius)/5))]";

/**
 * A code in the making. Its eyes are where those of the real one will be, and a dark band moves along
 * the diagonal, below a mask of dots. At both ends of its way, the ink that shows is even.
 */
export function QrOutline({ className }: { className: string }) {
  const id = useId();
  return (
    <svg viewBox="-4 -4 65 65" className={className} aria-hidden="true">
      <pattern id={`${id}dots`} width="1" height="1" patternUnits="userSpaceOnUse" fill="#fff">
        <circle cx="0.5" cy="0.5" r="0.4" />
      </pattern>
      <mask id={`${id}mask`} maskUnits="userSpaceOnUse" x="0" y="0" width="57" height="57">
        <rect width="57" height="57" fill={`url(#${id}dots)`} />
      </mask>
      <linearGradient id={`${id}ink`} x2="1" y2="1">
        <stop offset="0.41" stopColor="#dcdde1" />
        <stop offset="0.59" stopColor="#8b8e9b" />
        <stop offset="0.6" stopColor="#dcdde1" />
      </linearGradient>
      <g mask={`url(#${id}mask)`}>
        <rect
          width="142.5"
          height="142.5"
          fill={`url(#${id}ink)`}
          className="animate-in repeat-infinite duration-2000 ease-in-out [transform-box:fill-box] slide-in-from-top-[60%] slide-in-from-left-[60%] motion-reduce:animate-none"
        />
      </g>
      <rect x="23" y="23" width="11" height="11" className="fill-white" />
      {EYES.map(([x = 0, y = 0]) => (
        <g key={`${x} ${y}`} transform={`translate(${x} ${y})`} className="fill-[#dfe0e1]">
          <rect x="-1" y="-1" width="9" height="9" className="fill-white" />
          <rect width="7" height="7" className="[rx:min(2.1px,calc(var(--radius)/4))]" />
          <rect
            x="1"
            y="1"
            width="5"
            height="5"
            className="fill-white [rx:min(1.1px,calc(var(--radius)/7))]"
          />
          <rect
            x="2"
            y="2"
            width="3"
            height="3"
            className="[rx:min(0.5px,calc(var(--radius)/16))]"
          />
        </g>
      ))}
    </svg>
  );
}

/** A network's logo: the app's own, one we know, or its initial. A testnet's is gray. */
export function ChainLogo({ chain }: { chain: Chain }) {
  const icon: unknown = Reflect.get(chain, "iconUrl");
  const [ids, ...paths] = CHAIN_MARKS.find(([known]) => known.includes(chain.id)) ?? [];
  return (
    <span
      className="grid size-5 shrink-0 place-items-center text-xs font-semibold not-has-[svg]:overflow-hidden not-has-[svg]:rounded-[calc(var(--radius)*0.8)] [&>*]:size-full"
      data-slot="chain-logo"
      aria-hidden="true"
    >
      {typeof icon === "string" ? (
        <img src={icon} alt="" />
      ) : ids ? (
        <svg
          viewBox="8 8 80 80"
          fillRule="evenodd"
          className={ids[0] === chain.id ? undefined : "brightness-130 contrast-50 grayscale"}
        >
          {paths.map(([fill, d]) => (
            <path key={d} fill={fill} d={d} />
          ))}
        </svg>
      ) : (
        chain.name.charAt(0).toUpperCase()
      )}
    </span>
  );
}
