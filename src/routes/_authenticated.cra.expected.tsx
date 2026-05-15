import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  db,
  type CRANotification,
  type ExpectedInvoice,
  type Invoice,
  type Site,
  type Study,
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
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { Bell, Link2, Search } from "lucide-react";
import { format } from "date-fns";

export const Route = createFileRoute("/_authenticated/cra/expected")({
  head: () => ({ meta: [{ title: "Expected Invoices — CIRD" }] }),
  component: ExpectedInvoicesPage,
});

const ALL = "__all__";
const STATUS_COLORS: Record<ExpectedInvoice["status"], string> = {
  Expected: "bg-blue-100 text-blue-800 border-blue-200",
  "Invoice Received": "bg-green-100 text-green-800 border-green-200",
  "Invoice Pending": "bg-orange-100 text-orange-800 border-orange-200",
  "Payment Cleared": "bg-gray-100 text-gray-700 border-gray-200",
};

function ExpectedInvoicesPage() {
  const auth = useAuth();
  const canEdit = auth.canEdit;

  const [studies, setStudies] = useState<Study[]>([]);
  const [sites, setSites] = useState<Site[]>([]);
  const [expected, setExpected] = useState<ExpectedInvoice[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [notifications, setNotifications] = useState<CRANotification[]>([]);

  const [tab, setTab] = useState<string>("all");
  const [filterStudy, setFilterStudy] = useState(ALL);
  const [filterSite, setFilterSite] = useState(ALL);
  const [q, setQ] = useState("");

  const [matchTarget, setMatchTarget] = useState<string | null>(null);
  const [matchSerial, setMatchSerial] = useState("");

  async function reload() {
    const [s, si, ei, inv, notifs] = await Promise.all([
      db.studies.toArray(),
      db.sites.toArray(),
      db.expected_invoices.toArray(),
      db.invoices.toArray(),
      db.cra_notifications.toArray(),
    ]);
    setStudies(s);
    setSites(si);
    setExpected(ei.sort((a, b) => b.created_at - a.created_at));
    setInvoices(inv);
    setNotifications(notifs.sort((a, b) => b.created_at - a.created_at));
  }

  useEffect(() => {
    reload();
  }, []);

  async function markNotifRead(id: string) {
    await db.cra_notifications.update(id, { is_read: true });
    await reload();
  }

  async function markAllRead() {
    const unread = notifications.filter((n) => !n.is_read);
    await Promise.all(
      unread.map((n) => db.cra_notifications.update(n.id, { is_read: true })),
    );
    await reload();
  }

  async function updateStatus(id: string, status: ExpectedInvoice["status"]) {
    if (!auth.user) return;
    await db.expected_invoices.update(id, {
      status,
      updated_at: Date.now(),
    });
    await logAudit(
      { id: auth.user.id, email: auth.user.email },
      "update",
      "expected_invoice",
      id,
      { status },
    );
    await reload();
    toast.success("Status updated.");
  }

  async function matchInvoice(expectedId: string) {
    if (!auth.user || !matchSerial) return;
    const inv = invoices.find((i) => i.serial === matchSerial);
    if (!inv) {
      toast.error("Invoice serial not found.");
      return;
    }
    const matching = {
      id: randomId(),
      expected_invoice_id: expectedId,
      actual_invoice_serial: matchSerial,
      matched_at: Date.now(),
      matched_by: auth.user.id,
    };
    await db.invoice_matching.add(matching);
    await db.expected_invoices.update(expectedId, {
      matched_invoice_serial: matchSerial,
      status: "Invoice Received",
      updated_at: Date.now(),
    });
    await logAudit(
      { id: auth.user.id, email: auth.user.email },
      "match",
      "invoice_matching",
      matching.id,
      { expected_invoice_id: expectedId, actual_invoice_serial: matchSerial },
    );
    setMatchTarget(null);
    setMatchSerial("");
    await reload();
    toast.success("Invoice matched successfully.");
  }

  const sitesForFilter =
    filterStudy === ALL ? sites : sites.filter((s) => s.study_code === filterStudy);

  const filtered = useMemo(() => {
    return expected.filter((e) => {
      if (tab !== "all" && e.status !== tab) return false;
      if (filterStudy !== ALL && e.study_code !== filterStudy) return false;
      if (filterSite !== ALL && e.site_code !== filterSite) return false;
      if (q) {
        const s = q.toLowerCase();
        if (
          !e.visit_name.toLowerCase().includes(s) &&
          !e.expected_payee.toLowerCase().includes(s)
        )
          return false;
      }
      return true;
    });
  }, [expected, tab, filterStudy, filterSite, q]);

  const studyMap = Object.fromEntries(studies.map((s) => [s.code, s.name]));
  const siteMap = Object.fromEntries(sites.map((s) => [s.code, s.name]));

  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const tabCounts = {
    all: expected.length,
    Expected: expected.filter((e) => e.status === "Expected").length,
    "Invoice Received": expected.filter((e) => e.status === "Invoice Received").length,
    "Invoice Pending": expected.filter((e) => e.status === "Invoice Pending").length,
    "Payment Cleared": expected.filter((e) => e.status === "Payment Cleared").length,
  };

  const totalExpected = filtered.reduce((s, e) => s + e.expected_amount, 0);

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-5">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Expected Invoices
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Auto-generated from CRA visit completions.
          </p>
        </div>
        {unreadCount > 0 && (
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1.5 text-sm text-orange-700 bg-orange-50 border border-orange-200 px-3 py-1.5 rounded-full">
              <Bell className="w-4 h-4" />
              {unreadCount} new notification{unreadCount > 1 ? "s" : ""}
            </span>
            <Button variant="outline" size="sm" onClick={markAllRead}>
              Mark all read
            </Button>
          </div>
        )}
      </div>

      {/* Notifications panel */}
      {notifications.filter((n) => !n.is_read).length > 0 && (
        <div className="bg-orange-50 border border-orange-200 rounded-lg p-4 space-y-2">
          <div className="text-xs font-medium text-orange-800 uppercase tracking-wider mb-2">
            Unread Notifications
          </div>
          {notifications
            .filter((n) => !n.is_read)
            .slice(0, 5)
            .map((n) => (
              <div
                key={n.id}
                className="flex items-start justify-between bg-white border border-orange-100 rounded p-3 text-sm"
              >
                <div>
                  <div className="font-medium text-xs">
                    {n.study_code} / {n.site_code} — {n.visit_name}
                  </div>
                  <div className="text-muted-foreground text-xs mt-0.5">
                    {n.message}
                  </div>
                  <div className="text-[11px] text-muted-foreground mt-1">
                    {format(new Date(n.created_at), "dd-MMM-yyyy HH:mm")}
                  </div>
                </div>
                <button
                  onClick={() => markNotifRead(n.id)}
                  className="text-xs text-orange-700 hover:underline ml-4 shrink-0"
                >
                  Dismiss
                </button>
              </div>
            ))}
        </div>
      )}

      {/* Tabs */}
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="all">All ({tabCounts.all})</TabsTrigger>
          <TabsTrigger value="Expected">
            Expected ({tabCounts.Expected})
          </TabsTrigger>
          <TabsTrigger value="Invoice Pending">
            Pending ({tabCounts["Invoice Pending"]})
          </TabsTrigger>
          <TabsTrigger value="Invoice Received">
            Received ({tabCounts["Invoice Received"]})
          </TabsTrigger>
          <TabsTrigger value="Payment Cleared">
            Cleared ({tabCounts["Payment Cleared"]})
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {/* Filters */}
      <div className="flex gap-3 flex-wrap">
        <div className="space-y-1">
          <Label className="text-xs">Search</Label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-8 w-48"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Visit / Payee"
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
            <SelectTrigger className="w-44">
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
            <SelectTrigger className="w-44">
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

      {/* Summary */}
      <div className="text-sm text-muted-foreground">
        {filtered.length} records · Total expected:{" "}
        <span className="font-semibold text-foreground">
          ₹{totalExpected.toLocaleString()}
        </span>
      </div>

      {/* Table */}
      <div className="bg-card border border-border rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs uppercase text-muted-foreground bg-muted/40">
              <tr>
                {[
                  "Study",
                  "Site",
                  "Visit",
                  "Expected Payee",
                  "Invoice Type",
                  "Expected Amount",
                  "Expected Date",
                  "Status",
                  "Matched Invoice",
                  "Actions",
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
                    colSpan={10}
                    className="text-center text-muted-foreground py-10"
                  >
                    No expected invoices found.
                  </td>
                </tr>
              ) : (
                filtered.map((e) => (
                  <tr
                    key={e.id}
                    className="border-t border-border hover:bg-muted/30"
                  >
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      {e.study_code} {studyMap[e.study_code]}
                    </td>
                    <td className="px-4 py-2.5 max-w-[130px] truncate">
                      {e.site_code} {siteMap[e.site_code]}
                    </td>
                    <td className="px-4 py-2.5 font-medium">{e.visit_name}</td>
                    <td className="px-4 py-2.5">{e.expected_payee}</td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      {e.expected_invoice_type}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums font-medium">
                      {e.expected_amount > 0
                        ? `₹${e.expected_amount.toLocaleString()}`
                        : "—"}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      {format(new Date(e.expected_date), "dd-MMM-yyyy")}
                    </td>
                    <td className="px-4 py-2.5">
                      {canEdit ? (
                        <Select
                          value={e.status}
                          onValueChange={(v) =>
                            updateStatus(
                              e.id,
                              v as ExpectedInvoice["status"],
                            )
                          }
                        >
                          <SelectTrigger className="h-7 text-xs w-36">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {(
                              [
                                "Expected",
                                "Invoice Received",
                                "Invoice Pending",
                                "Payment Cleared",
                              ] as ExpectedInvoice["status"][]
                            ).map((s) => (
                              <SelectItem key={s} value={s}>
                                {s}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        <Badge
                          variant="outline"
                          className={STATUS_COLORS[e.status]}
                        >
                          {e.status}
                        </Badge>
                      )}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs">
                      {e.matched_invoice_serial ?? (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      {canEdit && !e.matched_invoice_serial && (
                        <>
                          {matchTarget === e.id ? (
                            <div className="flex items-center gap-1">
                              <Input
                                className="h-7 text-xs w-28"
                                placeholder="Invoice serial"
                                value={matchSerial}
                                onChange={(ev) =>
                                  setMatchSerial(ev.target.value)
                                }
                              />
                              <Button
                                size="sm"
                                className="h-7 text-xs"
                                onClick={() => matchInvoice(e.id)}
                              >
                                Link
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 text-xs"
                                onClick={() => {
                                  setMatchTarget(null);
                                  setMatchSerial("");
                                }}
                              >
                                ✕
                              </Button>
                            </div>
                          ) : (
                            <button
                              onClick={() => setMatchTarget(e.id)}
                              className="flex items-center gap-1 text-xs text-primary hover:underline"
                            >
                              <Link2 className="w-3.5 h-3.5" /> Match Invoice
                            </button>
                          )}
                        </>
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
