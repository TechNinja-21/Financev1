import { createFileRoute, Outlet, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useAuth } from "@/lib/auth";

export const Route = createFileRoute("/_authenticated/admin")({
  component: AdminLayout,
});

function AdminLayout() {
  const auth = useAuth();
  const nav = useNavigate();
  useEffect(() => {
    if (auth.ready && auth.user && auth.user.role !== "admin") {
      nav({ to: "/" });
    }
  }, [auth.ready, auth.user, nav]);
  if (!auth.user || auth.user.role !== "admin") return null;
  return <Outlet />;
}