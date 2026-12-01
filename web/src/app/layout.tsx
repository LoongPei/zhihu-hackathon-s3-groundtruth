import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "真尺 · GroundTruth｜全网看宣传，知乎看实测",
  description:
    "知乎黑客松 S3 参赛作品（GroundTruth 队）：贴一段产品卖点、技术评测或求职攻略，对照知乎一线实测逐条核对，切换自身条件实时看哪些结论会反转。",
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
