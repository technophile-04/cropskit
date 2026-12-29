import { createFileRoute } from "@tanstack/react-router";
import registry from "../../../../../registry.json";

export const Route = createFileRoute("/r/registry.json")({
  server: { handlers: { GET: () => Response.json(registry) } },
});
