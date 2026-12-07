"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import ImportPlaylist from "../../components/ImportPlaylist";
import { Logo } from "../../components/Sidebar";
import { AUTH_EXPIRED_EVENT, session } from "@/services/apiClient";

export default function Page() {
  const router = useRouter();

  useEffect(() => {
    const goHome = () => router.replace("/");

    // Not logged in – send to home page, which will show the login modal
    if (!session.isSignedIn()) {
      goHome();
    }

    // Same if the session ends while the user is on this page
    window.addEventListener(AUTH_EXPIRED_EVENT, goHome);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, goHome);
  }, [router]);

  return (
    <main className="relative min-h-dvh overflow-hidden bg-canvas px-4 py-6 md:px-8">
      <div
        aria-hidden
        className="pointer-events-none absolute -top-40 left-1/2 size-[40rem] -translate-x-1/2 rounded-full bg-accent/15 blur-3xl"
      />
      <div className="relative mx-auto max-w-2xl">
        <div className="mb-10 flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-1 rounded-full py-1.5 pl-2 pr-3 text-sm font-medium text-muted transition hover:bg-elevated hover:text-fg"
          >
            <ChevronLeft className="size-4" />
            Back to app
          </Link>
          <Logo />
        </div>
        <ImportPlaylist />
      </div>
    </main>
  );
}
