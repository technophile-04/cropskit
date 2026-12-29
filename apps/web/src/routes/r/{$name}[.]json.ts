import { createFileRoute } from "@tanstack/react-router";
import { registryBlock } from "@/lib/registry-blocks";

export const Route = createFileRoute("/r/{$name}.json")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const block = await registryBlock(params.name);
        return block ? Response.json(block) : new Response(null, { status: 404 });
      },
    },
  },
});
