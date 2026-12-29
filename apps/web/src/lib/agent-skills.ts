import { createHash } from "node:crypto";
import { frontmatter } from "fumadocs-core/content/md/frontmatter";
import { z } from "zod";

/** The skills that `@cropskit/cli` ships, as they are in its package. */
const files = import.meta.glob<string>("../../../../packages/cli/skills/*/SKILL.md", {
  query: "?raw",
  import: "default",
  eager: true,
});

const about = z.object({ name: z.string(), description: z.string() });

/** By the name of its directory, which is also the one that it gives itself. */
export const agentSkills = new Map(
  Object.values(files).map((text) => {
    const { name, description } = about.parse(frontmatter(text).data);
    const digest = `sha256:${createHash("sha256").update(text).digest("hex")}`;
    return [name, { name, description, digest, text }];
  }),
);
