import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { db, type Site, type Study, type Vendor } from "@/lib/db";
import { useAuth, logAudit } from "@/lib/auth";
import { randomId } from "@/lib/crypto";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";

export const Route = createFileRoute("/_authenticated/admin/vendors")({
  head: () => ({ meta: [{ title: "Vendors — CIRD Admin" }] }),
  component: VendorsAdmin,
});

function VendorsAdmin() {
  const auth = useAuth();
  const [studies, setStudies] = useState<Study[]>([]);
  const [sites, setSites] = useState<Site[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [studyCode, setStudyCode] = useState("");
  const [siteCode, setSiteCode] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  // For adding a brand-new site under an existing study
  const [newSiteCode, setNewSiteCode] = useState("");
  const [newSiteName, setNewSiteName] = useState("");

  async function refresh() {
    setStudies(await db.studies.toArray());
    setSites(await db.sites.toArray());
    setVendors(await db.vendors.toArray());
  }
  useEffect(() => { refresh(); }, []);

  const sitesForStudy = studyCode ? sites.filter((s) => s.study_code === studyCode) : [];
  const vendorsForSite = siteCode ? vendors.filter((v) => v.site_code === siteCode) : [];

  async function addSite(e: React.FormEvent) {
    e.preventDefault();
    if (!auth.user) return;
    if (!studyCode) return toast.error("Pick a study first");
    if (!newSiteCode || !newSiteName) return;
    const exists = await db.sites.get(newSiteCode);
    if (exists) return toast.error("Site code already exists");
    await db.sites.add({ code: newSiteCode, name: newSiteName, study_code: studyCode });
    await logAudit(auth.user, "create", "site", newSiteCode);
    setNewSiteCode(""); setNewSiteName("");
    refresh();
  }

  async function addVendor(e: React.FormEvent) {
    e.preventDefault();
    if (!auth.user) return;
    if (!siteCode || !code || !name) return;
    const id = randomId();
    await db.vendors.add({ id, code: code.trim(), name: name.trim(), site_code: siteCode });
    await logAudit(auth.user, "create", "vendor", id, { code, site_code: siteCode });
    setCode(""); setName("");
    refresh();
  }

  async function delVendor(v: Vendor) {
    if (!auth.user) return;
    await db.vendors.delete(v.id);
    await logAudit(auth.user, "delete", "vendor", v.id);
    refresh();
  }

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <h1 className="text-2xl font-semibold tracking-tight">Vendors & Sites</h1>
      <p className="text-sm text-muted-foreground mt-1">Vendors are filtered per site on the invoice form.</p>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-5">
        <div className="space-y-1.5">
          <Label>Study</Label>
          <Select value={studyCode} onValueChange={(v) => { setStudyCode(v); setSiteCode(""); }}>
            <SelectTrigger><SelectValue placeholder="Select study" /></SelectTrigger>
            <SelectContent>{studies.map((s) => <SelectItem key={s.code} value={s.code}>{s.code} — {s.name}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Site</Label>
          <Select value={siteCode} onValueChange={setSiteCode} disabled={!studyCode}>
            <SelectTrigger><SelectValue placeholder={studyCode ? "Select site" : "Pick study first"} /></SelectTrigger>
            <SelectContent>{sitesForStudy.map((s) => <SelectItem key={s.code} value={s.code}>{s.code} — {s.name}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>

      {studyCode ? (
        <form onSubmit={addSite} className="bg-card border border-border rounded-lg p-4 mt-4 grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
          <div className="space-y-1.5"><Label>New site code</Label><Input value={newSiteCode} onChange={(e) => setNewSiteCode(e.target.value)} /></div>
          <div className="space-y-1.5"><Label>New site name</Label><Input value={newSiteName} onChange={(e) => setNewSiteName(e.target.value)} /></div>
          <Button type="submit" variant="outline">Add site</Button>
        </form>
      ) : null}

      {siteCode ? (
        <>
          <form onSubmit={addVendor} className="bg-card border border-border rounded-lg p-4 mt-4 grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
            <div className="space-y-1.5"><Label>Vendor code</Label><Input value={code} onChange={(e) => setCode(e.target.value)} /></div>
            <div className="space-y-1.5"><Label>Vendor name</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
            <Button type="submit">Add vendor</Button>
          </form>

          <div className="bg-card border border-border rounded-lg mt-4 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="text-xs uppercase text-muted-foreground bg-muted/40">
                <tr><th className="text-left px-5 py-2">Code</th><th className="text-left px-5 py-2">Name</th><th></th></tr>
              </thead>
              <tbody>
                {vendorsForSite.length === 0 ? (
                  <tr><td colSpan={3} className="text-center text-muted-foreground py-6">No vendors yet for this site.</td></tr>
                ) : vendorsForSite.map((v) => (
                  <tr key={v.id} className="border-t border-border">
                    <td className="px-5 py-2.5 font-mono text-xs">{v.code}</td>
                    <td className="px-5 py-2.5">{v.name}</td>
                    <td className="px-5 py-2.5 text-right">
                      <button onClick={() => delVendor(v)} className="text-destructive hover:bg-destructive/10 p-1 rounded"><Trash2 className="w-4 h-4" /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </div>
  );
}