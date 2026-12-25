import "./choice.css";
import { type ReactNode, useId } from "react";

type ChoiceProps<Id extends string> = {
  label: string;
  /** How the options look. They are radio buttons in any case. */
  kind?: "segments" | "list" | "swatches";
  options: { [Each in Id]?: { name: string } };
  value: Id;
  isDisabled?: boolean;
  colorOf?: (id: Id) => string;
  onChange: (id: Id) => void;
};

/** One of a few options, all in view. Radio buttons underneath, so that arrow keys work. */
export function Choice<Id extends string>({
  label,
  kind = "segments",
  options,
  value,
  isDisabled = false,
  colorOf,
  onChange,
}: ChoiceProps<Id>): ReactNode {
  const name = useId();
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- `Object.entries` forgets the keys.
  const entries = Object.entries(options) as [Id, { name: string }][];
  return (
    <fieldset className="choice" data-kind={kind} disabled={isDisabled}>
      <legend>{label}</legend>
      <div>
        {entries.map(([id, option]) => (
          <label key={id}>
            <input
              type="radio"
              name={name}
              value={id}
              checked={id === value}
              onChange={() => onChange(id)}
            />
            {colorOf && <i style={{ backgroundColor: colorOf(id) }} />}
            <span>{option.name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
