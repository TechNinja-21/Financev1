import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { db, type Invoice, type Site, type Study } from "@/lib/db";
import { Folder, FolderOpen, FileText, ChevronRight, ChevronDown } from "lucide-react";
import { monthName } from "@/lib/serial";

export const Route = createFileRoute("/_authenticated/archive")({
  head: () => ({ meta: [{ title: "Archive — CIRD Invoice Tracker" }] }),
  component: ArchivePage,
});

interface Tree {
  [study: string]: {
    name: string;
    sites: {
      [site: string]: {
        name: string;
        years: {
          [year: string]: {
            months: {
              [month: string]: Invoice[];
            };
          };
        };
      };
    };
  };
}

function ArchivePage() {
  const [studies, setStudies] = useState<Study[]>([]);
  const [sites, setSites] = useState<Site[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);

  useEffect(() => {
    (async () => {
      setStudies(await db.studies.toArray());
      setSites(await db.sites.toArray());
      setInvoices(await db.invoices.toArray());
    })();
  }, []);

  const tree = useMemo<Tree>(() => {
    const studyMap = Object.fromEntries(studies.map((s) => [s.code, s.name]));
    const siteMap = Object.fromEntries(sites.map((s) => [s.code, s.name]));
    const out: Tree = {};
    for (const inv of invoices) {
      const sKey = inv.study_code;
      const siKey = inv.site_code;
      const d = inv.invoice_date ? new Date(inv.invoice_date) : new Date(inv.created_at);
      const y = String(d.getFullYear());
      const m = monthName(d.getMonth());
      out[sKey] ??= { name: studyMap[sKey] || sKey, sites: {} };
      out[sKey].sites[siKey] ??= { name: siteMap[siKey] || siKey, years: {} };
      out[sKey].sites[siKey].years[y] ??= { months: {} };
      out[sKey].sites[siKey].years[y].months[m] ??= [];
      out[sKey].sites[siKey].years[y].months[m].push(inv);
    }
    return out;
  }, [studies, sites, invoices]);

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <h1 className="text-2xl font-semibold tracking-tight">Archive</h1>
      <p className="text-sm text-muted-foreground mt-1">
        Browse invoices in the canonical folder hierarchy.
      </p>
      <div className="bg-card border border-border rounded-lg mt-5 p-3 font-mono text-sm">
        {Object.keys(tree).length === 0 ? (
          <div className="p-6 text-center text-muted-foreground text-sm font-sans">
            Archive is empty.
          </div>
        ) : (
          <Branch label="/Invoices" defaultOpen>
            {Object.entries(tree).map(([code, study]) => (
              <Branch key={code} label={`${code}-${study.name}`}>
                {Object.entries(study.sites).map(([sc, site]) => (
                  <Branch key={sc} label={`${sc}-${shortName(site.name)}`}>
                    {Object.entries(site.years)
                      .sort(([a], [b]) => Number(b) - Number(a))
                      .map(([y, year]) => (
                        <Branch key={y} label={y}>
                          {Object.entries(year.months).map(([m, list]) => (
                            <Branch key={m} label={m}>
                              {list.map((inv) => (
                                <Link
                                  key={inv.serial}
                                  to="/invoices/$serial"
                                  params={{ serial: inv.serial }}
                                  className="flex items-center gap-1.5 pl-6 py-0.5 hover:text-primary"
                                >
                                  <FileText className="w-3.5 h-3.5 text-muted-foreground" />
                                  <span className="text-xs">{inv.serial}.{(inv.file_name.split(".").pop() || "bin").toLowerCase()}</span>
                                </Link>
                              ))}
                            </Branch>
                          ))}
                        </Branch>
                      ))}
                  </Branch>
                ))}
              </Branch>
            ))}
          </Branch>
        )}
      </div>
    </div>
  );
}

function shortName(s: string): string {
  return s.replace(/[^a-zA-Z0-9]+/g, "_").slice(0, 40);
}

function Branch({
  label,
  defaultOpen,
  children,
}: {
  label: string;
  defaultOpen?: boolean;
  children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(!!defaultOpen);
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-1 py-0.5 hover:text-primary"
      >
        {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
        {open ? <FolderOpen className="w-3.5 h-3.5 text-primary" /> : <Folder className="w-3.5 h-3.5 text-muted-foreground" />}
        <span>{label}</span>
      </button>
      {open ? <div className="pl-5 border-l border-dashed border-border ml-1.5">{children}</div> : null}
    </div>
  );
}