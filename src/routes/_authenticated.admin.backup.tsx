import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { db } from "@/lib/db";
import { useAuth, logAudit } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { DatabaseBackup, Download, Upload } from "lucide-react";

export const Route = createFileRoute("/_authenticated/admin/backup")({
  head: () => ({ meta: [{ title: "Backup — CIRD Admin" }] }),
  component: BackupPage,
});

function BackupPage() {
  const auth = useAuth();
  const [busy, setBusy] = useState(false);

  async function exportBackup() {
    setBusy(true);
    try {
      const { default: JSZip } = await import("jszip");
      const { saveAs } = await import("file-saver");
      const zip = new JSZip();
      const [studies, sites, vendors, users, invoices, files, audit, counters] = await Promise.all([
        db.studies.toArray(), db.sites.toArray(), db.vendors.toArray(),
        db.users.toArray(), db.invoices.toArray(), db.files.toArray(),
        db.audit.toArray(), db.counters.toArray(),
      ]);
      zip.file("manifest.json", JSON.stringify({
        version: 1, exported_at: Date.now(),
        studies, sites, vendors,
        users: users.map((u) => ({ ...u })), // includes hashes (not plaintext)
        invoices, audit, counters,
        files: files.map((f) => ({ id: f.id, sha256: f.sha256 })),
      }, null, 2));
      const folder = zip.folder("files")!;
      for (const f of files) folder.file(f.id, f.blob);
      const blob = await zip.generateAsync({ type: "blob" });
      const ts = new Date().toISOString().replace(/[:.]/g, "-");
      saveAs(blob, `cird-invoice-backup-${ts}.zip`);
      if (auth.user) await logAudit(auth.user, "export", "backup", "all");
      toast.success("Backup downloaded");
    } catch (e) {
      console.error(e);
      toast.error("Backup failed");
    } finally {
      setBusy(false);
    }
  }

  async function importBackup(file: File) {
    if (!confirm("This will MERGE the backup into your current data. Continue?")) return;
    setBusy(true);
    try {
      const { default: JSZip } = await import("jszip");
      const zip = await JSZip.loadAsync(file);
      const manifestStr = await zip.file("manifest.json")!.async("string");
      const m = JSON.parse(manifestStr);
      await db.transaction("rw", [db.studies, db.sites, db.vendors, db.users, db.invoices, db.files, db.audit, db.counters], async () => {
        if (m.studies) await db.studies.bulkPut(m.studies);
        if (m.sites) await db.sites.bulkPut(m.sites);
        if (m.vendors) await db.vendors.bulkPut(m.vendors);
        if (m.users) await db.users.bulkPut(m.users);
        if (m.invoices) await db.invoices.bulkPut(m.invoices);
        if (m.counters) await db.counters.bulkPut(m.counters);
        if (m.audit) await db.audit.bulkPut(m.audit);
        if (m.files) {
          for (const meta of m.files) {
            const blob = await zip.file(`files/${meta.id}`)?.async("blob");
            if (blob) await db.files.put({ id: meta.id, blob, sha256: meta.sha256 });
          }
        }
      });
      if (auth.user) await logAudit(auth.user, "import", "backup", "all");
      toast.success("Backup restored");
    } catch (e) {
      console.error(e);
      toast.error("Import failed — invalid backup file");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="p-6 max-w-3xl mx-auto">
      <h1 className="text-2xl font-semibold tracking-tight">Backup & Restore</h1>
      <p className="text-sm text-muted-foreground mt-1">
        Export all local data as a ZIP archive, or restore from a previously exported file. Operates entirely on this device.
      </p>

      <div className="bg-card border border-border rounded-lg p-5 mt-5 flex items-center gap-4">
        <div className="w-10 h-10 rounded-md bg-primary/10 text-primary flex items-center justify-center">
          <DatabaseBackup className="w-5 h-5" />
        </div>
        <div className="flex-1">
          <div className="font-medium">Export full backup</div>
          <div className="text-xs text-muted-foreground">Includes invoices, files, users (hashed), audit & vendors.</div>
        </div>
        <Button onClick={exportBackup} disabled={busy}>
          <Download className="w-4 h-4 mr-2" /> Export
        </Button>
      </div>

      <label className="bg-card border border-border rounded-lg p-5 mt-4 flex items-center gap-4 cursor-pointer hover:bg-muted/30">
        <div className="w-10 h-10 rounded-md bg-primary/10 text-primary flex items-center justify-center">
          <Upload className="w-5 h-5" />
        </div>
        <div className="flex-1">
          <div className="font-medium">Import / restore</div>
          <div className="text-xs text-muted-foreground">Merges a backup ZIP into the current device store.</div>
        </div>
        <span className="text-sm text-primary underline">Choose file…</span>
        <input
          type="file"
          accept=".zip"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) importBackup(f);
          }}
        />
      </label>
    </div>
  );
}