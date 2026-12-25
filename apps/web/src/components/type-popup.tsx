import { PopupContent } from "fumadocs-twoslash/ui";
import { type ComponentProps, useRef } from "react";

/** The popup with the type of a name in a code block. */
export function TypePopup(props: ComponentProps<typeof PopupContent>) {
  const popup = useRef<HTMLDivElement>(null);
  return (
    <PopupContent
      {...props}
      ref={popup}
      aria-label="Type information"
      // Back to the name for a reader who was in the popup. A mouse that only passes takes no focus.
      finalFocus={() => popup.current?.contains(document.activeElement) ?? false}
    />
  );
}
