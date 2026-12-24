import type { ReactNode } from "react";
import results from "../../../../benchmarks/results.json";

/** Where AppKit says what its license is. */
export const APPKIT_LICENSE = "https://github.com/reown-com/appkit/blob/main/LICENSE.md";

/** The kits side by side. All with WalletConnect, which the other three always bring along. */
const KITS = [
  { name: "cropskit", app: results.apps["cropskit with WalletConnect"], license: "MIT" },
  { name: "RainbowKit 2.2.11", app: results.apps["@rainbow-me/rainbowkit@2.2.11"], license: "MIT" },
  { name: "ConnectKit 1.9.2", app: results.apps["connectkit@1.9.2"], license: "BSD-2-Clause" },
  {
    name: "AppKit 2.0.0",
    app: results.apps["@reown/appkit@2.0.0"],
    license: "Proprietary (Reown Community License)",
    source: APPKIT_LICENSE,
  },
] as const;

type App = (typeof KITS)[number]["app"];
const kB = (bytes: number): string =>
  `${(bytes / 1_000).toLocaleString("en", { maximumFractionDigits: 0 })} kB`;

const ROWS: { label: string; of: (app: App) => string }[] = [
  { label: "Runs on", of: ({ kitOnly }) => kitOnly.baseline },
  { label: "JavaScript the kit adds at page load", of: ({ kitOnly }) => kB(kitOnly.jsLoaded) },
  { label: "All the JavaScript it can load", of: ({ kitOnly }) => kB(kitOnly.jsTotal) },
  {
    label: `Requests in ${results.idleSeconds} idle seconds, before any click`,
    of: ({ idle }) => String(idle.requests + idle.webSockets),
  },
  { label: "Packages in the whole app", of: ({ nodeModules }) => String(nodeModules.packages) },
];

const bare = results.apps.cropskit.kitOnly;
const [ours, rainbowkit] = [KITS[0].app.kitOnly, KITS[1].app.kitOnly];
/** What the page may say about our size, before anyone gets to the table. */
export const ADDED: string = kB(ours.jsLoaded);
const measured = new Date(results.date).toLocaleDateString("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const { processor, chromium } = results.environment;

/** Straight from the benchmark's own file, so that nobody can polish them here. */
export function Numbers(): ReactNode {
  return (
    <section className="numbers" aria-labelledby="numbers">
      <h2 id="numbers">The numbers, including the ones we lose.</h2>
      {/* Scrolls on a phone, so it has to be in reach of the keyboard. */}
      {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
      <div className="table" role="region" aria-label="Kits side by side" tabIndex={0}>
        <table>
          <thead>
            <tr>
              <td />
              {KITS.map(({ name }) => (
                <th key={name} scope="col">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.map(({ label, of }) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                {KITS.map(({ name, app }) => (
                  <td key={name}>{of(app)}</td>
                ))}
              </tr>
            ))}
            <tr>
              <th scope="row">License</th>
              {KITS.map((kit) => (
                <td key={kit.name}>
                  {"source" in kit ? (
                    <a href={kit.source} target="_blank" rel="noreferrer">
                      {kit.license}
                    </a>
                  ) : (
                    kit.license
                  )}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <p>
        <strong>Where we don’t win.</strong> We ship {(ours.cssLoaded / 1_000).toFixed(1)} kB of CSS
        and RainbowKit {(rainbowkit.cssLoaded / 1_000).toFixed(1)} kB. With WalletConnect, cropskit
        adds {ours.packages} packages to a wagmi app and RainbowKit {rainbowkit.packages}, because
        wagmi 2 already brings most of them. {kB(ours.jsLoaded)} is not nothing either: it doubles a
        bare wagmi page.
      </p>
      <p>
        <strong>How we measured.</strong> {measured}, {processor}, Chromium {chromium.split(".")[0]}
        , gzipped. Each number is the page with the kit minus the same page without it. All four
        include WalletConnect; without it, cropskit adds {kB(bare.jsLoaded)}. The WalletConnect
        project ID was a placeholder, so its services refused some requests, and idle requests vary
        by one or two between runs. Run it yourself: <code>pnpm bench</code>.
      </p>
    </section>
  );
}
