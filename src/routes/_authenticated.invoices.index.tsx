import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { db, type Invoice, type Site, type Study } from "@/lib/db";
import { format } from "date-fns";
import { Search, Upload } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/_authenticated/invoices/")({
  head: () => ({ meta: [{ title: "Invoices — CIRD" }] }),
  component: InvoiceList,
});

const ALL = "__all__";

function InvoiceList() {
  const [studies, setStudies] = useState<Study[]>([]);
  const [sites, setSites] = useState<Site[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [studyCode, setStudyCode] = useState(ALL);
  const [siteCode, setSiteCode] = useState(ALL);
  const [q, setQ] = useState("");
  const [serial, setSerial] = useState("");
  const [vendor, setVendor] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [minAmt, setMinAmt] = useState("");
  const [maxAmt, setMaxAmt] = useState("");

  useEffect(() => {
    (async () => {
      const [s, si, inv] = await Promise.all([
        db.studies.toArray(),
        db.sites.toArray(),
        db.invoices.toArray(),
      ]);
      setStudies(s);
      setSites(si);
      setInvoices(inv.sort((a, b) => b.created_at - a.created_at));
    })();
  }, []);

  const studyMap = useMemo(() => Object.fromEntries(studies.map((s) => [s.code, s.name])), [studies]);
  const siteMap = useMemo(() => Object.fromEntries(sites.map((s) => [s.code, s.name])), [sites]);

  const sitesForStudy = studyCode === ALL ? sites : sites.filter((s) => s.study_code === studyCode);

  const filtered = useMemo(() => {
    return invoices.filter((i) => {
      if (studyCode !== ALL && i.study_code !== studyCode) return false;
      if (siteCode !== ALL && i.site_code !== siteCode) return false;
      if (serial && !i.serial.toLowerCase().includes(serial.toLowerCase())) return false;
      if (vendor && (!i.vendor_code || !i.vendor_code.toLowerCase().includes(vendor.toLowerCase()))) return false;
      if (q) {
        const s = q.toLowerCase();
        if (
          !i.invoice_number.toLowerCase().includes(s) &&
          !i.payee_name.toLowerCase().includes(s)
        )
          return false;
      }
      if (from && i.invoice_date < from) return false;
      if (to && i.invoice_date > to) return false;
      const amt = i.amount;
      if (minAmt && amt < parseFloat(minAmt)) return false;
      if (maxAmt && amt > parseFloat(maxAmt)) return false;
      return true;
    });
  }, [invoices, studyCode, siteCode, serial, vendor, q, from, to, minAmt, maxAmt]);

  const total = filtered.reduce((s, i) => s + i.amount, 0);

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Invoices</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Search & filter the local invoice archive.
          </p>
        </div>
        <Link
          to="/invoices/upload"
          className="inline-flex items-center gap-2 px-4 py-2 text-sm rounded-md bg-primary text-primary-foreground hover:bg-primary/90"
        >
          <Upload className="w-4 h-4" /> Upload Invoice
        </Link>
      </div>

      <div className="bg-card border border-border rounded-lg p-4 mt-5 grid grid-cols-2 md:grid-cols-4 gap-3">
        <Filter label="Search (Invoice # / Payee)">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input className="pl-8" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </Filter>
        <Filter label="Study">
          <Select value={studyCode} onValueChange={(v) => { setStudyCode(v); setSiteCode(ALL); }}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All studies</SelectItem>
              {studies.map((s) => <SelectItem key={s.code} value={s.code}>{s.code} — {s.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </Filter>
        <Filter label="Site">
          <Select value={siteCode} onValueChange={setSiteCode}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All sites</SelectItem>
              {sitesForStudy.map((s) => <SelectItem key={s.code} value={s.code}>{s.code} — {s.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </Filter>
        <Filter label="Serial #">
          <Input value={serial} onChange={(e) => setSerial(e.target.value)} placeholder="INV-2026-…" />
        </Filter>
        <Filter label="Vendor code">
          <Input value={vendor} onChange={(e) => setVendor(e.target.value)} />
        </Filter>
        <Filter label="Date from">
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Filter>
        <Filter label="Date to">
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </Filter>
        <Filter label="Amount range">
          <div className="flex gap-2">
            <Input type="number" placeholder="Min" value={minAmt} onChange={(e) => setMinAmt(e.target.value)} />
            <Input type="number" placeholder="Max" value={maxAmt} onChange={(e) => setMaxAmt(e.target.value)} />
          </div>
        </Filter>
      </div>

      <div className="bg-card border border-border rounded-lg mt-5 overflow-hidden">
        <div className="px-5 py-3 border-b border-border flex items-center justify-between text-sm">
          <div>
            <span className="font-medium">{filtered.length}</span>
            <span className="text-muted-foreground"> result{filtered.length === 1 ? "" : "s"}</span>
          </div>
          <div className="text-muted-foreground">
            Total: <span className="text-foreground tabular-nums">{total.toLocaleString(undefined, { maximumFractionDigits: 2 })}</span>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs uppercase text-muted-foreground bg-muted/40">
              <tr>
                <th className="text-left px-5 py-2 font-medium">Serial</th>
                <th className="text-left px-5 py-2 font-medium">Invoice #</th>
                <th className="text-left px-5 py-2 font-medium">Payee</th>
                <th className="text-left px-5 py-2 font-medium">Study / Site</th>
                <th className="text-left px-5 py-2 font-medium">Date</th>
                <th className="text-right px-5 py-2 font-medium">Amount</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr><td colSpan={6} className="text-center text-muted-foreground py-10">No invoices match your filters.</td></tr>
              ) : filtered.map((i) => (
                <tr key={i.serial} className="border-t border-border hover:bg-muted/40">
                  <td className="px-5 py-2.5">
                    <Link to="/invoices/$serial" params={{ serial: i.serial }} className="text-primary hover:underline font-mono text-xs">
                      {i.serial}
                    </Link>
                  </td>
                  <td className="px-5 py-2.5">{i.invoice_number}</td>
                  <td className="px-5 py-2.5 max-w-xs truncate">{i.payee_name}</td>
                  <td className="px-5 py-2.5 text-xs text-muted-foreground">
                    <div>{i.study_code} {studyMap[i.study_code]}</div>
                    <div className="truncate max-w-[18rem]">{i.site_code} {siteMap[i.site_code]}</div>
                  </td>
                  <td className="px-5 py-2.5 text-muted-foreground">
                    {i.invoice_date ? format(new Date(i.invoice_date), "dd-MMM-yyyy") : "—"}
                  </td>
                  <td className="px-5 py-2.5 text-right tabular-nums">{i.amount.toLocaleString(undefined, { maximumFractionDigits: 2 })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function Filter({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}