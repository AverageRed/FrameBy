export type DocsNavItem = {
  href: string;
  title: string;
  description: string;
};

export type DocsNavGroup = {
  title: string;
  items: DocsNavItem[];
};

export const docsNav: DocsNavGroup[] = [
  {
    title: "Start here",
    items: [
      { href: "/docs", title: "What is Frameby?", description: "The short version, in plain language" },
      { href: "/docs/getting-started", title: "Get started", description: "Run Frameby and make a first board" },
      { href: "/docs/tour", title: "A tour of the app", description: "Every panel and where it lives" },
    ],
  },
  {
    title: "Make a storyboard",
    items: [
      { href: "/docs/projects", title: "Projects and templates", description: "Folders, imports, and starting points" },
      { href: "/docs/shots", title: "Shots, takes, and variants", description: "Direct the frames and keep the best take" },
      { href: "/docs/references", title: "References and continuity", description: "Keep faces, products, and places consistent" },
      { href: "/docs/timeline", title: "Timeline and playback", description: "Order shots, time the cut, watch it back" },
    ],
  },
  {
    title: "Generate media",
    items: [
      { href: "/docs/rendering", title: "Rendering and models", description: "How a prompt becomes a still or clip" },
      { href: "/docs/ai-providers", title: "AI providers and keys", description: "OpenRouter, OpenAI, Ollama, and friends" },
      { href: "/docs/adapters", title: "ComfyUI, Fal, and Replicate", description: "Connect your own image and video models" },
    ],
  },
  {
    title: "Deliver",
    items: [
      { href: "/docs/export", title: "Exports", description: "Video, GIF, slides, PDFs, edit lists, and backups" },
      { href: "/docs/review", title: "Client review links", description: "Share a cut and collect pinned notes" },
    ],
  },
  {
    title: "Setup and help",
    items: [
      { href: "/docs/accounts", title: "Accounts and backups", description: "Sign-in, workspace lock, and recovery" },
      { href: "/docs/mcp", title: "Agents and MCP", description: "Let another tool edit the board" },
      { href: "/docs/troubleshooting", title: "Troubleshooting", description: "When something does not work" },
      { href: "/docs/license", title: "License", description: "Personal and noncommercial use" },
    ],
  },
];

export const docsOrder = docsNav.flatMap((group) => group.items);

export function adjacentDocs(pathname: string) {
  const index = docsOrder.findIndex((item) => item.href === pathname);
  if (index === -1) return { previous: undefined, next: undefined };
  return {
    previous: index > 0 ? docsOrder[index - 1] : undefined,
    next: index < docsOrder.length - 1 ? docsOrder[index + 1] : undefined,
  };
}
