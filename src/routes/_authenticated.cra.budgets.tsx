import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  db,
  type BudgetLineItem,
  type StudyBudget,
  type Site,
  type Study,
  PAYEE_TYPES,
} from "@/lib/db";
import { useAuth, logAudit } from "@/lib/auth";
import { randomId } from "@/lib/crypto";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Upload, Plus, Trash2, Download, Eye } from "lucide-react";
import { format } from "date-fns";

export const Route = createFileRoute("/_authenticated/cra/budgets")({
  head: () => ({ meta: [{ title: "Study Budgets — CIRD" }] }),
  component: StudyBudgetsPage,
});

const ALL = "__all__";

function StudyBudgetsPage() {
  const auth = useAuth();
  const canEdit = auth.canEdit;
  const fileRef = useRef<HTMLInputElement>(null);

  const [studies, setStudies] = useState<Study[]>([]);
  const [sites, setSites] = useState<Site[]>([]);
  const [budgets, setBudgets] = useState<StudyBudget[]>([]);
  const [lineItems, setLineItems] = useState<BudgetLineItem[]>([]);

  const [filterStudy, setFilterStudy] = useState(ALL);
  const [filterSite, setFilterSite] = useState(ALL);

  // Upload form
  const [uploadStudy, setUploadStudy] = useState("");
  const [uploadSite, setUploadSite] = useState("");
  const [uploadDate, setUploadDate] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [pendingFile, setPendingFile] = useState<File | null>(null);

  // Line item form
  const [showLineForm, setShowLineForm] = useState<string | null>(null); // budget_id
  const [li, setLi] = useState<Partial<BudgetLineItem>>({});

  async function reload() {
    const [s, si, b, l] = await Promise.all([
      db.studies.toArray(),
      db.sites.toArray(),
      db.study_budgets.toArray(),
      db.budget_line_items.toArray(),
    ]);
    setStudies(s);
    setSites(si);
    setBudgets(b.sort((a, b) => b.uploaded_at - a.uploaded_at));
    setLineItems(l);
  }

  useEffect(() => {
    reload();
  }, []);

  const sitesForUpload = sites.filter((s) => s.study_code === uploadStudy);
  const sitesForFilter =
    filterStudy === ALL ? sites : sites.filter((s) => s.study_code === filterStudy);

  const filteredBudgets = budgets.filter((b) => {
    if (filterStudy !== ALL && b.study_code !== filterStudy) return false;
    if (filterSite !== ALL && b.site_code !== filterSite) return false;
    return true;
  });

  async function handleUpload() {
    if (!auth.user || !pendingFile || !uploadStudy || !uploadSite || !uploadDate) {
      toast.error("Fill all fields and select a file.");
      return;
    }
    const allowed = [
      "application/pdf",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/vnd.ms-excel",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ];
    if (!allowed.includes(pendingFile.type)) {
      toast.error("Only PDF, Excel, or DOCX files are supported.");
      return;
    }
    const existing = budgets.filter(
      (b) => b.study_code === uploadStudy && b.site_code === uploadSite,
    );
    const version = existing.length + 1;
    const budget: StudyBudget = {
      id: randomId(),
      study_code: uploadStudy,
      site_code: uploadSite,
      version,
      effective_date: uploadDate,
      file_name: pendingFile.name,
      mime_type: pendingFile.type,
      file_size: pendingFile.size,
      blob: pendingFile,
      uploaded_by: auth.user.id,
      uploaded_at: Date.now(),
    };
    await db.study_budgets.add(budget);
    await logAudit(
      { id: auth.user.id, email: auth.user.email },
      "upload",
      "study_budget",
      budget.id,
      { study_code: uploadStudy, site_code: uploadSite, version },
    );
    setPendingFile(null);
    if (fileRef.current) fileRef.current.value = "";
    await reload();
    toast.success(`Budget V${version} uploaded.`);
  }

  async function deleteBudget(id: string) {
    if (!auth.user) return;
    await db.budget_line_items.where("budget_id").equals(id).delete();
    await db.study_budgets.delete(id);
    await logAudit(
      { id: auth.user.id, email: auth.user.email },
      "delete",
      "study_budget",
      id,
    );
    await reload();
    toast.success("Budget deleted.");
  }

  async function addLineItem(budgetId: string) {
    if (!auth.user) return;
    if (
      !li.visit_name ||
      !li.visit_code ||
      !li.procedure ||
      li.budgeted_amount == null ||
      !li.payee_type
    ) {
      toast.error("Fill all required line item fields.");
      return;
    }
    const budget = budgets.find((b) => b.id === budgetId)!;
    const item: BudgetLineItem = {
      id: randomId(),
      budget_id: budgetId,
      study_code: budget.study_code,
      site_code: budget.site_code,
      visit_name: li.visit_name!,
      visit_code: li.visit_code!,
      procedure: li.procedure!,
      budgeted_amount: Number(li.budgeted_amount),
      payee_type: li.payee_type!,
      expected_vendor: li.expected_vendor ?? "",
      visit_frequency: Number(li.visit_frequency ?? 1),
    };
    await db.budget_line_items.add(item);
    setLi({});
    setShowLineForm(null);
    await reload();
    toast.success("Line item added.");
  }

  async function deleteLineItem(id: string) {
    await db.budget_line_items.delete(id);
    await reload();
  }

  function viewFile(b: StudyBudget) {
    const url = URL.createObjectURL(b.blob);
    window.open(url, "_blank");
  }

  function downloadFile(b: StudyBudget) {
    const url = URL.createObjectURL(b.blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = b.file_name;
    a.click();
    URL.revokeObjectURL(url);
  }

  const studyMap = Object.fromEntries(studies.map((s) => [s.code, s.name]));
  const siteMap = Object.fromEntries(sites.map((s) => [s.code, s.name]));

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Study Budgets</h1>

      {/* Upload */}
      {canEdit && (
        <div className="bg-card border border-border rounded-lg p-5 space-y-4">
          <h2 className="font-medium text-sm">Upload Budget Document</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="space-y-1">
              <Label className="text-xs">Study</Label>
              <Select
                value={uploadStudy}
                onValueChange={(v) => {
                  setUploadStudy(v);
                  setUploadSite("");
                }}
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
              <Label className="text-xs">Site</Label>
              <Select
                value={uploadSite}
                onValueChange={setUploadSite}
                disabled={!uploadStudy}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select site" />
                </SelectTrigger>
                <SelectContent>
                  {sitesForUpload.map((s) => (
                    <SelectItem key={s.code} value={s.code}>
                      {s.code} — {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Effective Date</Label>
              <Input
                type="date"
                value={uploadDate}
                onChange={(e) => setUploadDate(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">File (PDF / Excel / DOCX)</Label>
              <input
                ref={fileRef}
                type="file"
                accept=".pdf,.xlsx,.xls,.docx"
                className="hidden"
                onChange={(e) => setPendingFile(e.target.files?.[0] ?? null)}
              />
              <Button
                variant="outline"
                className="w-full"
                onClick={() => fileRef.current?.click()}
              >
                <Upload className="w-4 h-4 mr-2" />
                {pendingFile ? pendingFile.name : "Choose file"}
              </Button>
            </div>
          </div>
          <Button onClick={handleUpload} disabled={!pendingFile}>
            Upload Budget
          </Button>
        </div>
      )}

      {/* Filters */}
      <div className="flex gap-3 flex-wrap">
        <div className="space-y-1">
          <Label className="text-xs">Filter Study</Label>
          <Select
            value={filterStudy}
            onValueChange={(v) => {
              setFilterStudy(v);
              setFilterSite(ALL);
            }}
          >
            <SelectTrigger className="w-48">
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
          <Label className="text-xs">Filter Site</Label>
          <Select value={filterSite} onValueChange={setFilterSite}>
            <SelectTrigger className="w-48">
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
      </div>

      {/* Budget list */}
      {filteredBudgets.length === 0 ? (
        <div className="text-center text-sm text-muted-foreground py-12">
          No budgets uploaded yet.
        </div>
      ) : (
        <div className="space-y-4">
          {filteredBudgets.map((b) => {
            const items = lineItems.filter((l) => l.budget_id === b.id);
            const totalBudget = items.reduce(
              (s, l) => s + l.budgeted_amount * l.visit_frequency,
              0,
            );
            return (
              <div
                key={b.id}
                className="bg-card border border-border rounded-lg overflow-hidden"
              >
                <div className="px-5 py-3 border-b border-border flex items-center justify-between bg-muted/30">
                  <div>
                    <span className="font-medium text-sm">
                      {b.study_code} — {studyMap[b.study_code]} /{" "}
                      {b.site_code} — {siteMap[b.site_code]}
                    </span>
                    <span className="ml-3 text-xs text-muted-foreground">
                      V{b.version} · Effective:{" "}
                      {format(new Date(b.effective_date), "dd-MMM-yyyy")} ·{" "}
                      {b.file_name}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => viewFile(b)}
                      className="p-1.5 rounded hover:bg-black/10"
                      title="View"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => downloadFile(b)}
                      className="p-1.5 rounded hover:bg-black/10"
                      title="Download"
                    >
                      <Download className="w-4 h-4" />
                    </button>
                    {canEdit && (
                      <button
                        onClick={() => deleteBudget(b.id)}
                        className="p-1.5 rounded hover:bg-red-100 text-red-600"
                        title="Delete"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Line items table */}
                {items.length > 0 && (
                  <table className="w-full text-xs">
                    <thead className="text-[11px] uppercase text-muted-foreground bg-muted/20">
                      <tr>
                        {[
                          "Visit Name",
                          "Visit Code",
                          "Procedure",
                          "Payee Type",
                          "Expected Vendor",
                          "Frequency",
                          "Amount",
                          "Total",
                          "",
                        ].map((h) => (
                          <th
                            key={h}
                            className="text-left px-4 py-2 font-medium"
                          >
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((l) => (
                        <tr
                          key={l.id}
                          className="border-t border-border hover:bg-muted/20"
                        >
                          <td className="px-4 py-2">{l.visit_name}</td>
                          <td className="px-4 py-2">{l.visit_code}</td>
                          <td className="px-4 py-2">{l.procedure}</td>
                          <td className="px-4 py-2">{l.payee_type}</td>
                          <td className="px-4 py-2">
                            {l.expected_vendor || "—"}
                          </td>
                          <td className="px-4 py-2 text-center">
                            {l.visit_frequency}
                          </td>
                          <td className="px-4 py-2 tabular-nums text-right">
                            ₹{l.budgeted_amount.toLocaleString()}
                          </td>
                          <td className="px-4 py-2 tabular-nums text-right font-medium">
                            ₹
                            {(
                              l.budgeted_amount * l.visit_frequency
                            ).toLocaleString()}
                          </td>
                          <td className="px-4 py-2">
                            {canEdit && (
                              <button
                                onClick={() => deleteLineItem(l.id)}
                                className="text-red-500 hover:text-red-700"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                      <tr className="border-t-2 border-border bg-muted/30">
                        <td
                          colSpan={7}
                          className="px-4 py-2 text-right text-xs font-medium"
                        >
                          Total Budget:
                        </td>
                        <td className="px-4 py-2 tabular-nums text-right font-semibold">
                          ₹{totalBudget.toLocaleString()}
                        </td>
                        <td />
                      </tr>
                    </tbody>
                  </table>
                )}

                {/* Add line item */}
                {canEdit && (
                  <div className="px-5 py-3 border-t border-border">
                    {showLineForm === b.id ? (
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                        <Input
                          placeholder="Visit Name *"
                          value={li.visit_name ?? ""}
                          onChange={(e) =>
                            setLi((p) => ({ ...p, visit_name: e.target.value }))
                          }
                        />
                        <Input
                          placeholder="Visit Code *"
                          value={li.visit_code ?? ""}
                          onChange={(e) =>
                            setLi((p) => ({ ...p, visit_code: e.target.value }))
                          }
                        />
                        <Input
                          placeholder="Procedure *"
                          value={li.procedure ?? ""}
                          onChange={(e) =>
                            setLi((p) => ({ ...p, procedure: e.target.value }))
                          }
                        />
                        <Select
                          value={li.payee_type ?? ""}
                          onValueChange={(v) =>
                            setLi((p) => ({
                              ...p,
                              payee_type: v as BudgetLineItem["payee_type"],
                            }))
                          }
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Payee Type *" />
                          </SelectTrigger>
                          <SelectContent>
                            {PAYEE_TYPES.map((t) => (
                              <SelectItem key={t} value={t}>
                                {t}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Input
                          placeholder="Expected Vendor"
                          value={li.expected_vendor ?? ""}
                          onChange={(e) =>
                            setLi((p) => ({
                              ...p,
                              expected_vendor: e.target.value,
                            }))
                          }
                        />
                        <Input
                          type="number"
                          placeholder="Budgeted Amount *"
                          value={li.budgeted_amount ?? ""}
                          onChange={(e) =>
                            setLi((p) => ({
                              ...p,
                              budgeted_amount: parseFloat(e.target.value),
                            }))
                          }
                        />
                        <Input
                          type="number"
                          placeholder="Frequency"
                          value={li.visit_frequency ?? 1}
                          onChange={(e) =>
                            setLi((p) => ({
                              ...p,
                              visit_frequency: parseInt(e.target.value),
                            }))
                          }
                        />
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            onClick={() => addLineItem(b.id)}
                          >
                            Save
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setShowLineForm(null);
                              setLi({});
                            }}
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <button
                        onClick={() => setShowLineForm(b.id)}
                        className="flex items-center gap-1.5 text-xs text-primary hover:underline"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add line item
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
