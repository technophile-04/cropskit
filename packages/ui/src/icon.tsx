import { type ReactNode, useState } from "react";

/** Line glyphs on a 24-unit grid. They take the color of the text around them. */
const GLYPHS = {
  alert:
    "M12 8v5m0 3.5v.01M10.3 4 2.5 17.5a2 2 0 0 0 1.7 3h15.6a2 2 0 0 0 1.7-3L13.7 4a2 2 0 0 0-3.4 0z",
  back: "m15 18-6-6 6-6",
  check: "M20 6 9 17l-5-5",
  close: "M18 6 6 18M6 6l12 12",
  copy: "M11 9h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2zM5 15a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2",
  down: "m7 10 5 5 5-5",
  external: "M14 4h6v6m0-6-9 9m7 1v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4",
  leave: "M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4m5-12 4 4-4 4m4-4H9",
  passkey:
    "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-7 9a7 7 0 0 1 10.5-6M18 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm0 0v6m0-1.5 2-1.5",
  qr: "M4 4h6v6H4zm10 0h6v6h-6zM4 14h6v6H4zm10 0h2v2m4-2v6h-6",
  wallet:
    "M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h14a2 2 0 0 1 2 2v3M3 5v13a3 3 0 0 0 3 3h13a2 2 0 0 0 2-2v-3m0-4h-4a2 2 0 0 0 0 4h4z",
};

export function Icon({ name }: { name: keyof typeof GLYPHS }): ReactNode {
  return (
    <svg data-icon={name} viewBox="0 0 24 24" aria-hidden="true">
      <path d={GLYPHS[name]} />
    </svg>
  );
}

/** An image from outside, or `children` when there is none or it does not load. */
export function Picture(props: { src: string | undefined; children: ReactNode }): ReactNode {
  const { src, children } = props;
  const [broken, setBroken] = useState<string>();
  if (!src || src === broken) return children;
  return <img src={src} alt="" onError={() => setBroken(src)} />;
}

/** Traces what the user waits for. It closes once the wallet answers. */
export function Progress(): ReactNode {
  return (
    <svg data-slot="progress" viewBox="0 0 80 80" aria-hidden="true">
      <rect x="2" y="2" width="76" height="76" />
      <rect x="2" y="2" width="76" height="76" pathLength="100" />
    </svg>
  );
}

/** A wallet's own mark. Without one, a key for a passkey, and the first letter of any other name. */
export function WalletIcon({ name, icon }: { name: string; icon?: string | undefined }): ReactNode {
  return (
    <span data-slot="wallet-icon" aria-hidden="true">
      {/* Wallets pad their icons with spaces and line breaks. */}
      <Picture src={icon?.trim()}>
        {/passkey/i.test(name) ? <Icon name="passkey" /> : name.charAt(0).toUpperCase()}
      </Picture>
    </span>
  );
}
