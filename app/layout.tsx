import type { Metadata } from "next";
import { Theme } from "@astryxdesign/core";
import { neutralTheme } from "@astryxdesign/theme-neutral/built";
import "./layers.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "CBR Engine — Live RAW Color Grading + AI Copilot",
  description:
    "A live color-grading studio for RAW photos. Edit with sliders, color wheels, or an AI copilot, render on the GPU in real time, and export Adobe Lightroom .xmp presets.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen font-sans antialiased" suppressHydrationWarning>
        <Theme theme={neutralTheme} mode="dark">{children}</Theme>
      </body>
    </html>
  );
}
