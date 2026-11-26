import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  icons: { icon: { url: "/logo-polished.svg", type: "image/svg+xml" } },
  title: "Frameby · Storyboard Studio",
  description: "Build connected storyboards, direct frame variants, and turn approved shots into an animatic.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#141419",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return <html lang="en"><body>{children}</body></html>;
}
