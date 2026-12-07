"use client";

import { useState, type InputHTMLAttributes } from "react";
import { CircleAlert, LoaderCircle } from "lucide-react";
import { authService } from "@/services/authService";
import { messageOf } from "@/services/errors";
import { Logo } from "./Sidebar";
import { Button } from "./ui/primitives";

interface LoginModalProps {
  onLogin: (name: string, userId?: string) => void;
}

function Field({
  label,
  id,
  ...props
}: { label: string; id: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-fg">
        {label}
      </label>
      <input
        id={id}
        required
        className="w-full rounded-lg border border-line bg-canvas px-3.5 py-2.5 text-fg placeholder:text-subtle transition focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
        {...props}
      />
    </div>
  );
}

export default function LoginModal({ onLogin }: LoginModalProps) {
  const [isSignup, setIsSignup] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const switchMode = (signup: boolean) => {
    setIsSignup(signup);
    setError("");
    setPassword("");
    setConfirmPassword("");
  };

  // authService has already saved the session for restore and the import page
  const completeLogin = (user: { id: string; name: string }) => {
    onLogin(user.name, user.id);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      completeLogin(await authService.login(email, password));
    } catch (err) {
      setError(messageOf(err, "Login failed. Please try again."));
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!email || !password || !name || !confirmPassword) {
      setError("All fields are required");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }

    if (password.length < 6) {
      setError("Password must be at least 6 characters");
      return;
    }

    setLoading(true);

    try {
      // Sign the new user straight in
      completeLogin(await authService.register(email, password, name));
    } catch (err) {
      setError(messageOf(err, "Registration failed. Please try again."));
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-canvas px-4 py-10">
      {/* Soft accent glow behind the card */}
      <div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-1/3 size-[36rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent/20 blur-3xl"
      />

      <div className="relative w-full max-w-sm">
        <div className="mb-8 flex justify-center">
          <Logo />
        </div>

        <div className="rounded-2xl border border-line bg-surface p-6 shadow-2xl shadow-black/20 sm:p-8">
          <h1 className="text-xl font-bold tracking-tight text-fg">
            {isSignup ? "Create your account" : "Welcome back"}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {isSignup
              ? "Start building your library in a minute."
              : "Log in to pick up where you left off."}
          </p>

          <form
            onSubmit={isSignup ? handleSignup : handleLogin}
            className="mt-6 space-y-4"
          >
            {isSignup && (
              <Field
                label="Name"
                id="signup-name"
                type="text"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
              />
            )}
            <Field
              label="Email"
              id={isSignup ? "signup-email" : "email"}
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
            <Field
              label="Password"
              id={isSignup ? "signup-password" : "password"}
              type="password"
              autoComplete={isSignup ? "new-password" : "current-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={isSignup ? "At least 6 characters" : "Your password"}
            />
            {isSignup && (
              <Field
                label="Confirm password"
                id="signup-confirm"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Type it again"
              />
            )}

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2.5 text-sm text-danger"
              >
                <CircleAlert className="mt-0.5 size-4 shrink-0" />
                {error}
              </div>
            )}

            <Button type="submit" disabled={loading} className="w-full">
              {loading && <LoaderCircle className="size-4 animate-spin" />}
              {loading
                ? isSignup
                  ? "Creating account…"
                  : "Logging in…"
                : isSignup
                  ? "Create account"
                  : "Log in"}
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-muted">
            {isSignup ? "Already have an account? " : "New here? "}
            <button
              type="button"
              onClick={() => switchMode(!isSignup)}
              className="font-semibold text-accent-text hover:underline"
            >
              {isSignup ? "Log in" : "Create an account"}
            </button>
          </p>
        </div>

        <p className="mt-6 text-center text-xs text-subtle">
          You can connect Spotify from Settings once you&apos;re signed in.
        </p>
      </div>
    </div>
  );
}
