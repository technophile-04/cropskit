import { encodeQr, renderQrSvg } from "@cropskit/core/pairing";
import { type ReactNode, useMemo } from "react";

/** Black on white in dark mode too, because many cameras cannot read an inverted code. */
export function QrCode(props: { slot: string; label: string; text: string }): ReactNode {
  const { slot, label, text } = props;
  const svg = useMemo(() => ({ __html: renderQrSvg(encodeQr(text)) }), [text]);
  // `renderQrSvg` writes nothing but numbers into its markup, so this cannot inject anything.
  return <div data-slot={slot} role="img" aria-label={label} dangerouslySetInnerHTML={svg} />;
}
