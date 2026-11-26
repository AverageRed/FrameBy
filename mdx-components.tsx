import type { ComponentPropsWithoutRef } from "react";
import type { MDXComponents } from "mdx/types";
import NextLink from "next/link";
import {
  Callout,
  DocCard,
  DocCards,
  Faq,
  FileTree,
  KbdRow,
  Key,
  PageHeader,
  Pill,
  Question,
  Screenshot,
  ScreenshotPair,
  Step,
  Steps,
} from "@/components/docs/mdx";

const components = {
  PageHeader,
  Screenshot,
  ScreenshotPair,
  Callout,
  Steps,
  Step,
  DocCards,
  DocCard,
  Key,
  Pill,
  Faq,
  Question,
  KbdRow,
  FileTree,
  h2: ({ id, children, ...props }: ComponentPropsWithoutRef<"h2">) => (
    <h2 id={id} {...props}>
      {children}
      {id ? <a className="docs-heading-anchor" href={`#${id}`} aria-label="Link to this section">#</a> : null}
    </h2>
  ),
  h3: ({ id, children, ...props }: ComponentPropsWithoutRef<"h3">) => (
    <h3 id={id} {...props}>
      {children}
      {id ? <a className="docs-heading-anchor" href={`#${id}`} aria-label="Link to this section">#</a> : null}
    </h3>
  ),
  a: ({ href = "", children, ...props }: ComponentPropsWithoutRef<"a">) =>
    href.startsWith("/") && !href.startsWith("//")
      ? <NextLink href={href} {...props}>{children}</NextLink>
      : <a href={href} {...props}>{children}</a>,
  table: ({ children, ...props }: ComponentPropsWithoutRef<"table">) => (
    <div className="docs-table-wrap"><table {...props}>{children}</table></div>
  ),
} satisfies MDXComponents;

export function useMDXComponents(): MDXComponents {
  return components;
}
