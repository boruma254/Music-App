import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "@/styles/globals.css";
import ThemeProvider from "@/components/ThemeProvider";

const geist = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Music Browser",
  description: "A beautiful music browser interface",
};

export const viewport: Viewport = {
  themeColor: "#0a0a0e",
};

// Applies the saved theme before first paint so light-mode users don't see a
// dark flash while React hydrates. Mirrors components/ThemeProvider.tsx.
const themeScript = `(function(){try{
var t=localStorage.getItem("appTheme")==="light"?"light":"dark";
var r=document.documentElement;r.classList.add(t);r.style.colorScheme=t;
var s=JSON.parse(localStorage.getItem("musicAppSettings")||"{}");
if(s.showAnimations===false)r.classList.add("reduce-motion");
}catch(e){}})();`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className={`${geist.variable} ${geistMono.variable}`}>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
