import "./globals.css";
import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  applicationName: "GIFTORA",
  title: {
    default: "GIFTORA",
    template: "%s | GIFTORA",
  },
  description: "GIFTORA - Rewards and loyalty for cafes, restaurants, salons and local businesses.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [{ url: "/giftora-icon.svg", type: "image/svg+xml" }],
    shortcut: ["/giftora-icon.svg"],
    apple: [{ url: "/giftora-icon.svg", type: "image/svg+xml" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#24183f",
  colorScheme: "light",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
