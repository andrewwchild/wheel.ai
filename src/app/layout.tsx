import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Wheel",
  description: "Shipped features and near-term roadmap, in one briefing.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen">{children}</body>
    </html>
  );
}
