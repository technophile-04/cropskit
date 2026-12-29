import { createFileRoute } from "@tanstack/react-router";
import { agentSkills } from "@/lib/agent-skills";

export const Route = createFileRoute("/.well-known/agent-skills/$name/SKILL.md")({
  server: {
    handlers: {
      GET: ({ params }) => {
        const skill = agentSkills.get(params.name);
        if (!skill) return new Response(null, { status: 404 });
        return new Response(skill.text, {
          headers: { "Content-Type": "text/markdown; charset=utf-8" },
        });
      },
    },
  },
});
