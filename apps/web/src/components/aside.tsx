import { Accordion, Accordions } from "fumadocs-ui/components/accordion";
import type { ReactNode } from "react";

/** Depth that a first-time reader can skip. Closed by default. */
export function Aside({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Accordions>
      <Accordion title={title}>{children}</Accordion>
    </Accordions>
  );
}
