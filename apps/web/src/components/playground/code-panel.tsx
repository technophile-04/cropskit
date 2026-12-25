import { DynamicCodeBlock } from "fumadocs-ui/components/dynamic-codeblock";
import { type ReactNode, useState } from "react";
import { cssOf, type Scheme } from "@/lib/sandbox/themes";
// The files that the stage runs on, as they are.
import commandCss from "./styles/command.css?raw";
// oxlint-disable-next-line import/default -- Vite adds one, with the text of the file.
import commandSource from "./styles/command.tsx?raw";
import slopCss from "./styles/slop.css?raw";
import win95Css from "./styles/win95.css?raw";
import { type Look, type StyleId, variablesOf } from "./themes";

type Snippet = { name: string; about: string; lang: string; code: string };

const REGISTRY = `npx @cropskit/cli add ui

# The source is yours from here, on your own button, dialog and tokens:
#   components/cropskit-connect.tsx
#   components/cropskit-account.tsx
#   components/cropskit-network.tsx
#   components/cropskit-parts.tsx`;

const skin = (code: string): Snippet[] => [
  { name: "CSS", about: "Plain CSS on the documented data-slot names.", lang: "css", code },
];

const SNIPPETS: Record<StyleId, Snippet[] | undefined> = {
  default: undefined,
  mono: undefined,
  win95: skin(win95Css),
  slop: skin(slopCss),
  command: [
    {
      name: "React",
      about:
        "The component on the stage, on useConnectDialog and useWallet. No @cropskit/ui in it.",
      lang: "tsx",
      code: commandSource,
    },
    {
      name: "CSS",
      about: "Its stylesheet, on the tokens of shadcn/ui.",
      lang: "css",
      code: commandCss,
    },
  ],
};

const tokensOf = (look: Look, scheme: Scheme): Snippet[] => [
  {
    name: "CSS tokens",
    about: "Set them in your stylesheet, and every surface follows.",
    lang: "css",
    code: cssOf(variablesOf(look, scheme), scheme === "dark" ? ".dark" : ":root"),
  },
  {
    name: "shadcn registry",
    about: "Or copy the components into your app, and change them as you like.",
    lang: "sh",
    code: REGISTRY,
  },
];

export default function CodePanel({ look, scheme }: { look: Look; scheme: Scheme }): ReactNode {
  const [chosen, setChosen] = useState<string>();
  const snippets = SNIPPETS[look.style] ?? tokensOf(look, scheme);
  const shown = snippets.find(({ name }) => name === chosen) ?? snippets[0];
  if (!shown) return null;
  return (
    <>
      <div role="group" aria-label="Code">
        {snippets.map(({ name }) => (
          <button
            key={name}
            type="button"
            aria-pressed={name === shown.name}
            onClick={() => setChosen(name)}
          >
            {name}
          </button>
        ))}
      </div>
      <p>{shown.about}</p>
      <DynamicCodeBlock lang={shown.lang} code={shown.code.trim()} />
    </>
  );
}
