import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "真尺 · 全网看宣传，知乎看实测",
  description:
    "知乎黑客松 S3 参赛作品：贴一段宣传语或直接在知乎刷回答时划词唤起，用知乎一线实测帮你一眼辨真伪。",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="min-h-screen bg-[#F5F5F7] text-[#1D1D1F] selection:bg-[#0066FF] selection:text-white">
        {children}
      </body>
    </html>
  );
}
