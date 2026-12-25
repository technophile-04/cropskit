import { type ReactNode, useState } from "react";

/** Line glyphs on a 24-unit grid. They take the color of the text around them. */
const GLYPHS = {
  alert: "M12 9v4m0 3.5v.01M12 3 2 20h20z",
  back: "m15 18-6-6 6-6",
  check: "M20 6 9 17l-5-5",
  close: "M18 6 6 18M6 6l12 12",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  down: "m7 10 5 5 5-5",
  external: "M14 4h6v6m0-6-9 9m7 2v5H4V6h5",
  leave: "M10 4H4v16h6m5-12 4 4-4 4m4-4H9",
  passkey: "M8 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm4-4h9v4m-4-4v3",
  qr: "M4 4h6v6H4zm10 0h6v6h-6zM4 14h6v6H4zm10 0h2v2m4-2v6h-6",
  wallet: "M17 7V3H5a2 2 0 0 0 0 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5m14 9v.01",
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

/** Holds the place of text that is on its way. */
export function Skeleton({ label }: { label?: string }): ReactNode {
  return (
    <>
      <span data-slot="skeleton" />
      <span data-visually-hidden="">{label}</span>
    </>
  );
}

type WalletIconProps = { name: string; icon?: string | undefined; children?: ReactNode };

/**
 * A wallet's own mark. Without one, `children`, or a key for a passkey, or the first letter of any
 * other name.
 */
export function WalletIcon({ name, icon, children }: WalletIconProps): ReactNode {
  return (
    <span data-slot="wallet-icon" aria-hidden="true">
      {/* Wallets pad their icons with spaces and line breaks. */}
      <Picture src={icon?.trim()}>
        {children ||
          (/passkey/i.test(name) ? <Icon name="passkey" /> : name.charAt(0).toUpperCase())}
      </Picture>
    </span>
  );
}
