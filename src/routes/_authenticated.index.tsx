import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  db,
  type AuditEvent,
  type ExpectedInvoice,
  type Invoice,
  type PaymentTracker,
} from "@/lib/db";
import {
  Activity,
  BarChart2,
  Bell,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Clock,
  CreditCard,
  FileText,
  IndianRupee,
  Lightbulb,
  Quote,
  TrendingUp,
  Upload,
  Users,
  Zap,
} from "lucide-react";
import { format, differenceInDays } from "date-fns";
import { Link as RouterLink } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/")({
  head: () => ({ meta: [{ title: "Overview — CIRD Invoice Tracker" }] }),
  component: HomePage,
});

// ── Static data ───────────────────────────────────────────────────────────────
const QUOTES = [
  {
    text: "Clinical research changes lives. Precision in operations accelerates impact.",
    author: "Clinical Operations Principle",
  },
  {
    text: "Data drives decisions. Visibility drives success.",
    author: "Finance Analytics Insight",
  },
  {
    text: "Behind every successful trial is great coordination.",
    author: "Research Management Wisdom",
  },
  {
    text: "Efficiency today enables innovation tomorrow.",
    author: "Operational Excellence",
  },
  {
    text: "Accurate tracking improves study efficiency and budget control.",
    author: "Clinical Finance Best Practice",
  },
  {
    text: "Transparency in payments builds trust across study teams.",
    author: "Site Management Principle",
  },
  {
    text: "Every invoice tracked is a step closer to trial completion.",
    author: "CIRD Finance Team",
  },
];

const DID_YOU_KNOW = [
  "Average clinical studies involve thousands of operational transactions across multiple sites.",
  "Organized financial workflows can significantly reduce payment delays by up to 40%.",
  "Accurate invoice tracking improves study efficiency and keeps budgets on track.",
  "CRA visit completion triggers automated payment predictions, saving hours of manual work.",
  "Real-time payment visibility helps finance teams prioritize and clear pending invoices faster.",
  "Budget vs actual comparisons help identify overspend before it becomes a problem.",
  "Automated expected invoice generation reduces missed payments across study sites.",
];

const BENEFITS = [
  "Track invoices across all studies and sites in one place",
  "Monitor payment processing status in real time",
  "Predict expected invoices automatically from CRA visits",
  "Compare budget vs actual spending per study",
  "Generate reports and analytics insights instantly",
  "Reduce payment delays with aging alerts and notifications",
];

const NAV_SHORTCUTS = [
  { to: "/invoices", label: "Invoices", icon: FileText, color: "bg-blue-50 text-blue-700 border-blue-200" },
  { to: "/invoices/upload", label: "Upload Invoice", icon: Upload, color: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  { to: "/payments", label: "Payment Tracker", icon: CreditCard, color: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  { to: "/analytics", label: "Analytics", icon: BarChart2, color: "bg-violet-50 text-violet-700 border-violet-200" },
  { to: "/cra/visits", label: "CRA Visits", icon: ClipboardList, color: "bg-orange-50 text-orange-700 border-orange-200" },
  { to: "/cra/budgets", label: "Study Budgets", icon: BookOpen, color: "bg-teal-50 text-teal-700 border-teal-200" },
  { to: "/cra/expected", label: "Expected Invoices", icon: Bell, color: "bg-yellow-50 text-yellow-700 border-yellow-200" },
];

// ── Helpers ───────────────────────────────────────────────────────────────────
function getDayIndex(arr: unknown[]) {
  const day = new Date().getDate() + new Date().getMonth() * 31;
  return day % arr.length;
}

function statusColor(status: ExpectedInvoice["status"]) {
  if (status === "Payment Cleared") return "bg-green-100 text-green-700";
  if (status === "Invoice Received") return "bg-blue-100 text-blue-700";
  if (status === "Invoice Pending") return "bg-orange-100 text-orange-700";
  return "bg-yellow-100 text-yellow-700";
}

function agingColor(days: number) {
  if (days >= 30) return "text-red-600 font-semibold";
  if (days >= 15) return "text-orange-600";
  return "text-muted-foreground";
}

// ── Main component ────────────────────────────────────────────────────────────
function HomePage() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<PaymentTracker[]>([]);
  const [expectedInvoices, setExpectedInvoices] = useState<ExpectedInvoice[]>([]);
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const [didYouKnowIdx, setDidYouKnowIdx] = useState(getDayIndex(DID_YOU_KNOW));

  useEffect(() => {
    (async () => {
      const [inv, pts, ei, audit] = await Promise.all([
        db.invoices.toArray(),
        db.payment_tracker.toArray(),
        db.expected_invoices.toArray(),
        db.audit.orderBy("at").reverse().limit(10).toArray(),
      ]);
      setInvoices(inv);
      setPayments(pts);
      setExpectedInvoices(ei);
      setAuditEvents(audit);
    })();

    // Rotate Did You Know every 8 seconds
    const interval = setInterval(() => {
      setDidYouKnowIdx((i) => (i + 1) % DID_YOU_KNOW.length);
    }, 8000);
    return () => clearInterval(interval);
  }, []);

  const totalInvoices = invoices.length;
  const totalAmount = invoices.reduce((s, i) => s + (i.amount || 0), 0);
  const pendingPayments = payments.filter((p) => !p.payment_status).length;
  const clearedPayments = payments.filter((p) => p.payment_status).length;
  const overduePayments = payments.filter(
    (p) => !p.payment_status && differenceInDays(new Date(), new Date(p.invoice_received_date)) >= 30,
  ).length;
  const expectedThisWeek = expectedInvoices.filter((e) => e.status === "Expected").slice(0, 5);

  const quote = QUOTES[getDayIndex(QUOTES)];
  const today = format(new Date(), "EEEE, dd MMMM yyyy");

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/30 to-indigo-50/20">
      {/* ── Hero Banner ─────────────────────────────────────────────────────── */}
      <div className="relative overflow-hidden bg-gradient-to-r from-blue-700 via-blue-600 to-indigo-700 text-white">
        {/* Decorative blobs */}
        <div className="absolute top-0 right-0 w-96 h-96 bg-white/5 rounded-full -translate-y-1/2 translate-x-1/3 blur-3xl" />
        <div className="absolute bottom-0 left-1/3 w-64 h-64 bg-indigo-400/20 rounded-full translate-y-1/2 blur-2xl" />
        <div className="absolute top-8 left-8 w-32 h-32 bg-blue-400/10 rounded-full blur-xl" />

        <div className="relative max-w-7xl mx-auto px-6 py-12 grid grid-cols-1 lg:grid-cols-2 gap-10 items-center">
          {/* Left — Text */}
          <div className="space-y-5">
            <div className="inline-flex items-center gap-2 bg-white/15 backdrop-blur-sm border border-white/20 rounded-full px-4 py-1.5 text-xs font-medium tracking-wide">
              <Zap className="w-3.5 h-3.5 text-yellow-300" />
              Clinical Finance Command Center
            </div>
            <h1 className="text-3xl lg:text-4xl font-bold leading-tight tracking-tight">
              Clinical Trial Invoice &<br />
              <span className="text-blue-200">Payment Tracking System</span>
            </h1>
            <p className="text-blue-100 text-sm font-medium italic">
              "Smarter Clinical Finance. Faster Tracking. Better Visibility."
            </p>
            <p className="text-blue-100/90 text-sm leading-relaxed max-w-lg">
              This platform centralizes clinical trial financial operations — from invoice uploads and payment tracking to CRA visit monitoring, expected payment prediction, and analytics — providing a complete end-to-end solution for managing study finances efficiently.
            </p>
            <ul className="space-y-2">
              {BENEFITS.map((b) => (
                <li key={b} className="flex items-start gap-2 text-sm text-blue-50">
                  <CheckCircle2 className="w-4 h-4 text-green-300 mt-0.5 shrink-0" />
                  {b}
                </li>
              ))}
            </ul>
            <div className="flex gap-3 pt-2 flex-wrap">
              <Link
                to="/invoices/upload"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-white text-blue-700 font-semibold text-sm hover:bg-blue-50 transition-colors shadow-lg"
              >
                <Upload className="w-4 h-4" /> Upload Invoice
              </Link>
              <Link
                to="/analytics"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-white/15 border border-white/30 text-white font-medium text-sm hover:bg-white/25 transition-colors"
              >
                <BarChart2 className="w-4 h-4" /> View Analytics
              </Link>
            </div>
          </div>

          {/* Right — Visual dashboard mockup */}
          <div className="hidden lg:flex justify-center items-center">
            <div className="relative w-full max-w-sm">
              {/* Floating card 1 */}
              <div className="absolute -top-4 -left-4 bg-white/95 rounded-xl shadow-xl p-4 w-44 animate-pulse">
                <div className="flex items-center gap-2 mb-2">
                  <div className="w-8 h-8 rounded-lg bg-green-100 flex items-center justify-center">
                    <CheckCircle2 className="w-4 h-4 text-green-600" />
                  </div>
                  <span className="text-xs font-semibold text-gray-700">Payment Cleared</span>
                </div>
                <div className="text-lg font-bold text-gray-800">₹2,45,000</div>
                <div className="text-[10px] text-gray-400 mt-1">This month</div>
              </div>

              {/* Main card */}
              <div className="bg-white/95 rounded-2xl shadow-2xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Study Finance Overview</span>
                  <span className="text-[10px] bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full">Live</span>
                </div>
                {[
                  { label: "22419 – Alport", pct: 72, color: "bg-blue-500" },
                  { label: "22041 – Alpine", pct: 45, color: "bg-indigo-500" },
                  { label: "19920 – Fionna", pct: 88, color: "bg-emerald-500" },
                ].map((s) => (
                  <div key={s.label}>
                    <div className="flex justify-between text-xs text-gray-600 mb-1">
                      <span>{s.label}</span>
                      <span className="font-medium">{s.pct}%</span>
                    </div>
                    <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                      <div className={`h-full ${s.color} rounded-full`} style={{ width: `${s.pct}%` }} />
                    </div>
                  </div>
                ))}
                <div className="grid grid-cols-3 gap-2 pt-1">
                  {[
                    { label: "Invoices", val: totalInvoices, color: "text-blue-600" },
                    { label: "Pending", val: pendingPayments, color: "text-orange-600" },
                    { label: "Cleared", val: clearedPayments, color: "text-green-600" },
                  ].map((k) => (
                    <div key={k.label} className="text-center bg-gray-50 rounded-lg p-2">
                      <div className={`text-lg font-bold ${k.color}`}>{k.val}</div>
                      <div className="text-[10px] text-gray-400">{k.label}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Floating card 2 */}
              <div className="absolute -bottom-4 -right-4 bg-white/95 rounded-xl shadow-xl p-3 w-40">
                <div className="flex items-center gap-1.5 mb-1">
                  <Bell className="w-3.5 h-3.5 text-yellow-500" />
                  <span className="text-[10px] font-semibold text-gray-600">Expected Invoice</span>
                </div>
                <div className="text-sm font-bold text-gray-800">₹25,000</div>
                <div className="text-[10px] text-gray-400">Month 3 Visit · AIIMS</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-8 space-y-8">

        {/* ── KPI Cards ──────────────────────────────────────────────────────── */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          {[
            { icon: FileText, label: "Total Invoices", value: totalInvoices, color: "text-blue-600", bg: "bg-blue-50", border: "border-blue-100" },
            { icon: IndianRupee, label: "Total Amount", value: `₹${totalAmount.toLocaleString(undefined, { maximumFractionDigits: 0 })}`, color: "text-indigo-600", bg: "bg-indigo-50", border: "border-indigo-100" },
            { icon: Clock, label: "Pending Payments", value: pendingPayments, color: "text-orange-600", bg: "bg-orange-50", border: "border-orange-100" },
            { icon: CheckCircle2, label: "Cleared Payments", value: clearedPayments, color: "text-emerald-600", bg: "bg-emerald-50", border: "border-emerald-100" },
            { icon: TrendingUp, label: "Overdue (30d+)", value: overduePayments, color: "text-red-600", bg: "bg-red-50", border: "border-red-100" },
          ].map((k) => (
            <div key={k.label} className={`${k.bg} border ${k.border} rounded-xl p-4 flex flex-col gap-2`}>
              <div className={`w-8 h-8 rounded-lg bg-white flex items-center justify-center shadow-sm`}>
                <k.icon className={`w-4 h-4 ${k.color}`} />
              </div>
              <div className={`text-2xl font-bold tabular-nums ${k.color}`}>{k.value}</div>
              <div className="text-xs text-muted-foreground font-medium">{k.label}</div>
            </div>
          ))}
        </div>

        {/* ── Quick Navigation Shortcuts ─────────────────────────────────────── */}
        <div>
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-3">Quick Access</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
            {NAV_SHORTCUTS.map((n) => (
              <Link
                key={n.to}
                to={n.to}
                className={`flex flex-col items-center gap-2 p-3 rounded-xl border ${n.color} hover:shadow-md transition-all hover:-translate-y-0.5 text-center`}
              >
                <n.icon className="w-5 h-5" />
                <span className="text-xs font-medium leading-tight">{n.label}</span>
              </Link>
            ))}
          </div>
        </div>

        {/* ── Middle row: Quote + Expected Payments ─────────────────────────── */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

          {/* Quote of the Day */}
          <div className="bg-gradient-to-br from-blue-600 to-indigo-700 rounded-2xl p-6 text-white relative overflow-hidden">
            <div className="absolute top-0 right-0 w-32 h-32 bg-white/5 rounded-full -translate-y-1/2 translate-x-1/2" />
            <div className="relative space-y-4">
              <div className="flex items-center gap-2">
                <Quote className="w-5 h-5 text-blue-200" />
                <span className="text-xs font-semibold text-blue-200 uppercase tracking-wider">Quote of the Day</span>
              </div>
              <blockquote className="text-lg font-medium leading-relaxed text-white/95">
                "{quote.text}"
              </blockquote>
              <div className="flex items-center justify-between">
                <span className="text-sm text-blue-200 italic">— {quote.author}</span>
                <span className="text-xs text-blue-300 bg-white/10 px-3 py-1 rounded-full">{today}</span>
              </div>
            </div>
          </div>

          {/* Expected Payments This Week */}
          <div className="bg-card border border-border rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-border flex items-center justify-between bg-yellow-50/50">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-yellow-600" />
                <h2 className="font-semibold text-sm">Expected Payments</h2>
              </div>
              <Link to="/cra/expected" className="text-xs text-primary hover:underline">View all →</Link>
            </div>
            <div className="divide-y divide-border">
              {expectedThisWeek.length === 0 ? (
                <div className="p-6 text-center text-sm text-muted-foreground">
                  No expected payments yet.{" "}
                  <Link to="/cra/visits" className="text-primary hover:underline">Log a CRA visit</Link> to generate predictions.
                </div>
              ) : (
                expectedThisWeek.map((e) => (
                  <div key={e.id} className="px-5 py-3 flex items-center justify-between hover:bg-muted/30 transition-colors">
                    <div>
                      <div className="text-sm font-medium">{e.visit_name}</div>
                      <div className="text-xs text-muted-foreground">{e.site_code} · {e.expected_invoice_type}</div>
                    </div>
                    <div className="text-right space-y-1">
                      <div className="text-sm font-semibold tabular-nums">
                        {e.expected_amount > 0 ? `₹${e.expected_amount.toLocaleString()}` : "—"}
                      </div>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${statusColor(e.status)}`}>
                        {e.status}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* ── Bottom row: Activity Timeline + Did You Know ───────────────────── */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

          {/* Recent Activity Timeline */}
          <div className="bg-card border border-border rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-border flex items-center gap-2 bg-slate-50/50">
              <Activity className="w-4 h-4 text-slate-600" />
              <h2 className="font-semibold text-sm">Recent Activity</h2>
            </div>
            <div className="p-5 space-y-0">
              {auditEvents.length === 0 ? (
                <div className="text-center text-sm text-muted-foreground py-6">No activity recorded yet.</div>
              ) : (
                auditEvents.map((ev, idx) => (
                  <div key={ev.id ?? idx} className="flex gap-3 relative">
                    {/* Timeline line */}
                    {idx < auditEvents.length - 1 && (
                      <div className="absolute left-3.5 top-7 bottom-0 w-px bg-border" />
                    )}
                    <div className="w-7 h-7 rounded-full bg-blue-100 border-2 border-blue-200 flex items-center justify-center shrink-0 mt-0.5 z-10">
                      <ActivityIcon action={ev.action} />
                    </div>
                    <div className="pb-4 flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-sm font-medium capitalize">{ev.action}</span>
                          <span className="text-sm text-muted-foreground"> · {ev.entity.replace(/_/g, " ")}</span>
                        </div>
                        <span className="text-[10px] text-muted-foreground whitespace-nowrap shrink-0">
                          {format(new Date(ev.at), "dd-MMM HH:mm")}
                        </span>
                      </div>
                      <div className="text-xs text-muted-foreground mt-0.5 truncate">
                        by {ev.actor_email} · ID: {ev.entity_id.slice(0, 8)}…
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Did You Know + Recent Invoices mini */}
          <div className="space-y-6">
            {/* Did You Know */}
            <div className="bg-gradient-to-br from-emerald-50 to-teal-50 border border-emerald-200 rounded-2xl p-5">
              <div className="flex items-center gap-2 mb-3">
                <div className="w-8 h-8 rounded-lg bg-emerald-100 flex items-center justify-center">
                  <Lightbulb className="w-4 h-4 text-emerald-600" />
                </div>
                <span className="text-xs font-semibold text-emerald-700 uppercase tracking-wider">Did You Know?</span>
              </div>
              <p className="text-sm text-emerald-900 leading-relaxed transition-all duration-500">
                {DID_YOU_KNOW[didYouKnowIdx]}
              </p>
              <div className="flex gap-1 mt-3">
                {DID_YOU_KNOW.map((_, i) => (
                  <div
                    key={i}
                    className={`h-1 rounded-full transition-all duration-300 ${i === didYouKnowIdx ? "bg-emerald-500 w-4" : "bg-emerald-200 w-1.5"}`}
                  />
                ))}
              </div>
            </div>

            {/* Recent Invoices mini table */}
            <div className="bg-card border border-border rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-border flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-blue-600" />
                  <h2 className="font-semibold text-sm">Recent Invoices</h2>
                </div>
                <Link to="/invoices" className="text-xs text-primary hover:underline">View all →</Link>
              </div>
              {invoices.length === 0 ? (
                <div className="p-6 text-center text-sm text-muted-foreground">
                  No invoices yet.{" "}
                  <Link to="/invoices/upload" className="text-primary hover:underline">Upload your first</Link>.
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {[...invoices].sort((a, b) => b.created_at - a.created_at).slice(0, 5).map((inv) => (
                    <div key={inv.serial} className="px-5 py-2.5 flex items-center justify-between hover:bg-muted/30 transition-colors">
                      <div className="min-w-0">
                        <Link
                          to="/invoices/$serial"
                          params={{ serial: inv.serial }}
                          className="text-xs font-mono text-primary hover:underline"
                        >
                          {inv.serial}
                        </Link>
                        <div className="text-xs text-muted-foreground truncate max-w-[180px]">{inv.payee_name} · {inv.payee_type}</div>
                      </div>
                      <div className="text-sm font-semibold tabular-nums text-right shrink-0">
                        ₹{inv.amount.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ── Footer ─────────────────────────────────────────────────────────── */}
        <div className="border-t border-border pt-6 pb-2 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-md bg-blue-600 flex items-center justify-center">
              <Zap className="w-3.5 h-3.5 text-white" />
            </div>
            <span className="font-medium text-foreground">CIRD Invoice & Payment Tracking System</span>
          </div>
          <div className="flex items-center gap-1">
            <Users className="w-3.5 h-3.5" />
            Developed by <span className="font-semibold text-foreground ml-1">ECQSH — Priyanka Gharate</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Activity icon helper ──────────────────────────────────────────────────────
function ActivityIcon({ action }: { action: string }) {
  if (action === "login" || action === "logout") return <Users className="w-3 h-3 text-blue-600" />;
  if (action === "upload") return <Upload className="w-3 h-3 text-indigo-600" />;
  if (action === "complete") return <CheckCircle2 className="w-3 h-3 text-green-600" />;
  if (action === "create") return <FileText className="w-3 h-3 text-blue-600" />;
  if (action === "update") return <Activity className="w-3 h-3 text-orange-600" />;
  if (action === "match") return <Zap className="w-3 h-3 text-violet-600" />;
  return <Activity className="w-3 h-3 text-slate-500" />;
}
