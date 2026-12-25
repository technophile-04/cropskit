import type { ReactNode } from "react";

type ToggleProps = { isOn: boolean; onChange: (isOn: boolean) => void; children: ReactNode };

/** A prop of an example that is there or not. */
export function Toggle({ isOn, onChange, children }: ToggleProps): ReactNode {
  return (
    <label className="toggle">
      <input
        type="checkbox"
        checked={isOn}
        onChange={(event) => onChange(event.currentTarget.checked)}
      />
      {children}
    </label>
  );
}
