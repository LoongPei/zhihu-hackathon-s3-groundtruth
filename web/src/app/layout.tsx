import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "真尺 · GroundTruth｜现实世界同行评审仪",
  description:
    "知乎黑客松 S3 湾区共创季（TEAM GroundTruth）：全网负责宣称，知乎负责证伪。信号对齐、可追溯、可验证的现实世界同行评审与结论反转校准台。",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="editorial-paper min-h-screen text-[#111318] antialiased selection:bg-[#0052D9] selection:text-white">
        {children}
      </body>
    </html>
  );
}
