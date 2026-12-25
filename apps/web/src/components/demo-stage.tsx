import type { CSSProperties, ReactNode, Ref } from "react";

type DemoStageProps = {
  /** The stage itself. Mount the dialogs of the kit in it, and they get its theme. */
  ref?: Ref<HTMLDivElement>;
  className?: string;
  style?: CSSProperties;
  controls?: ReactNode;
  /** A `Readout` of what goes on inside the app. */
  output?: ReactNode;
  /** What to see or do here. Screen readers hear when it changes. */
  note?: ReactNode;
  /** What stays the same, such as where to go next. */
  footer?: ReactNode;
  children: ReactNode;
};

/** The live part of an `ExamplePreview`: an app on a quiet surface, and what drives it below. */
export function DemoStage(props: DemoStageProps): ReactNode {
  const { ref, className = "", style, controls, output, note, footer, children } = props;
  return (
    <>
      <div ref={ref} className={`preview-stage ${className}`} style={style}>
        <div className="preview-scene">{children}</div>
      </div>
      {controls && <div className="preview-controls">{controls}</div>}
      {output}
      {note && (
        <p role="status" className="preview-note">
          {note}
        </p>
      )}
      {footer && <p className="preview-note">{footer}</p>}
    </>
  );
}

/** Spaces, an attribute of a selector, or a word. */
const PARTS = /\s+|\[data-[^\]]*\]|\S+?(?=\[data-|\s|$)/g;

/** Text that follows the app, such as its state. What a line cannot fit hangs below its start. */
export function Readout({ label, children }: { label: string; children: string }): ReactNode {
  return (
    <div className="preview-readout">
      <p>{label}</p>
      <pre>
        {children.split(/(?<=\n)/).map((line, row) => (
          // oxlint-disable-next-line react/no-array-index-key -- a line is its place in the text.
          <span key={row}>
            {Array.from(line.matchAll(PARTS), ({ 0: part, index }) =>
              part.trim() === "" ? part : <span key={index}>{part}</span>,
            )}
          </span>
        ))}
      </pre>
    </div>
  );
}
