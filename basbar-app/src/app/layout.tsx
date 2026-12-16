import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BAŞBAR DİJİTAL YAZILIM",
  description: "Kurumsal kaynak yönetimi",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="tr" className="h-full antialiased">
    <body className="min-h-full flex flex-col">{children}</body>
  </html>;
}
