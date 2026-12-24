import { createFileRoute, notFound, useLocation, useNavigate } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import {
  DocsBody,
  DocsDescription,
  DocsPage,
  DocsTitle,
  MarkdownCopyButton,
  ViewOptionsPopover,
} from "fumadocs-ui/layouts/docs/page";
import { Suspense, use, useEffect } from "react";
import { mdxComponents } from "@/components/mdx";
import { findRedirect } from "@/lib/redirects";
import { appName } from "@/lib/shared";
import { docsClient, source } from "@/lib/source";

export const Route = createFileRoute("/docs/$")({
  component: Page,
  loader: async ({ params }) => {
    // oxlint-disable-next-line no-underscore-dangle -- the router's name for the rest of the path
    const page = await loadPage({ data: params._splat?.split("/") ?? [] });
    await docsClient.getPage(page.path)?.preload();
    return page;
  },
  head: ({ loaderData }) => ({
    meta: loaderData
      ? [
          { title: `${loaderData.title} | ${appName}` },
          { name: "description", content: loaderData.description },
        ]
      : [],
  }),
});

const loadPage = createServerFn({ method: "GET" })
  .validator((slugs: string[]) => slugs)
  .handler(async ({ data: slugs }) => {
    const page = source.getPage(slugs);
    if (!page) throw notFound();
    return {
      path: page.path,
      title: page.data.title,
      description: page.data.description,
      markdownUrl: `${page.url}.md`,
    };
  });

/** Follows an old link to an anchor that has moved. The server never sees the anchor. */
function useMovedAnchor(): void {
  const { pathname, hash } = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    if (hash === "" || document.getElementById(hash)) return;
    const href = findRedirect(`${pathname.replace(/\/$/, "")}#${hash}`);
    if (href !== undefined) void navigate({ href, replace: true });
  }, [pathname, hash, navigate]);
}

function Page() {
  return (
    <Suspense>
      <Content />
    </Suspense>
  );
}

function Content() {
  const { path, title, description, markdownUrl } = Route.useLoaderData();
  const page = docsClient.getPage(path);
  if (!page) throw new Error(`unknown page: ${path}`);

  const { toc } = use(page.load());
  const MDX = page.body;
  useMovedAnchor();

  return (
    <DocsPage toc={toc}>
      <DocsTitle>{title}</DocsTitle>
      <DocsDescription>{description}</DocsDescription>
      <div className="-mt-4 flex flex-row items-center gap-2 border-b pb-6">
        <MarkdownCopyButton markdownUrl={markdownUrl} />
        <ViewOptionsPopover markdownUrl={markdownUrl} />
      </div>
      <DocsBody>
        <MDX components={mdxComponents} />
      </DocsBody>
    </DocsPage>
  );
}
