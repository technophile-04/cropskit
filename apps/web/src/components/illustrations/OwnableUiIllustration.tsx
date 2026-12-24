import { useState, type ReactNode } from "react";
import { Ether, Figure } from "./Figure";

const modes = ["editorial", "win95", "source"] as const;
type Mode = (typeof modes)[number];
const views = {
  editorial: { title: "Editorial", x: 116, width: 168, radius: 21 },
  win95: { title: "Win95", x: 116, width: 168, radius: 0 },
  source: { title: "Source", x: 132, width: 244, radius: 5 },
};

function Editorial(): ReactNode {
  return (
    <>
      <text x="100" y="57" fontSize="16" fontWeight="700">
        cropskit
      </text>
      <path
        d="M266 190V216L273 209L279 222L285 219L279 206H290Z"
        stroke="var(--ck-paper)"
        fill="currentColor"
        strokeWidth="2"
      />
      <path d="M80 72H320" stroke="var(--ck-line)" />
      <path d="M291 47l10 10m0-10-10 10" stroke="currentColor" strokeWidth="1.6" />
      <g transform="translate(200 117)" color="var(--ck-violet)">
        <path d="M-80 0H-36M36 0H80M-60-7H-44M44 7H60" stroke="var(--ck-line)" />
        <path d="M-36 0-30-3V3ZM36 0 30-3V3Z" fill="currentColor" />
        <g transform="scale(.65)">
          <Ether />
        </g>
      </g>
    </>
  );
}

function Win95(): ReactNode {
  return (
    <g shapeRendering="crispEdges">
      <path d="M80 224V32H320L318 34H82V222Z" fill="white" />
      <path d="M80 224H320V32L318 34V222H82Z" fill="black" />
      <path d="M82 222H318V34L316 36V220H84Z" fill="#808080" />
      <path d="M86 38H314V64H86Z" fill="#000080" />
      <path d="M292 42H310V60H292Z" fill="#c0c0c0" />
      <path d="M292 60V42H310L308 44H294V58ZM116 204V162H284L282 164H118V202Z" fill="white" />
      <path d="M292 60H310V42L308 44V58H294ZM116 204H284V162L282 164V202H118Z" fill="black" />
      <path d="M118 202H282V164L280 166V200H120Z" fill="#808080" />
      <path d="M297 47l8 8m-8 0 8-8" stroke="black" strokeWidth="2" />
      <path d="M122 168H278V198H122Z" stroke="black" strokeDasharray="2 2" />
      <text x="94" y="57" fontSize="16" fontWeight="700" color="white">
        cropskit
      </text>
      <path
        d="M266 190h2v2h2v2h2v2h2v2h2v2h2v2h2v2h2v2h2v2h-8v4h2v4h2v4h-4v-4h-2v-4h-2v-4h-2v2h-2v2h-2Z"
        stroke="black"
        fill="white"
        strokeWidth="2"
      />
      <g transform="translate(200 114) scale(3)">
        <path d="M0-12H1V-10H2V-8H3V-6H4V-4H5V-2H6V0H4V1H2V2H0Z" fill="#000080" />
        <path d="M0-12H-1V-10H-2V-8H-3V-6H-4V-4H-5V-2H-6V0H-4V1H-2V2H0Z" fill="#5656e4" />
        <path
          d="M0-3H2V-2H4V-1H6V0H4V1H2V2H0ZM0 4H2V3H4V2H6V3H5V5H4V6H3V8H2V9H1V11H0Z"
          fill="black"
        />
        <path
          d="M0-3H-2V-2H-4V-1H-6V0H-4V1H-2V2H0ZM0 4H-2V3H-4V2H-6V3H-5V5H-4V6H-3V8H-2V9H-1V11H0Z"
          fill="#000080"
        />
      </g>
    </g>
  );
}

function SourceTree(): ReactNode {
  return (
    <g className="ck-mono">
      <path d="M69 80V116H91M109 128V183H132" stroke="var(--ck-rule)" />
      <g color="var(--ck-green)" stroke="currentColor">
        <path d="M278 81V150" strokeDasharray="4 3" />
        <path d="M272 145l6 6 6-6M236 68l14-14m-6 14 6-6" strokeWidth="2" />
        <text x="260" y="67" stroke="none">
          shadcn
        </text>
      </g>
      {[
        ["src/", 69, 65],
        ["components/", 109, 116],
      ].map(([name, x, y]) => (
        <g key={name} transform={`translate(${x} ${y})`}>
          <path
            d="M-12 9V-10H-3L1-6H12V9ZM-12-3H12"
            stroke="var(--ck-violet)"
            fill="var(--ck-tint)"
            strokeLinejoin="round"
            strokeWidth="1.5"
          />
          <text x="23" y="5">
            {name}
          </text>
        </g>
      ))}
      <g stroke="var(--ck-violet)" strokeWidth="1.5">
        <path d="M148 173H159L165 179V193H148ZM159 173V179H165" />
        <path d="M155 182l-3 3 3 3m3-6 3 3-3 3" />
      </g>
      <text x="176" y="188">
        cropskit-connect.tsx
      </text>
    </g>
  );
}

export function OwnableUiIllustration({ mode }: { mode?: Mode } = {}): ReactNode {
  const [selection, setSelection] = useState<Mode>("editorial");
  const current = mode ?? selection;
  const view = views[current];
  const source = current === "source";
  const classic = current === "win95";
  return (
    <Figure
      label={
        source
          ? "shadcn copies src/components/cropskit-connect.tsx directly into your repository."
          : `The same Connect wallet button rendered in the ${view.title} preset.`
      }
      controls={
        mode === undefined &&
        modes.map((value) => (
          <button
            key={value}
            className="ck-mode"
            type="button"
            aria-pressed={current === value}
            onClick={() => setSelection(value)}
          >
            {views[value].title}
          </button>
        ))
      }
    >
      <path
        d="M80 15V241M320 15V241M35 32H365M35 224H365"
        stroke="var(--ck-line)"
        strokeDasharray="3 4"
      />
      <path
        d="M57 32H69M63 26V38M331 32H343M337 26V38M57 224H69M63 218V230M331 224H343M337 218V230"
        stroke="var(--ck-rule)"
      />
      <g className="ck-ownable" data-mode={current}>
        <rect
          className="ck-window"
          x="80"
          y="32"
          width="240"
          height="192"
          rx={classic ? 0 : 18}
          fill={classic ? "#c0c0c0" : "var(--ck-paper)"}
          stroke="var(--ck-rule)"
          opacity={source ? 0 : 1}
        />
        <rect
          className="ck-action"
          x={view.x}
          y="162"
          width={view.width}
          height="42"
          rx={view.radius}
        />
        <g className="ck-imprint" key={current}>
          {source ? (
            <SourceTree />
          ) : (
            <>
              {classic ? <Win95 /> : <Editorial />}
              <text
                x="200"
                y="189"
                textAnchor="middle"
                color={classic ? "black" : "var(--ck-paper)"}
                fontSize="16"
                fontWeight="600"
              >
                Connect wallet
              </text>
            </>
          )}
        </g>
      </g>
    </Figure>
  );
}
