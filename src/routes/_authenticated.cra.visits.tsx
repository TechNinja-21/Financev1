import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  db,
  type BudgetLineItem,
  type CRANotification,
  type CRAVisit,
  type ExpectedInvoice,
  type Site,
  type Study,
} from "@/lib/db";
import { useAuth, logAudit } from "@/lib/auth";
import { randomId } from "@/lib/crypto";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { CheckCircle2, Clock, Plus, Search, Pencil, Check, X } from "lucide-react";
import { format } from "date-fns";

export const Route = createFileRoute("/_authenticated/cra/visits")({
  head: () => ({ meta: [{ title: "CRA Visit Tracking — CIRD" }] }),
  component: CRAVisitsPage,
});

const ALL = "__all__";

function CRAVisitsPage() {
  const auth = useAuth();
  const canEdit = auth.canEdit || auth.user?.role === "viewer"; // CRA role uses viewer for now

  const [studies, setStudies] = useState<Study[]>([]);
  const [sites, setSites] = useState<Site[]>([]);
  const [visits, setVisits] = useState<CRAVisit[]>([]);
  const [lineItems, setLineItems] = useState<BudgetLineItem[]>([]);

  const [filterStudy, setFilterStudy] = useState(ALL);
  const [filterSite, setFilterSite] = useState(ALL);
  const [filterStatus, setFilterStatus] = useState(ALL);
  const [filterCRA, setFilterCRA] = useState(ALL);
  const [q, setQ] = useState("");

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<Partial<CRAVisit>>({
    status: "Pending",
    visit_date: new Date().toISOString().slice(0, 10),
  });

  async function reload() {
    const [s, si, v, l] = await Promise.all([
      db.studies.toArray(),
      db.sites.toArray(),
      db.cra_visits.toArray(),
      db.budget_line_items.toArray(),
    ]);
    setStudies(s);
    setSites(si);
    setVisits(v.sort((a, b) => b.created_at - a.created_at));
    setLineItems(l);
  }

  useEffect(() => {
    reload();
  }, []);

  const sitesForForm = sites.filter((s) => s.study_code === form.study_code);
  const sitesForFilter =
    filterStudy === ALL ? sites : sites.filter((s) => s.study_code === filterStudy);

  const visitNamesForForm = useMemo(() => {
    if (!form.study_code || !form.site_code) return [];
    return [
      ...new Set(
        lineItems
          .filter(
            (l) =>
              l.study_code === form.study_code &&
              l.site_code === form.site_code,
          )
          .map((l) => l.visit_name),
      ),
    ];
  }, [lineItems, form.study_code, form.site_code]);

  const craNames = useMemo(
    () => [...new Set(visits.map((v) => v.cra_name).filter(Boolean))],
    [visits],
  );

  const filtered = useMemo(() => {
    return visits.filter((v) => {
      if (filterStudy !== ALL && v.study_code !== filterStudy) return false;
      if (filterSite !== ALL && v.site_code !== filterSite) return false;
      if (filterStatus !== ALL && v.status !== filterStatus) return false;
      if (filterCRA !== ALL && v.cra_name !== filterCRA) return false;
      if (q) {
        const s = q.toLowerCase();
        if (
          !v.visit_name.toLowerCase().includes(s) &&
          !(v.subject_id ?? "").toLowerCase().includes(s) &&
          !v.cra_name.toLowerCase().includes(s)
        )
          return false;
      }
      return true;
    });
  }, [visits, filterStudy, filterSite, filterStatus, filterCRA, q]);

  async function saveVisit() {
    if (!auth.user) return;
    if (
      !form.study_code ||
      !form.site_code ||
      !form.visit_name ||
      !form.visit_date ||
      !form.cra_name
    ) {
      toast.error("Fill all required fields.");
      return;
    }
    const visit: CRAVisit = {
      id: randomId(),
      study_code: form.study_code!,
      site_code: form.site_code!,
      subject_id: form.subject_id ?? null,
      visit_name: form.visit_name!,
      visit_date: form.visit_date!,
      cra_name: form.cra_name!,
      status: form.status as CRAVisit["status"],
      remarks: form.remarks ?? null,
      created_by: auth.user.id,
      created_at: Date.now(),
      updated_at: Date.now(),
    };
    await db.cra_visits.add(visit);
    await logAudit(
      { id: auth.user.id, email: auth.user.email },
      "create",
      "cra_visit",
      visit.id,
      { study_code: visit.study_code, visit_name: visit.visit_name },
    );

    if (visit.status === "Completed") {
      await generateExpectedInvoice(visit);
    }

    setForm({ status: "Pending", visit_date: new Date().toISOString().slice(0, 10) });
    setShowForm(false);
    await reload();
    toast.success("Visit recorded.");
  }

  async function markCompleted(visit: CRAVisit) {
    if (!auth.user) return;
    await db.cra_visits.update(visit.id, {
      status: "Completed",
      updated_at: Date.now(),
    });
    await logAudit(
      { id: auth.user.id, email: auth.user.email },
      "complete",
      "cra_visit",
      visit.id,
      { visit_name: visit.visit_name },
    );
    await generateExpectedInvoice({ ...visit, status: "Completed" });
    await reload();
    toast.success("Visit marked completed. Expected invoice generated.");
  }

  async function generateExpectedInvoice(visit: CRAVisit) {
    if (!auth.user) return;
    // Find matching budget line items
    const matchingLines = lineItems.filter(
      (l) =>
        l.study_code === visit.study_code &&
        l.site_code === visit.site_code &&
        l.visit_name === visit.visit_name,
    );

    const expectedDate = new Date(visit.visit_date);
    expectedDate.setDate(expectedDate.getDate() + 30);

    if (matchingLines.length === 0) {
      // Create a generic expected invoice
      const ei: ExpectedInvoice = {
        id: randomId(),
        cra_visit_id: visit.id,
        study_code: visit.study_code,
        site_code: visit.site_code,
        visit_name: visit.visit_name,
        expected_amount: 0,
        expected_payee: "Site",
        expected_invoice_type: "Patient Visit",
        expected_date: expectedDate.toISOString().slice(0, 10),
        status: "Expected",
        matched_invoice_serial: null,
        created_at: Date.now(),
        updated_at: Date.now(),
      };
      await db.expected_invoices.add(ei);
      await createNotification(visit, ei);
    } else {
      for (const line of matchingLines) {
        const ei: ExpectedInvoice = {
          id: randomId(),
          cra_visit_id: visit.id,
          study_code: visit.study_code,
          site_code: visit.site_code,
          visit_name: visit.visit_name,
          expected_amount: line.budgeted_amount,
          expected_payee: line.expected_vendor || "Site",
          expected_invoice_type: line.payee_type,
          expected_date: expectedDate.toISOString().slice(0, 10),
          status: "Expected",
          matched_invoice_serial: null,
          created_at: Date.now(),
          updated_at: Date.now(),
        };
        await db.expected_invoices.add(ei);
        await createNotification(visit, ei);
      }
    }
  }

  async function createNotification(visit: CRAVisit, ei: ExpectedInvoice) {
    const notif: CRANotification = {
      id: randomId(),
      cra_visit_id: visit.id,
      expected_invoice_id: ei.id,
      study_code: visit.study_code,
      site_code: visit.site_code,
      visit_name: visit.visit_name,
      expected_amount: ei.expected_amount,
      message: `CRA ${visit.cra_name} marked visit "${visit.visit_name}" as completed. Expected invoice of ₹${ei.expected_amount.toLocaleString()} from ${ei.expected_payee}.`,
      is_read: false,
      created_at: Date.now(),
    };
    await db.cra_notifications.add(notif);
  }

  const studyMap = Object.fromEntries(studies.map((s) => [s.code, s.name]));
  const siteMap = Object.fromEntries(sites.map((s) => [s.code, s.name]));

  const completedCount = visits.filter((v) => v.status === "Completed").length;
  const pendingCount = visits.filter((v) => v.status === "Pending").length;

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-5">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            CRA Visit Tracking
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Track site visits and auto-generate expected invoices.
          </p>
        </div>
        <Button onClick={() => setShowForm(true)}>
          <Plus className="w-4 h-4 mr-2" /> Log Visit
        </Button>
      </div>

      {/* KPI row */}
      <div className="grid grid-cols-3 gap-4">
        <div className="bg-card border border-border rounded-lg p-4">
          <div className="text-xs text-muted-foreground uppercase tracking-wider">
            Total Visits
          </div>
          <div className="text-2xl font-semibold mt-1">{visits.length}</div>
        </div>
        <div className="bg-green-50 border border-green-200 rounded-lg p-4">
          <div className="text-xs text-green-700 uppercase tracking-wider">
            Completed
          </div>
          <div className="text-2xl font-semibold mt-1 text-green-700">
            {completedCount}
          </div>
        </div>
        <div className="bg-orange-50 border border-orange-200 rounded-lg p-4">
          <div className="text-xs text-orange-700 uppercase tracking-wider">
            Pending
          </div>
          <div className="text-2xl font-semibold mt-1 text-orange-700">
            {pendingCount}
          </div>
        </div>
      </div>

      {/* Log Visit Form */}
      {showForm && (
        <div className="bg-card border border-border rounded-lg p-5 space-y-4">
          <h2 className="font-medium text-sm">Log New Visit</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="space-y-1">
              <Label className="text-xs">Study *</Label>
              <Select
                value={form.study_code ?? ""}
                onValueChange={(v) =>
                  setForm((p) => ({ ...p, study_code: v, site_code: "", visit_name: "" }))
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select study" />
                </SelectTrigger>
                <SelectContent>
                  {studies.map((s) => (
                    <SelectItem key={s.code} value={s.code}>
                      {s.code} — {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Site *</Label>
              <Select
                value={form.site_code ?? ""}
                onValueChange={(v) =>
                  setForm((p) => ({ ...p, site_code: v, visit_name: "" }))
                }
                disabled={!form.study_code}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select site" />
                </SelectTrigger>
                <SelectContent>
                  {sitesForForm.map((s) => (
                    <SelectItem key={s.code} value={s.code}>
                      {s.code} — {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Visit Name *</Label>
              {visitNamesForForm.length > 0 ? (
                <Select
                  value={form.visit_name ?? ""}
                  onValueChange={(v) =>
                    setForm((p) => ({ ...p, visit_name: v }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select visit" />
                  </SelectTrigger>
                  <SelectContent>
                    {visitNamesForForm.map((n) => (
                      <SelectItem key={n} value={n}>
                        {n}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  placeholder="e.g. Month 3 Visit"
                  value={form.visit_name ?? ""}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, visit_name: e.target.value }))
                  }
                />
              )}
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Visit Date *</Label>
              <Input
                type="date"
                value={form.visit_date ?? ""}
                onChange={(e) =>
                  setForm((p) => ({ ...p, visit_date: e.target.value }))
                }
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">CRA Name *</Label>
              <Input
                placeholder="CRA name"
                value={form.cra_name ?? ""}
                onChange={(e) =>
                  setForm((p) => ({ ...p, cra_name: e.target.value }))
                }
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Subject ID</Label>
              <Input
                placeholder="Optional"
                value={form.subject_id ?? ""}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    subject_id: e.target.value || null,
                  }))
                }
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Status</Label>
              <Select
                value={form.status ?? "Pending"}
                onValueChange={(v) =>
                  setForm((p) => ({
                    ...p,
                    status: v as CRAVisit["status"],
                  }))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Pending">Pending</SelectItem>
                  <SelectItem value="Completed">Completed</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Remarks</Label>
              <Textarea
                placeholder="Optional notes"
                value={form.remarks ?? ""}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    remarks: e.target.value || null,
                  }))
                }
                className="h-9 resize-none"
              />
            </div>
          </div>
          <div className="flex gap-2">
            <Button onClick={saveVisit}>Save Visit</Button>
            <Button
              variant="outline"
              onClick={() => {
                setShowForm(false);
                setForm({
                  status: "Pending",
                  visit_date: new Date().toISOString().slice(0, 10),
                });
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="bg-card border border-border rounded-lg p-4 grid grid-cols-2 md:grid-cols-5 gap-3">
        <div className="space-y-1">
          <Label className="text-xs">Search</Label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-8"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Visit / Subject / CRA"
            />
          </div>
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Study</Label>
          <Select
            value={filterStudy}
            onValueChange={(v) => {
              setFilterStudy(v);
              setFilterSite(ALL);
            }}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All studies</SelectItem>
              {studies.map((s) => (
                <SelectItem key={s.code} value={s.code}>
                  {s.code} — {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Site</Label>
          <Select value={filterSite} onValueChange={setFilterSite}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All sites</SelectItem>
              {sitesForFilter.map((s) => (
                <SelectItem key={s.code} value={s.code}>
                  {s.code} — {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Status</Label>
          <Select value={filterStatus} onValueChange={setFilterStatus}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All</SelectItem>
              <SelectItem value="Completed">Completed</SelectItem>
              <SelectItem value="Pending">Pending</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label className="text-xs">CRA</Label>
          <Select value={filterCRA} onValueChange={setFilterCRA}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All CRAs</SelectItem>
              {craNames.map((n) => (
                <SelectItem key={n} value={n}>
                  {n}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-card border border-border rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-border text-sm">
          <span className="font-medium">{filtered.length}</span>{" "}
          <span className="text-muted-foreground">visits</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs uppercase text-muted-foreground bg-muted/40">
              <tr>
                {[
                  "Study",
                  "Site",
                  "Visit Name",
                  "Visit Date",
                  "CRA",
                  "Subject ID",
                  "Status",
                  "Remarks",
                  "Action",
                ].map((h) => (
                  <th key={h} className="text-left px-4 py-2 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="text-center text-muted-foreground py-10"
                  >
                    No visits found.
                  </td>
                </tr>
              ) : (
                filtered.map((v) => (
                  <tr
                    key={v.id}
                    className="border-t border-border hover:bg-muted/30"
                  >
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      {v.study_code} {studyMap[v.study_code]}
                    </td>
                    <td className="px-4 py-2.5 max-w-[140px] truncate">
                      {v.site_code} {siteMap[v.site_code]}
                    </td>
                    <td className="px-4 py-2.5 font-medium">{v.visit_name}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      {format(new Date(v.visit_date), "dd-MMM-yyyy")}
                    </td>
                    <td className="px-4 py-2.5">{v.cra_name}</td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      {v.subject_id ?? "—"}
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge
                        variant={v.status === "Completed" ? "default" : "secondary"}
                        className={
                          v.status === "Completed"
                            ? "bg-green-100 text-green-800 border-green-200"
                            : "bg-orange-100 text-orange-800 border-orange-200"
                        }
                      >
                        {v.status === "Completed" ? (
                          <CheckCircle2 className="w-3 h-3 mr-1" />
                        ) : (
                          <Clock className="w-3 h-3 mr-1" />
                        )}
                        {v.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5 max-w-[200px]">
                      <RemarksCell visit={v} onSave={reload} />
                    </td>
                    <td className="px-4 py-2.5">
                      {v.status === "Pending" && canEdit && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-xs h-7"
                          onClick={() => markCompleted(v)}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                          Mark Completed
                        </Button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ── Inline editable Remarks cell ─────────────────────────────────────────────
function RemarksCell({ visit, onSave }: { visit: CRAVisit; onSave: () => void }) {
  const auth = useAuth();
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState(visit.remarks ?? "");

  async function save() {
    if (!auth.user) return;
    await db.cra_visits.update(visit.id, {
      remarks: val.trim() || null,
      updated_at: Date.now(),
    });
    setEditing(false);
    onSave();
  }

  if (editing) {
    return (
      <div className="flex items-center gap-1">
        <Input
          autoFocus
          className="h-7 text-xs w-36"
          value={val}
          onChange={(e) => setVal(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") save();
            if (e.key === "Escape") setEditing(false);
          }}
        />
        <button onClick={save} className="p-1 rounded hover:bg-green-100 text-green-700">
          <Check className="w-3.5 h-3.5" />
        </button>
        <button onClick={() => setEditing(false)} className="p-1 rounded hover:bg-red-100 text-red-500">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1 group cursor-pointer" onClick={() => { setVal(visit.remarks ?? ""); setEditing(true); }}>
      <span className="text-muted-foreground text-xs truncate max-w-[140px]">
        {visit.remarks ?? <span className="italic opacity-50">Add remark…</span>}
      </span>
      <Pencil className="w-3 h-3 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
    </div>
  );
}
