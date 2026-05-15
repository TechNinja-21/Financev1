import { Link, Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import {
  FileText,
  Upload,
  FolderTree,
  Users,
  Building2,
  History,
  DatabaseBackup,
  LogOut,
  Lock,
  CreditCard,
  BarChart2,
  ClipboardList,
  BookOpen,
  Bell,
  Home,
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";

const NAV: {
  to: string;
  label: string;
  icon: typeof Home;
  roles?: ("admin" | "finance" | "viewer")[];
}[] = [
  { to: "/", label: "Overview", icon: Home },
  { to: "/invoices", label: "Invoices", icon: FileText },
  { to: "/invoices/upload", label: "Upload Invoice", icon: Upload, roles: ["admin", "finance"] },
  { to: "/payments", label: "Payment Tracker", icon: CreditCard },
  { to: "/analytics", label: "Analytics", icon: BarChart2 },
  { to: "/archive", label: "Archive", icon: FolderTree },
];

const CRA_NAV = [
  { to: "/cra/budgets", label: "Study Budgets", icon: BookOpen },
  { to: "/cra/visits", label: "Visit Tracking", icon: ClipboardList },
  { to: "/cra/expected", label: "Expected Invoices", icon: Bell },
];

const ADMIN_NAV = [
  { to: "/admin/vendors", label: "Vendors", icon: Building2 },
  { to: "/admin/users", label: "Users", icon: Users },
  { to: "/admin/audit", label: "Audit Trail", icon: History },
  { to: "/admin/backup", label: "Backup", icon: DatabaseBackup },
];

export function AppShell() {
  const auth = useAuth();
  const loc = useLocation();
  const nav = useNavigate();

  if (!auth.user) return null;

  const role = auth.user.role;

  function navLink(to: string, label: string, Icon: typeof Home, exact = false) {
    const active = exact
      ? loc.pathname === to
      : loc.pathname === to || loc.pathname.startsWith(to + "/");
    return (
      <Link
        key={to}
        to={to}
        className={cn(
          "flex items-center gap-2.5 px-3 py-2 rounded-md text-sm transition-colors",
          active
            ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium"
            : "text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
        )}
      >
        <Icon className="w-4 h-4" />
        {label}
      </Link>
    );
  }

  return (
    <div className="min-h-screen flex bg-background">
      <aside className="w-64 shrink-0 bg-sidebar text-sidebar-foreground flex flex-col border-r border-sidebar-border">
        <div className="p-5 border-b border-sidebar-border">
          <div className="font-semibold text-base tracking-tight">CIRD Invoices</div>
          <div className="text-xs text-sidebar-foreground/70 mt-0.5">
            Clinical Trial Tracker
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-2 py-3 space-y-0.5">
          {/* Main nav */}
          {NAV.filter((n) => !n.roles || n.roles.includes(role)).map((n) =>
            navLink(n.to, n.label, n.icon, n.to === "/"),
          )}

          {/* CRA section */}
          <div className="mt-5 px-3 text-[11px] uppercase tracking-wider text-sidebar-foreground/50">
            CRA Tracking
          </div>
          {CRA_NAV.map((n) => navLink(n.to, n.label, n.icon))}

          {/* Admin section */}
          {role === "admin" && (
            <>
              <div className="mt-5 px-3 text-[11px] uppercase tracking-wider text-sidebar-foreground/50">
                Administration
              </div>
              {ADMIN_NAV.map((n) => navLink(n.to, n.label, n.icon))}
            </>
          )}
        </nav>

        <div className="p-3 border-t border-sidebar-border text-xs">
          <div className="px-2 pb-2">
            <div className="font-medium truncate">{auth.user.name}</div>
            <div className="text-sidebar-foreground/60 truncate">{auth.user.email}</div>
            <div className="mt-1 inline-block text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-sidebar-accent text-sidebar-accent-foreground">
              {role}
            </div>
          </div>
          <button
            onClick={async () => {
              await auth.logout();
              nav({ to: "/login" });
            }}
            className="w-full flex items-center gap-2 px-2 py-2 rounded-md text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground transition-colors"
          >
            <LogOut className="w-4 h-4" />
            Sign out
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-12 border-b border-border bg-card flex items-center justify-between px-5">
          <div className="text-sm text-muted-foreground">
            Invoice & Payment Tracking
          </div>
          <div className="inline-flex items-center gap-1.5 text-xs text-muted-foreground bg-secondary px-2.5 py-1 rounded-full">
            <Lock className="w-3 h-3" />
            Local-only — no data leaves this device
          </div>
        </header>
        <main className="flex-1 overflow-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
