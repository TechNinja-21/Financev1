import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { resetDataAndReload } from "@/lib/reset";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ShieldCheck, Lock, RotateCcw } from "lucide-react";

export const Route = createFileRoute("/login")({
  head: () => ({
    meta: [
      { title: "Sign in — CIRD Invoice Tracker" },
      { name: "description", content: "Sign in to the local invoice tracker." },
    ],
  }),
  component: LoginPage,
});

function LoginPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [resettingData, setResettingData] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  useEffect(() => {
    if (!auth.ready) return;
    if (auth.needsSetup) navigate({ to: "/setup" });
    else if (auth.isAuthenticated) navigate({ to: "/" });
  }, [auth.ready, auth.needsSetup, auth.isAuthenticated, navigate]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await auth.login(email.trim(), password);
      navigate({ to: "/" });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Sign-in failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleResetConfirm() {
    setResettingData(true);
    try {
      await resetDataAndReload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to reset data");
      setResettingData(false);
      setShowResetConfirm(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-4">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-lg bg-primary text-primary-foreground mb-3">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            CIRD Invoice Tracker
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Local-only — no data leaves this device
          </p>
        </div>
        <form
          onSubmit={onSubmit}
          className="bg-card border border-border rounded-lg p-6 shadow-sm space-y-4"
        >
          <h2 className="text-lg font-medium text-card-foreground">Sign in</h2>
          {err ? (
            <div className="text-sm rounded-md bg-destructive/10 text-destructive px-3 py-2 border border-destructive/20">
              {err}
            </div>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
          </Button>
          <p className="text-xs text-muted-foreground inline-flex items-center gap-1.5">
            <Lock className="w-3 h-3" />
            Credentials hashed with PBKDF2-SHA256 in your browser
          </p>
          <div className="pt-3 border-t border-border">
            {showResetConfirm ? (
              <div className="space-y-3">
                <p className="text-sm text-destructive font-medium">
                  ⚠️ This will permanently delete all data including:
                </p>
                <ul className="text-xs text-muted-foreground space-y-1 ml-4 list-disc">
                  <li>All users and login credentials</li>
                  <li>All invoices and files</li>
                  <li>All payment tracking data</li>
                  <li>All CRA visits and budgets</li>
                  <li>Audit logs</li>
                </ul>
                <p className="text-sm text-foreground font-medium">
                  Continue?
                </p>
                <div className="flex gap-2">
                  <Button
                    onClick={handleResetConfirm}
                    className="flex-1 bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    disabled={resettingData}
                  >
                    {resettingData ? "Resetting…" : "Yes, Delete Everything"}
                  </Button>
                  <Button
                    onClick={() => setShowResetConfirm(false)}
                    variant="outline"
                    className="flex-1"
                    disabled={resettingData}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                onClick={() => setShowResetConfirm(true)}
                variant="ghost"
                className="w-full text-destructive hover:text-destructive hover:bg-destructive/10"
                disabled={busy || resettingData}
              >
                <RotateCcw className="w-4 h-4 mr-2" />
                Lost credentials? Reset all data
              </Button>
            )}
          </div>
          {auth.needsSetup ? (
            <p className="text-sm text-muted-foreground text-center pt-2 border-t border-border">
              First time? <Link to="/setup" className="text-primary underline">Create the initial admin</Link>
            </p>
          ) : null}
        </form>
      </div>
    </div>
  );
}