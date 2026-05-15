import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  db,
  type Invoice,
  type PaymentAdvice,
  type PaymentTracker,
  type Site,
  type Study,
} from "@/lib/db";
import { useAuth, logAudit } from "@/lib/auth";
import { format, differenceInDays } from "date-fns";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Download, Upload, Eye, Search } from "lucide-react";
import { randomId } from "@/lib/crypto";
import * as XLSX from "xlsx";

export const Route = createFileRoute("/_authenticated/payments/")({
  head: () => ({ meta: [{ title: "Payment Tracker — CIRD" }] }),
  component: PaymentDashboard,
});

const ALL = "__all__";
const PAGE_SIZE = 20;

type TabKey = "all" | "pending" | "cleared" | "aging30" | "barcode_missing";

// ── Row colour logic ──────────────────────────────────────────────────────────
function rowColor(pt: PaymentTracker): string {
  if (pt.payment_status) return "bg-green-100";
  const days = differenceInDays(
    new Date(),
    new Date(pt.invoice_received_date),
  );
  if (days >= 30) return "bg-red-100";
  if (days >= 25) return "bg-yellow-100";
  if (days >= 15) return "bg-orange-100";
  if (pt.barcode) return "bg-blue-100";
  return "bg-pink-100";
}

export default function PaymentDashboard() {
  const auth = useAuth();
  const canEdit = auth.canEdit;

  const [studies, setStudies] = useState<Study[]>([]);
  const [sites, setSites] = useState<Site[]>([]);
  const [rows, setRows] = useState<PaymentTracker[]>([]);
  const [adviceMap, setAdviceMap] = useState<Record<string, PaymentAdvice>>({});

  // filters
  const [tab, setTab] = useState<TabKey>("all");
  const [studyCode, setStudyCode] = useState(ALL);
  const [siteCode, setSiteCode] = useState(ALL);
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState(ALL);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [page, setPage] = useState(1);

  // inline edit state
  const [editing, setEditing] = useState<Record<string, Partial<PaymentTracker>>>({});

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadTarget, setUploadTarget] = useState<string | null>(null);

  async function reload() {
    const [s, si, pts, advices] = await Promise.all([
      db.studies.toArray(),
      db.sites.toArray(),
      db.payment_tracker.toArray(),
      db.payment_advice.toArray(),
    ]);
    setStudies(s);
    setSites(si);
    setRows(pts.sort((a, b) => new Date(b.invoice_received_date).getTime() - new Date(a.invoice_received_date).getTime()));
    const am: Record<string, PaymentAdvice> = {};
    for (const a of advices) am[a.serial] = a;
    setAdviceMap(am);
  }

  useEffect(() => { reload(); }, []);

  const studyMap = useMemo(() => Object.fromEntries(studies.map((s) => [s.code, s.name])), [studies]);
  const siteMap = useMemo(() => Object.fromEntries(sites.map((s) => [s.code, s.name])), [sites]);
  const sitesForStudy = studyCode === ALL ? sites : sites.filter((s) => s.study_code === studyCode);

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (studyCode !== ALL && r.study_code !== studyCode) return false;
      if (siteCode !== ALL && r.site_code !== siteCode) return false;
      if (statusFilter === "pending" && r.payment_status) return false;
      if (statusFilter === "cleared" && !r.payment_status) return false;
      if (fromDate && r.invoice_received_date < fromDate) return false;
      if (toDate && r.invoice_received_date > toDate) return false;
      if (q) {
        const s = q.toLowerCase();
        if (
          !r.serial.toLowerCase().includes(s) &&
          !r.invoice_number.toLowerCase().includes(s) &&
          !(r.barcode ?? "").toLowerCase().includes(s) &&
          !(r.vendor_code ?? "").toLowerCase().includes(s)
        )
          return false;
      }
      const days = differenceInDays(new Date(), new Date(r.invoice_received_date));
      if (tab === "pending" && r.payment_status) return false;
      if (tab === "cleared" && !r.payment_status) return false;
      if (tab === "aging30" && (r.payment_status || days < 30)) return false;
      if (tab === "barcode_missing" && r.barcode) return false;
      return true;
    });
  }, [rows, studyCode, siteCode, statusFilter, fromDate, toDate, q, tab]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  function startEdit(serial: string, field: keyof PaymentTracker, value: unknown) {
    setEditing((prev) => ({ ...prev, [serial]: { ...prev[serial], [field]: value } }));
  }

  async function saveRow(serial: string) {
    if (!auth.user) return;
    const patch = editing[serial];
    if (!patch) return;
    await db.payment_tracker.update(serial, {
      ...patch,
      updated_by: auth.user.id,
      updated_at: Date.now(),
    });
    await logAudit({ id: auth.user.id, email: auth.user.email }, "update", "payment_tracker", serial, patch as Record<string, unknown>);
    setEditing((prev) => { const n = { ...prev }; delete n[serial]; return n; });
    await reload();
    toast.success("Saved");
  }

  async function toggleStatus(pt: PaymentTracker) {
    if (!auth.user || !canEdit) return;
    const newStatus = !pt.payment_status;
    await db.payment_tracker.update(pt.serial, {
      payment_status: newStatus,
      updated_by: auth.user.id,
      updated_at: Date.now(),
    });
    await logAudit({ id: auth.user.id, email: auth.user.email }, "update", "payment_tracker", pt.serial, { payment_status: newStatus });
    await reload();
  }

  function triggerUpload(serial: string) {
    setUploadTarget(serial);
    fileInputRef.current?.click();
  }

  async function handleAdviceUpload(e: React.ChangeEvent<HTMLInputElement>) {
    if (!auth.user || !uploadTarget) return;
    const file = e.target.files?.[0];
    if (!file) return;
    const allowed = ["application/pdf", "image/jpeg", "image/png", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"];
    if (!allowed.includes(file.type)) {
      toast.error("Unsupported file type. Use PDF, JPG, PNG or DOCX.");
      return;
    }
    const id = randomId();
    const advice: PaymentAdvice = {
      id,
      serial: uploadTarget,
      blob: file,
      file_name: file.name,
      mime_type: file.type,
      file_size: file.size,
      uploaded_by: auth.user.id,
      uploaded_at: Date.now(),
    };
    await db.payment_advice.put(advice);
    await db.payment_tracker.update(uploadTarget, {
      payment_advice_id: id,
      updated_by: auth.user.id,
      updated_at: Date.now(),
    });
    await logAudit({ id: auth.user.id, email: auth.user.email }, "upload", "payment_advice", uploadTarget, { file_name: file.name });
    setUploadTarget(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
    await reload();
    toast.success("Payment advice uploaded");
  }

  async function viewAdvice(serial: string) {
    const adv = adviceMap[serial];
    if (!adv) return;
    const url = URL.createObjectURL(adv.blob);
    window.open(url, "_blank");
  }

  async function downloadAdvice(serial: string) {
    const adv = adviceMap[serial];
    if (!adv) return;
    const url = URL.createObjectURL(adv.blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = adv.file_name;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportExcel() {
    const data = filtered.map((r) => ({
      "Serial Number": r.serial,
      Study: `${r.study_code} ${studyMap[r.study_code] ?? ""}`,
      Site: `${r.site_code} ${siteMap[r.site_code] ?? ""}`,
      "Invoice Number": r.invoice_number,
      Amount: r.amount,
      "Invoice Date": r.invoice_date,
      "Vendor Code": r.vendor_code ?? "",
      "Invoice Received Date": r.invoice_received_date,
      Barcode: r.barcode ?? "",
      "Payment Clearance Date": r.payment_clearance_date ?? "",
      "Total Amount Paid": r.total_amount_paid ?? "",
      "Withhold Amount": r.withhold_amount ?? "",
      "NEFT Details": r.neft_details ?? "",
      "Payment Status": r.payment_status ? "Cleared" : "Pending",
    }));
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Payments");
    XLSX.writeFile(wb, `payment_tracker_${format(new Date(), "yyyy-MM-dd")}.xlsx`);
  }

  const tabCounts = useMemo(() => {
    const pending = rows.filter((r) => !r.payment_status).length;
    const cleared = rows.filter((r) => r.payment_status).length;
    const aging30 = rows.filter((r) => !r.payment_status && differenceInDays(new Date(), new Date(r.invoice_received_date)) >= 30).length;
    const barcodeM = rows.filter((r) => !r.barcode).length;
    return { all: rows.length, pending, cleared, aging30, barcode_missing: barcodeM };
  }, [rows]);

  return (
    <div className="p-6 max-w-[1400px] mx-auto space-y-4">
      <input ref={fileInputRef} type="file" accept=".pdf,.jpg,.jpeg,.png,.docx" className="hidden" onChange={handleAdviceUpload} />

      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Payment Tracker</h1>
          <p className="text-sm text-muted-foreground mt-1">Monitor, update and clear invoice payments.</p>
        </div>
        <Button variant="outline" size="sm" onClick={exportExcel}>
          <Download className="w-4 h-4 mr-2" /> Export Excel
        </Button>
      </div>

      {/* Tabs */}
      <Tabs value={tab} onValueChange={(v) => { setTab(v as TabKey); setPage(1); }}>
        <TabsList>
          <TabsTrigger value="all">All ({tabCounts.all})</TabsTrigger>
          <TabsTrigger value="pending">Pending ({tabCounts.pending})</TabsTrigger>
          <TabsTrigger value="cleared">Cleared ({tabCounts.cleared})</TabsTrigger>
          <TabsTrigger value="aging30">Aging &gt;30d ({tabCounts.aging30})</TabsTrigger>
          <TabsTrigger value="barcode_missing">Barcode Missing ({tabCounts.barcode_missing})</TabsTrigger>
        </TabsList>
      </Tabs>

      {/* Filters */}
      <div className="bg-card border border-border rounded-lg p-4 grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
        <FilterField label="Search">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input className="pl-8" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Serial / Invoice / Barcode" />
          </div>
        </FilterField>
        <FilterField label="Study">
          <Select value={studyCode} onValueChange={(v) => { setStudyCode(v); setSiteCode(ALL); setPage(1); }}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All studies</SelectItem>
              {studies.map((s) => <SelectItem key={s.code} value={s.code}>{s.code} — {s.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </FilterField>
        <FilterField label="Site">
          <Select value={siteCode} onValueChange={(v) => { setSiteCode(v); setPage(1); }}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All sites</SelectItem>
              {sitesForStudy.map((s) => <SelectItem key={s.code} value={s.code}>{s.code} — {s.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </FilterField>
        <FilterField label="Status">
          <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(1); }}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All</SelectItem>
              <SelectItem value="pending">Pending</SelectItem>
              <SelectItem value="cleared">Cleared</SelectItem>
            </SelectContent>
          </Select>
        </FilterField>
        <FilterField label="Received from">
          <Input type="date" value={fromDate} onChange={(e) => { setFromDate(e.target.value); setPage(1); }} />
        </FilterField>
        <FilterField label="Received to">
          <Input type="date" value={toDate} onChange={(e) => { setToDate(e.target.value); setPage(1); }} />
        </FilterField>
      </div>

      {/* Table */}
      <div className="bg-card border border-border rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-border flex items-center justify-between text-sm">
          <span><span className="font-medium">{filtered.length}</span> <span className="text-muted-foreground">record{filtered.length !== 1 ? "s" : ""}</span></span>
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <ColorLegend />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-[11px] uppercase text-muted-foreground bg-muted/40 sticky top-0">
              <tr>
                {["Sr#", "Serial", "Study", "Site", "Invoice #", "Amount", "Inv. Date", "Vendor", "Rcvd Date", "Barcode", "Clr. Date", "Paid Amt", "Withhold", "NEFT", "Advice", "Status"].map((h) => (
                  <th key={h} className="text-left px-3 py-2 font-medium whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {paginated.length === 0 ? (
                <tr><td colSpan={16} className="text-center text-muted-foreground py-10">No records match your filters.</td></tr>
              ) : paginated.map((pt, idx) => {
                const ed = editing[pt.serial] ?? {};
                const color = rowColor(pt);
                const days = differenceInDays(new Date(), new Date(pt.invoice_received_date));
                const hasAdvice = !!adviceMap[pt.serial];
                return (
                  <tr key={pt.serial} className={`border-t border-border ${color}`}>
                    <td className="px-3 py-2 text-muted-foreground">{(page - 1) * PAGE_SIZE + idx + 1}</td>
                    <td className="px-3 py-2 font-mono whitespace-nowrap">{pt.serial}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{pt.study_code} {studyMap[pt.study_code]}</td>
                    <td className="px-3 py-2 max-w-[140px] truncate">{pt.site_code} {siteMap[pt.site_code]}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{pt.invoice_number}</td>
                    <td className="px-3 py-2 tabular-nums text-right">{pt.amount.toLocaleString(undefined, { maximumFractionDigits: 2 })}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{pt.invoice_date ? format(new Date(pt.invoice_date), "dd-MMM-yy") : "—"}</td>
                    <td className="px-3 py-2">{pt.vendor_code ?? "—"}</td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <span className={days >= 30 ? "text-red-700 font-semibold" : days >= 15 ? "text-orange-700" : ""}>
                        {format(new Date(pt.invoice_received_date), "dd-MMM-yy")}
                        {!pt.payment_status && <span className="ml-1 text-[10px]">({days}d)</span>}
                      </span>
                    </td>
                    {/* Barcode */}
                    <td className="px-3 py-2">
                      {canEdit ? (
                        <Input
                          className="h-6 text-xs w-28"
                          value={ed.barcode !== undefined ? (ed.barcode ?? "") : (pt.barcode ?? "")}
                          onChange={(e) => startEdit(pt.serial, "barcode", e.target.value || null)}
                          onBlur={() => saveRow(pt.serial)}
                          placeholder="Enter barcode"
                        />
                      ) : (pt.barcode ?? "—")}
                    </td>
                    {/* Payment Clearance Date */}
                    <td className="px-3 py-2">
                      {canEdit ? (
                        <Input
                          type="date"
                          className="h-6 text-xs w-32"
                          value={ed.payment_clearance_date !== undefined ? (ed.payment_clearance_date ?? "") : (pt.payment_clearance_date ?? "")}
                          onChange={(e) => startEdit(pt.serial, "payment_clearance_date", e.target.value || null)}
                          onBlur={() => saveRow(pt.serial)}
                        />
                      ) : (pt.payment_clearance_date ? format(new Date(pt.payment_clearance_date), "dd-MMM-yy") : "—")}
                    </td>
                    {/* Total Amount Paid */}
                    <td className="px-3 py-2">
                      {canEdit ? (
                        <Input
                          type="number"
                          className="h-6 text-xs w-24"
                          value={ed.total_amount_paid !== undefined ? (ed.total_amount_paid ?? "") : (pt.total_amount_paid ?? "")}
                          onChange={(e) => startEdit(pt.serial, "total_amount_paid", e.target.value ? parseFloat(e.target.value) : null)}
                          onBlur={() => saveRow(pt.serial)}
                          placeholder="0.00"
                        />
                      ) : (pt.total_amount_paid != null ? pt.total_amount_paid.toLocaleString(undefined, { maximumFractionDigits: 2 }) : "—")}
                    </td>
                    {/* Withhold Amount */}
                    <td className="px-3 py-2">
                      {canEdit ? (
                        <Input
                          type="number"
                          className="h-6 text-xs w-24"
                          value={ed.withhold_amount !== undefined ? (ed.withhold_amount ?? "") : (pt.withhold_amount ?? "")}
                          onChange={(e) => startEdit(pt.serial, "withhold_amount", e.target.value ? parseFloat(e.target.value) : null)}
                          onBlur={() => saveRow(pt.serial)}
                          placeholder="0.00"
                        />
                      ) : (pt.withhold_amount != null ? pt.withhold_amount.toLocaleString(undefined, { maximumFractionDigits: 2 }) : "—")}
                    </td>
                    {/* NEFT Details */}
                    <td className="px-3 py-2">
                      {canEdit ? (
                        <Input
                          className="h-6 text-xs w-36"
                          value={ed.neft_details !== undefined ? (ed.neft_details ?? "") : (pt.neft_details ?? "")}
                          onChange={(e) => startEdit(pt.serial, "neft_details", e.target.value || null)}
                          onBlur={() => saveRow(pt.serial)}
                          placeholder="NEFT ref / bank"
                        />
                      ) : (pt.neft_details ? <span className="max-w-[120px] truncate block" title={pt.neft_details}>{pt.neft_details}</span> : "—")}
                    </td>
                    {/* Payment Advice */}
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-1">
                        {canEdit && (
                          <button onClick={() => triggerUpload(pt.serial)} title="Upload advice" className="p-1 rounded hover:bg-black/10">
                            <Upload className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {hasAdvice && (
                          <>
                            <button onClick={() => viewAdvice(pt.serial)} title="View" className="p-1 rounded hover:bg-black/10">
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button onClick={() => downloadAdvice(pt.serial)} title="Download" className="p-1 rounded hover:bg-black/10">
                              <Download className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                        {!hasAdvice && !canEdit && <span className="text-muted-foreground">—</span>}
                      </div>
                    </td>
                    {/* Payment Status */}
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-1.5">
                        <Checkbox
                          checked={pt.payment_status}
                          disabled={!canEdit}
                          onCheckedChange={() => toggleStatus(pt)}
                        />
                        <span className={pt.payment_status ? "text-green-700 font-medium" : "text-muted-foreground"}>
                          {pt.payment_status ? "Cleared" : "Pending"}
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="px-5 py-3 border-t border-border flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Page {page} of {totalPages}</span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
              <Button variant="outline" size="sm" disabled={page === totalPages} onClick={() => setPage((p) => p + 1)}>Next</Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function FilterField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}

function ColorLegend() {
  const items = [
    { color: "bg-pink-100", label: "New" },
    { color: "bg-blue-100", label: "Barcode set" },
    { color: "bg-orange-100", label: "15d+" },
    { color: "bg-yellow-100", label: "25d+" },
    { color: "bg-red-100", label: "30d+" },
    { color: "bg-green-100", label: "Cleared" },
  ];
  return (
    <div className="flex items-center gap-2 flex-wrap">
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-1">
          <span className={`w-3 h-3 rounded-sm inline-block border border-black/10 ${i.color}`} />
          {i.label}
        </span>
      ))}
    </div>
  );
}
