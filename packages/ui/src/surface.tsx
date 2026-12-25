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

/** What stands in for the parts of Base UI in a surface that is part of the page. */
const PLAIN = { Title: "h2", Close: "button" } as const;

type PanelProps = {
  /** The parts of Base UI that belong to the surface around this, if it opens and closes. */
  kit?: Pick<typeof Dialog | typeof Popover, "Title" | "Close">;
  title: string;
  titleRef: RefObject<HTMLHeadingElement | null>;
  /** Of a part of the page: whether the user is in it, or was until the pressed button went away. */
  hasFocus?: RefObject<boolean>;
  /** Changes when the content is a different view, which then takes the focus. */
  view: string;
  /** Changes when a different screen fades in. One screen can go through several views. */
  screen?: string;
  onBack?: (() => void) | undefined;
  /** Without a `kit`, there is a way out only with this. */
  onClose?: (() => void) | undefined;
  children: ReactNode;
};

/** What all surfaces have in common: a title, a way back, a way out, and one view. */
export function Panel(props: PanelProps): ReactNode {
  const { kit, title, titleRef, hasFocus, view, screen = view, onBack, onClose } = props;
  const { Title, Close } = kit ?? PLAIN;
  const shownView = useRef(view);
  useEffect(() => {
    if (shownView.current === view) return;
    shownView.current = view;
    // Nobody else in the page has their focus taken, or the page scrolled to here.
    if (hasFocus && !hasFocus.current) return;
    // The button that led here is gone. Going back returns to it; otherwise start at the title.
    const surface = titleRef.current?.closest("[data-cropskit]");
    (surface?.querySelector<HTMLElement>("[data-return]") ?? titleRef.current)?.focus();
  }, [view, titleRef, hasFocus]);
  useEffect(() => {
    // The pressed button made way for something else in the same view.
    if (hasFocus?.current && document.activeElement === document.body)
      titleRef.current?.focus({ preventScroll: true });
  });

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
        {(kit ?? onClose) && (
          <Close type="button" data-slot="close" aria-label="Close" onClick={onClose}>
            <Icon name="close" />
          </Close>
        )}
      </div>
      <div data-slot="scroller">
        <div data-slot="frame">
          <div key={screen} ref={followHeight} data-slot="view">
            {props.children}
          </div>
        </div>
      </div>
    </>
  );
}

type InlineProps = Omit<PanelProps, "kit" | "titleRef" | "hasFocus"> & {
  /** Of the element itself: its slot, its state and the app's own class. */
  attributes: { "data-slot": string; className?: string | undefined };
};

/** The same in the flow of the page: nothing behind it is covered, and nothing traps the focus. */
export function InlinePanel({ attributes, ...props }: InlineProps): ReactNode {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const hasFocus = useRef(false);
  return (
    <section
      {...attributes}
      data-cropskit=""
      data-view={props.view}
      aria-label={props.title}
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
      <Panel {...props} titleRef={titleRef} hasFocus={hasFocus} />
    </section>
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
