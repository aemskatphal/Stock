import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { ensureAdmin } from "@/lib/admin-init.functions";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Lock, Mail, ShieldCheck, Eye, EyeOff } from "lucide-react";
import { logAudit } from "@/lib/audit";

export const Route = createFileRoute("/auth")({
  head: () => ({ meta: [{ title: "Sign in — Stock Management" }] }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const ensure = useServerFn(ensureAdmin);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    ensure().catch(() => {});
    supabase.auth.getSession().then(({ data }: any) => {
      if (data.session) navigate({ to: "/dashboard" });
    });
  }, [ensure, navigate]);

  async function onSignIn(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    await logAudit("login", null, { email });
    toast.success("Signed in");
    navigate({ to: "/dashboard" });
  }

  return (
    <div className="min-h-screen grid md:grid-cols-2 bg-background">
      {/* Left brand panel */}
      <div className="relative hidden md:flex flex-col justify-between overflow-hidden bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 p-10 lg:p-12 text-white">
        {/* Decorative blurs */}
        <div className="absolute -top-32 -left-32 h-96 w-96 rounded-full bg-primary/20 blur-3xl" />
        <div className="absolute bottom-0 right-0 h-96 w-96 rounded-full bg-emerald-500/10 blur-3xl" />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-64 w-64 rounded-full bg-primary/5 blur-3xl" />

        <div className="relative">
          <div className="inline-flex items-center gap-2.5 rounded-xl bg-white/10 backdrop-blur-md px-4 py-2.5">
            <ShieldCheck className="h-5 w-5 text-white/80" />
            <span className="text-sm font-semibold tracking-tight">AEMS Stock Management</span>
          </div>
        </div>

        <div className="relative max-w-lg">
          <h2 className="font-display text-4xl lg:text-5xl font-semibold leading-tight tracking-tight">
            A unified inventory workspace.
          </h2>
          <p className="mt-5 text-base leading-relaxed text-slate-300/90">
            Track stock, issue material, manage purchases and generate reports —
            all from a single, secure staff console.
          </p>
          <div className="mt-10 grid grid-cols-3 gap-3">
            {["Stock Tracking", "Purchases", "Reports & Analytics"].map((item) => (
              <div key={item} className="rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-center">
                <span className="text-xs font-medium uppercase tracking-wider text-slate-400">{item}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="relative text-xs text-slate-400/60">
          &copy; {new Date().getFullYear()} &middot; Staff access only
        </div>
      </div>

      {/* Right form panel */}
      <div className="flex items-center justify-center px-6 py-10 sm:px-10">
        <div className="w-full max-w-sm">
          {/* Mobile brand */}
          <div className="mb-8 md:hidden">
            <div className="inline-flex items-center gap-2 rounded-lg bg-primary/10 px-3 py-2">
              <ShieldCheck className="h-4 w-4 text-primary" />
              <span className="text-sm font-semibold">AEMS Stock</span>
            </div>
          </div>

          <div>
            <h1 className="font-display text-3xl font-semibold tracking-tight">Welcome back</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Sign in with your staff credentials to continue.
            </p>
          </div>

          <form onSubmit={onSignIn} className="mt-8 space-y-4">
            <div>
              <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Email</label>
              <div className="relative mt-1.5">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground/60" />
                <input
                  required
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-lg border bg-background pl-10 pr-3 py-2.5 text-sm outline-none ring-ring/0 transition-all focus:ring-2 placeholder:text-muted-foreground/40"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Password</label>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground/60" />
                <input
                  required
                  type={showPw ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full rounded-lg border bg-background pl-10 pr-10 py-2.5 text-sm outline-none ring-ring/0 transition-all focus:ring-2 placeholder:text-muted-foreground/40"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((s) => !s)}
                  aria-label={showPw ? "Hide password" : "Show password"}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground/60 transition-colors hover:text-foreground"
                >
                  {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              disabled={busy}
              className="w-full rounded-lg bg-primary py-2.5 text-sm font-semibold text-primary-foreground shadow-sm transition-all hover:shadow-md hover:opacity-95 disabled:opacity-60"
            >
              {busy ? "Signing in…" : "Sign in"}
            </button>
          </form>

          <p className="mt-8 text-center text-xs text-muted-foreground/60">
            New staff accounts are created by an administrator under{" "}
            <span className="font-medium text-muted-foreground">Users</span>.
          </p>
        </div>
      </div>
    </div>
  );
}
