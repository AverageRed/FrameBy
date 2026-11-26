import type { Metadata } from "next";
import { DocsShell } from "@/components/docs/docs-shell";

export const metadata: Metadata = {
  title: { default: "Frameby Docs", template: "%s · Frameby Docs" },
  description: "Plain-language guides for making storyboards, renders, animatics, and review links in Frameby.",
};

export default function DocsLayout({ children }: { children: React.ReactNode }) {
  return <DocsShell>{children}</DocsShell>;
}
