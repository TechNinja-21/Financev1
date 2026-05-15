import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { db, type Invoice, type Site, type Study } from "@/lib/db";
import { useAuth, logAudit } from "@/lib/auth";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Download, Trash2, FileText } from "lucide-react";
import { toast } from "sonner";
import { buildArchivePath } from "@/lib/serial";

export const Route = createFileRoute("/_authenticated/invoices/$serial")({
  head: ({ params }) => ({ meta: [{ title: `${params.serial} — CIRD Invoice` }] }),
  component: InvoiceDetail,
});

function InvoiceDetail() {
  const { serial } = Route.useParams();
  const auth = useAuth();
  const navigate = useNavigate();
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [study, setStudy] = useState<Study | null>(null);
  const [site, setSite] = useState<Site | null>(null);
  const [path, setPath] = useState("");

  useEffect(() => {
    (async () => {
      const inv = await db.invoices.get(serial);
      if (!inv) return;
      setInvoice(inv);
      const [s, st] = await Promise.all([
        db.studies.get(inv.study_code),
        db.sites.get(inv.site_code),
      ]);
      setStudy(s ?? null);
      setSite(st ?? null);
      if (s && st) {
        setPath(
          buildArchivePath({
            studyCode: s.code,
            studyName: s.name,
            siteCode: st.code,
            siteName: st.name,
            invoiceDate: inv.invoice_date,
            serial: inv.serial,
            ext: (inv.file_name.split(".").pop() || "bin").toLowerCase(),
          }),
        );
      }
    })();
  }, [serial]);

  if (!invoice) {
    return (
      <div className="p-10 text-center text-sm text-muted-foreground">
        Invoice not found.
      </div>
    );
  }

  async function downloadFile() {
    if (!invoice) return;
    const f = await db.files.get(invoice.file_id);
    if (!f) {
      toast.error("File missing in storage");
      return;
    }
    const url = URL.createObjectURL(f.blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = invoice.file_name;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function remove() {
    if (!invoice || !auth.user) return;
    if (auth.user.role !== "admin") {
      toast.error("Only admins can delete invoices");
      return;
    }
    if (!confirm(`Delete invoice ${invoice.serial}? This cannot be undone.`)) return;
    await db.transaction("rw", [db.invoices, db.files, db.audit], async () => {
      await db.invoices.delete(invoice.serial);
      // Only delete file if no other invoice references it
      const others = await db.invoices.where("file_id").equals(invoice.file_id).count();
      if (others === 0) await db.files.delete(invoice.file_id);
    });
    await logAudit(
      { id: auth.user.id, email: auth.user.email },
      "delete",
      "invoice",
      invoice.serial,
    );
    toast.success("Invoice deleted");
    navigate({ to: "/invoices" });
  }

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <Link to="/invoices" className="inline-flex items-center text-sm text-muted-foreground hover:text-foreground mb-3">
        <ArrowLeft className="w-4 h-4 mr-1" /> Back to invoices
      </Link>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight font-mono">{invoice.serial}</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {study?.code} — {study?.name} · {site?.code} — {site?.name}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={downloadFile}>
            <Download className="w-4 h-4 mr-2" /> Download file
          </Button>
          {auth.user?.role === "admin" ? (
            <Button variant="outline" onClick={remove} className="text-destructive border-destructive/40 hover:bg-destructive/10">
              <Trash2 className="w-4 h-4 mr-2" /> Delete
            </Button>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-6">
        <Detail label="Invoice number" value={invoice.invoice_number} />
        <Detail label="Amount" value={invoice.amount.toLocaleString(undefined, { maximumFractionDigits: 2 })} />
        <Detail label="Payee name" value={invoice.payee_name} />
        <Detail label="Payee type" value={invoice.payee_type} />
        <Detail label="Vendor code" value={invoice.vendor_code || "—"} />
        <Detail label="Invoice date" value={invoice.invoice_date ? format(new Date(invoice.invoice_date), "dd-MMM-yyyy") : "—"} />
        <Detail label="Submitted to CIRD" value={invoice.submitted_to_cird_date ? format(new Date(invoice.submitted_to_cird_date), "dd-MMM-yyyy") : "—"} />
        <Detail label="OCR confidence" value={`${(invoice.ocr_confidence * 100).toFixed(0)}%`} />
      </div>

      <div className="bg-card border border-border rounded-lg p-5 mt-4">
        <div className="text-xs uppercase tracking-wider text-muted-foreground mb-1">Description</div>
        <div className="text-sm whitespace-pre-wrap">{invoice.description || "—"}</div>
      </div>

      <div className="bg-card border border-border rounded-lg p-5 mt-4 flex items-center gap-3">
        <FileText className="w-5 h-5 text-muted-foreground shrink-0" />
        <div className="min-w-0 text-sm">
          <div className="font-medium truncate">{invoice.file_name}</div>
          <div className="text-xs text-muted-foreground">
            {(invoice.file_size / 1024).toFixed(1)} KB · {invoice.mime_type}
          </div>
          <div className="text-xs text-muted-foreground font-mono mt-1 break-all">
            {path}
          </div>
        </div>
      </div>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-card border border-border rounded-lg p-4">
      <div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="text-sm mt-1 break-words">{value}</div>
    </div>
  );
}