import type { ReactNode, Ref } from "react";

type DemoStageProps = {
  /** The stage itself. Mount the dialogs of the kit in it, and they get its theme. */
  ref?: Ref<HTMLDivElement>;
  controls?: ReactNode;
  /** What to see or do here. Screen readers hear when it changes. */
  note?: ReactNode;
  /** What stays the same, such as where to go next. */
  footer?: ReactNode;
  children: ReactNode;
};

/** The live part of an `ExamplePreview`: an app on a quiet surface, and what drives it below. */
export function DemoStage({ ref, controls, note, footer, children }: DemoStageProps): ReactNode {
  return (
    <>
      <div ref={ref} className="preview-stage">
        <div className="preview-scene">{children}</div>
      </div>
      {controls && <div className="preview-controls">{controls}</div>}
      {note && (
        <p role="status" className="preview-note">
          {note}
        </p>
      )}
      {footer && <p className="preview-note">{footer}</p>}
    </>
  );
}
