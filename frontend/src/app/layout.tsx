import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { TopBar } from "@/components/top-bar";
import { segmentColorCss } from "@/lib/segments";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Witomni Customer Intelligence",
  description:
    "See who your customers are, who will buy again, and what to do next.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-theme="dark" className={`${inter.variable} h-full antialiased`}>
      <head>
        <style>{segmentColorCss()}</style>
      </head>
      <body className="min-h-full">
        <TopBar />
        <main className="mx-auto w-full max-w-[1200px] px-4 pt-10 pb-20 md:px-8">{children}</main>
      </body>
    </html>
  );
}
