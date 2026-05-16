import { createFileRoute, redirect } from "@tanstack/react-router";
import { useEffect } from "react";
import { useAuth } from "@/lib/auth";
import { useNavigate } from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";
import { db } from "@/lib/db";

export const Route = createFileRoute("/_authenticated")({
  // beforeLoad guards using IndexedDB session — tolerate prerender (no IDB)
  beforeLoad: async ({ location }) => {
    if (typeof window === "undefined") return;
    try {
      const session = await db.session.get("current");
      if (!session) {
        const userCount = await db.users.count();
        throw redirect({
          to: userCount === 0 ? "/setup" : "/login",
          search: { redirect: location.href } as never,
        });
      }
    } catch (e) {
      // re-throw redirects
      if (e && typeof e === "object" && "isRedirect" in e) throw e;
      // unknown DB error — let the component handle it
    }
  },
  component: AuthGate,
});

function AuthGate() {
  const auth = useAuth();
  const navigate = useNavigate();
  
  useEffect(() => {
    if (!auth.ready) return;
    if (auth.needsSetup) {
      navigate({ to: "/setup" });
    } else if (!auth.isAuthenticated) {
      navigate({ to: "/login" });
    }
  }, [auth.ready, auth.needsSetup, auth.isAuthenticated, navigate]);

  if (!auth.ready) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-muted-foreground">
        Loading…
      </div>
    );
  }
  
  if (!auth.isAuthenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-muted-foreground">
        Redirecting to login…
      </div>
    );
  }
  
  if (auth.needsSetup) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-muted-foreground">
        Redirecting to setup…
      </div>
    );
  }
  
  return <AppShell />;
}