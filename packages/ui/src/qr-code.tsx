import { encodeQr, renderQrSvg } from "@cropskit/core/pairing";
import { type ReactNode, useMemo } from "react";

type Props = {
  slot: string;
  label: string;
  /** `undefined` while there is no code yet. The frame then shows the outline of one. */
  text: string | undefined;
  /** Draws dots instead of squares. */
  isRounded?: boolean;
  /** A small mark for the middle, which the code leaves room for. */
  children?: ReactNode;
};

/** Black on white in dark mode too, because many cameras cannot read an inverted code. */
export function QrCode({ slot, label, text, isRounded = false, children }: Props): ReactNode {
  const hasHole = Boolean(children);
  const svg = useMemo(
    () => text && { __html: renderQrSvg(encodeQr(text), { isRounded, hasHole }) },
    [text, isRounded, hasHole],
  );
  return (
    <div data-slot={svg ? slot : "qr-placeholder"} role={svg && "img"} aria-label={svg && label}>
      {isRounded && (
        <span data-slot="qr-skeleton">
          <i />
          <i />
          <i />
        </span>
      )}
      {/* `renderQrSvg` writes nothing but numbers into its markup, so this cannot inject anything. */}
      {svg && <div data-slot="qr-modules" dangerouslySetInnerHTML={svg} />}
      {hasHole && <span data-slot="qr-badge">{children}</span>}
    </div>
  );
}
