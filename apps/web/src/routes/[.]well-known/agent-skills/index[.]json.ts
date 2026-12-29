import { createFileRoute } from "@tanstack/react-router";
import { agentSkills } from "@/lib/agent-skills";
import { siteUrl } from "@/lib/shared";

/** The index of Agent Skills Discovery 0.2.0. */
const index = () => ({
  $schema: "https://schemas.agentskills.io/discovery/0.2.0/schema.json",
  skills: Array.from(agentSkills.values(), ({ name, description, digest }) => ({
    name,
    type: "skill-md",
    description,
    url: `${siteUrl}/.well-known/agent-skills/${name}/SKILL.md`,
    digest,
  })),
});

export const Route = createFileRoute("/.well-known/agent-skills/index.json")({
  server: { handlers: { GET: () => Response.json(index()) } },
});
