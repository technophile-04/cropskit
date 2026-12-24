import type { Dialog } from "@base-ui/react/dialog";
import type { Popover } from "@base-ui/react/popover";
import { type ReactNode, type RefObject, useEffect, useRef } from "react";
import { Icon, Progress } from "./icon.tsx";

export type PortalContainer = Dialog.Portal.Props["container"];

/** Grows and shrinks its frame along with the content, which CSS alone cannot animate. */
function followHeight(content: HTMLElement | null): (() => void) | undefined {
  const frame = content?.parentElement;
  if (!frame) return undefined;
  const observer = new ResizeObserver(() => {
    // Through the style object, which a Content Security Policy allows, unlike a `style` attribute.
    frame.style.height = `${content.offsetHeight}px`;
  });
  observer.observe(content);
  return () => observer.disconnect();
}

type Props = {
  /** The parts of Base UI that belong to the surface around this. */
  kit: Pick<typeof Dialog | typeof Popover, "Title" | "Close">;
  title: string;
  titleRef: RefObject<HTMLHeadingElement | null>;
  /** Changes when the content is a different view, which then takes the focus. */
  view: string;
  /** Changes when a different screen fades in. One screen can go through several views. */
  screen?: string;
  onBack?: (() => void) | undefined;
  children: ReactNode;
};

/** What a dialog and a popover have in common: a title, a way back, a way out, and one view. */
export function Panel({
  kit,
  title,
  titleRef,
  view,
  screen = view,
  onBack,
  children,
}: Props): ReactNode {
  const { Title, Close } = kit;
  const shownView = useRef(view);
  useEffect(() => {
    if (shownView.current === view) return;
    shownView.current = view;
    // The button that led here is gone. Going back returns to it; otherwise start at the title.
    const surface = titleRef.current?.closest("[data-cropskit]");
    (surface?.querySelector<HTMLElement>("[data-return]") ?? titleRef.current)?.focus();
  }, [view, titleRef]);

  return (
    <>
      <div data-slot="header">
        {onBack && (
          <button type="button" data-slot="back" aria-label="Back" onClick={onBack}>
            <Icon name="back" />
          </button>
        )}
        <Title ref={titleRef} data-slot="title" tabIndex={-1}>
          <span key={title}>{title}</span>
        </Title>
        <Close data-slot="close" aria-label="Close">
          <Icon name="close" />
        </Close>
      </div>
      <div data-slot="scroller">
        <div data-slot="frame">
          <div key={screen} ref={followHeight} data-slot="view">
            {children}
          </div>
        </div>
      </div>
    </>
  );
}

type Outcome = "connected" | "failed";

type NoticeProps = {
  icon: ReactNode;
  /** Whether the user waits for this wallet, or what came of that. */
  progress?: "waiting" | Outcome | undefined;
  children: ReactNode;
};

/** A centred message about one wallet. */
export function Notice({ icon, progress, children }: NoticeProps): ReactNode {
  return (
    <div data-slot="notice">
      <span data-slot="notice-icon" data-outcome={progress === "waiting" ? undefined : progress}>
        {icon}
        {progress && <Progress />}
        {progress === "connected" && <Icon name="check" />}
      </span>
      {children}
    </div>
  );
}
