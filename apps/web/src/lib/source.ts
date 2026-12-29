import { llms, loader } from "fumadocs-core/source";
import { pageSchema } from "fumadocs-core/source/schema";
import { defineDocs } from "fumadocs-mdx/macro";
import { z } from "zod";
import { benchmarksAsMarkdown } from "./benchmarks";
import { stripNotations } from "./notations";
import { docsRoute } from "./shared";

/** Components that show an example live. They add nothing that the text and code do not say. */
const PREVIEWS = new Set(["ExamplePreview", "LivePreview"]);

const docs = defineDocs({
  dir: "content/docs",
  docs: {
    schema: pageSchema.extend({
      /** On a Reference page, the entry point whose exports it covers. */
      package: z.string().optional(),
    }),
    postprocess: {
      includeProcessedMarkdown: {
        filterElement: (node) =>
          "name" in node && PREVIEWS.has(node.name ?? "") ? "children-only" : true,
      },
    },
  },
});

export const docsClient = docs.client();

export const source = loader(docs.toFumadocsSource(), { baseUrl: docsRoute });

export const docsLlms = llms(source, {
  renderPage: async (page) => {
    const text = stripNotations(await page.data.getText("processed")).replace(
      "<Benchmarks />",
      benchmarksAsMarkdown(),
    );
    return `# ${page.data.title} (${page.url})\n\n${page.data.description ?? ""}\n\n${text}`;
  },
});

/** Answers with a page's `.md` twin, `/llms.txt` or `/llms-full.txt`, which are all Markdown. */
export async function markdownAt(path: string): Promise<Response> {
  const response = await docsLlms.serve(path);
  if (!response) return new Response(null, { status: 404 });
  response.headers.set("Content-Type", "text/markdown; charset=utf-8");
  return response;
}

export const serveMarkdown = ({ request }: { request: Request }): Promise<Response> =>
  // The prerenderer asks for every path with a trailing slash.
  markdownAt(new URL(request.url).pathname.replace(/\/$/, ""));
