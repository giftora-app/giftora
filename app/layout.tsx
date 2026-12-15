import "./globals.css";
import type { Metadata } from "next";
export const metadata: Metadata = { title: "GIFTORA", description: "Customer rewards for local businesses" };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en"><body>{children}</body></html>; }
