import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { db, type Invoice, type PaymentTracker, PAYEE_TYPES } from "@/lib/db";
import { Bell, FileText, GitBranch, IndianRupee } from "lucide-react";
import { format, differenceInDays } from "date-fns";
import { ChartContainer } from "@/components/ui/chart";
import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart,
  Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/_authenticated/analytics")({
  head: () => ({ meta: [{ title: "Analytics — CIRD Invoice Tracker" }] }),
  component: AnalyticsPage,
});

const STUDY_COLORS = ["#2563eb", "#16a34a", "#dc2626", "#d97706", "#7c3aed", "#0891b2"];
const ALL = "__all__";

function AnalyticsPage() {
  const [allInvoices, setAllInvoices] = useState<Invoice[]>([]);
  const [allPayments, setAllPayments] = useState<PaymentTracker[]>([]);
  const [selectedStudy, setSelectedStudy] = useState(ALL);

  useEffect(() => {
    (async () => {
      const [inv, pay] = await Promise.all([
        db.invoices.toArray(),
        db.payment_tracker.toArray(),
      ]);
      setAllInvoices(inv);
      setAllPayments(pay);
    })();
  }, []);

  // All unique studies from invoices
  const studyCodes = useMemo(
    () => [...new Set(allInvoices.map((i) => i.study_code))].sort(),
    [allInvoices],
  );

  // Filtered data based on selected study
  const invoices = useMemo(
    () => selectedStudy === ALL ? allInvoices : allInvoices.filter((i) => i.study_code === selectedStudy),
    [allInvoices, selectedStudy],
  );
  const payments = useMemo(
    () => selectedStudy === ALL ? allPayments : allPayments.filter((p) => p.study_code === selectedStudy),
    [allPayments, selectedStudy],
  );

  // Studies to show in charts — if filtered, only that one; else all
  const studies = useMemo(
    () => selectedStudy === ALL ? studyCodes : [selectedStudy],
    [studyCodes, selectedStudy],
  );

  // KPIs
  const totalInvoices = invoices.length;
  const totalAmount = invoices.reduce((s, i) => s + (i.amount || 0), 0);
  const pendingCount = payments.filter((p) => !p.payment_status).length;
  const overdueCount = payments.filter(
    (p) => !p.payment_status && differenceInDays(new Date(), new Date(p.invoice_received_date)) >= 30,
  ).length;

  // Monthly invoice count per study
  const monthlyCountByStudy = useMemo(() => {
    const map = new Map<string, Record<string, number | string>>();
    for (const inv of invoices) {
      if (!inv.invoice_date) continue;
      const d = new Date(inv.invoice_date);
      if (Number.isNaN(d.getTime())) continue;
      const key = format(d, "yyyy-MM");
      const row = map.get(key) ?? { month: format(d, "MMM yy") };
      row[inv.study_code] = ((row[inv.study_code] as number) || 0) + 1;
      map.set(key, row);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b)).map(([, v]) => v).slice(-12);
  }, [invoices]);

  // Monthly amount per study
  const monthlyAmountByStudy = useMemo(() => {
    const map = new Map<string, Record<string, number | string>>();
    for (const inv of invoices) {
      if (!inv.invoice_date) continue;
      const d = new Date(inv.invoice_date);
      if (Number.isNaN(d.getTime())) continue;
      const key = format(d, "yyyy-MM");
      const row = map.get(key) ?? { month: format(d, "MMM yy") };
      row[inv.study_code] = ((row[inv.study_code] as number) || 0) + (inv.amount || 0);
      map.set(key, row);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b)).map(([, v]) => v).slice(-12);
  }, [invoices]);

  // Invoice count by type per study
  const typeCountByStudy = useMemo(() => {
    return PAYEE_TYPES.map((type) => {
      const row: Record<string, string | number> = { type };
      for (const s of studies) {
        row[s] = invoices.filter((i) => i.payee_type === type && i.study_code === s).length;
      }
      return row;
    }).filter((row) => studies.some((s) => (row[s] as number) > 0));
  }, [invoices, studies]);

  // Payment status pie
  const cleared = payments.filter((p) => p.payment_status).length;
  const pending = payments.filter((p) => !p.payment_status).length;
  const payStatusData = [
    { name: "Cleared", value: cleared, color: "#22c55e" },
    { name: "Pending", value: pending, color: "#f97316" },
    { name: "Overdue (30d+)", value: overdueCount, color: "#ef4444" },
  ];

  const chartConfig = useMemo(
    () => Object.fromEntries(studies.map((s, i) => [s, { label: s, color: STUDY_COLORS[i % STUDY_COLORS.length] }])),
    [studies],
  );

  const empty = invoices.length === 0;

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header + Study Filter */}
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Analytics</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Study-wise invoice trends, amounts and type breakdown.
          </p>
        </div>
        <div className="space-y-1 min-w-[220px]">
          <Label className="text-xs text-muted-foreground uppercase tracking-wider">Filter by Study</Label>
          <Select value={selectedStudy} onValueChange={setSelectedStudy}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="All Studies" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All Studies</SelectItem>
              {studyCodes.map((code) => (
                <SelectItem key={code} value={code}>{code}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KpiCard icon={<FileText className="w-4 h-4" />} label="Total Invoices" value={totalInvoices} />
        <KpiCard icon={<IndianRupee className="w-4 h-4" />} label="Total Amount" value={`₹${totalAmount.toLocaleString(undefined, { maximumFractionDigits: 0 })}`} />
        <KpiCard icon={<Bell className="w-4 h-4" />} label="Pending Payments" value={pendingCount} />
        <KpiCard icon={<GitBranch className="w-4 h-4" />} label="Overdue (30d+)" value={overdueCount} />
      </div>

      {/* Chart 1 — Monthly invoices received per study */}
      <ChartSection title="Monthly Invoices Received — Per Study" subtitle="Number of invoices received each month, broken down by study" empty={empty}>
        <ChartContainer config={chartConfig}>
          <ResponsiveContainer width="100%" height={320}>
            <LineChart data={monthlyCountByStudy} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
              <XAxis dataKey="month" stroke="#6b7280" tick={{ fontSize: 11 }} />
              <YAxis stroke="#6b7280" tick={{ fontSize: 11 }} allowDecimals={false} />
              <Tooltip />
              <Legend />
              {studies.map((s, i) => (
                <Line key={s} type="monotone" dataKey={s} name={s} stroke={STUDY_COLORS[i % STUDY_COLORS.length]} strokeWidth={2} dot={{ r: 3 }} connectNulls />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </ChartContainer>
      </ChartSection>

      {/* Chart 2 — Monthly amount per study */}
      <ChartSection title="Monthly Invoice Amount — Per Study" subtitle="Total invoice amount (₹) received each month, broken down by study" empty={empty}>
        <ChartContainer config={chartConfig}>
          <ResponsiveContainer width="100%" height={320}>
            <LineChart data={monthlyAmountByStudy} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
              <XAxis dataKey="month" stroke="#6b7280" tick={{ fontSize: 11 }} />
              <YAxis stroke="#6b7280" tick={{ fontSize: 11 }}
                tickFormatter={(v: number) => v >= 100000 ? `₹${(v / 100000).toFixed(1)}L` : v >= 1000 ? `₹${(v / 1000).toFixed(0)}K` : `₹${v}`}
              />
              <Tooltip formatter={(value: number) => [`₹${value.toLocaleString()}`, undefined]} />
              <Legend />
              {studies.map((s, i) => (
                <Line key={s} type="monotone" dataKey={s} name={s} stroke={STUDY_COLORS[i % STUDY_COLORS.length]} strokeWidth={2} dot={{ r: 3 }} connectNulls />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </ChartContainer>
      </ChartSection>

      {/* Chart 3 — Invoice count by type per study */}
      <ChartSection title="Invoice Count by Type — Per Study" subtitle="Number of invoices per payee/invoice type, grouped by study" empty={empty}>
        <ChartContainer config={chartConfig}>
          <ResponsiveContainer width="100%" height={360}>
            <BarChart data={typeCountByStudy} margin={{ top: 10, right: 20, left: 0, bottom: 60 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
              <XAxis dataKey="type" stroke="#6b7280" tick={{ fontSize: 10 }} angle={-35} textAnchor="end" interval={0} />
              <YAxis stroke="#6b7280" tick={{ fontSize: 11 }} allowDecimals={false} />
              <Tooltip />
              <Legend verticalAlign="top" />
              {studies.map((s, i) => (
                <Bar key={s} dataKey={s} name={s} fill={STUDY_COLORS[i % STUDY_COLORS.length]} radius={[3, 3, 0, 0]} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </ChartContainer>
      </ChartSection>

      {/* Chart 4 — Payment status */}
      <ChartSection title="Payment Status Breakdown" subtitle="Cleared, pending and overdue payments" empty={payments.length === 0} emptyMsg="No payment tracker records yet.">
        <ResponsiveContainer width="100%" height={280}>
          <PieChart>
            <Pie data={payStatusData} dataKey="value" nameKey="name" innerRadius={70} outerRadius={100} paddingAngle={4} stroke="transparent">
              {payStatusData.map((entry) => <Cell key={entry.name} fill={entry.color} />)}
            </Pie>
            <Tooltip />
            <Legend verticalAlign="bottom" height={36} />
          </PieChart>
        </ResponsiveContainer>
      </ChartSection>
    </div>
  );
}

function KpiCard({ icon, label, value }: { icon: ReactNode; label: string; value: string | number }) {
  return (
    <div className="bg-card border border-border rounded-lg p-5">
      <div className="flex items-center gap-2 text-muted-foreground text-xs uppercase tracking-wider">{icon}{label}</div>
      <div className="mt-2 text-2xl font-semibold tabular-nums">{value}</div>
    </div>
  );
}

function ChartSection({ title, subtitle, empty, emptyMsg = "No invoice data yet.", children }: {
  title: string; subtitle: string; empty: boolean; emptyMsg?: string; children: ReactNode;
}) {
  return (
    <section className="bg-card border border-border rounded-lg p-5">
      <div className="mb-4">
        <h2 className="text-base font-semibold">{title}</h2>
        <p className="text-sm text-muted-foreground">{subtitle}</p>
      </div>
      {empty ? <div className="h-64 grid place-items-center text-sm text-muted-foreground">{emptyMsg}</div> : children}
    </section>
  );
}
