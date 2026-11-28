import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AshaVaani | Kavitha • Hubli ASHA Field Log",
  description:
    "Mobile-first Kannada voice-led public health record prototype for Kavitha ASHA in Hubli, Karnataka.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#047857",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-dvh bg-slate-100 text-slate-950 antialiased selection:bg-emerald-200 selection:text-slate-950">
        {children}
      </body>
    </html>
  );
}
