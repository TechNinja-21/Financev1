import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { db, type AuditEvent } from "@/lib/db";
import { format } from "date-fns";

export const Route = createFileRoute("/_authenticated/admin/audit")({
  head: () => ({ meta: [{ title: "Audit Trail — CIRD Admin" }] }),
  component: AuditPage,
});

function AuditPage() {
  const [events, setEvents] = useState<AuditEvent[]>([]);
  useEffect(() => {
    (async () => {
      const rows = await db.audit.orderBy("at").reverse().limit(500).toArray();
      setEvents(rows);
    })();
  }, []);
  return (
    <div className="p-6 max-w-6xl mx-auto">
      <h1 className="text-2xl font-semibold tracking-tight">Audit Trail</h1>
      <p className="text-sm text-muted-foreground mt-1">Last 500 events on this device.</p>
      <div className="bg-card border border-border rounded-lg mt-5 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="text-xs uppercase text-muted-foreground bg-muted/40">
            <tr>
              <th className="text-left px-5 py-2">When</th>
              <th className="text-left px-5 py-2">Actor</th>
              <th className="text-left px-5 py-2">Action</th>
              <th className="text-left px-5 py-2">Entity</th>
              <th className="text-left px-5 py-2">ID</th>
              <th className="text-left px-5 py-2">Details</th>
            </tr>
          </thead>
          <tbody>
            {events.length === 0 ? (
              <tr><td colSpan={6} className="text-center text-muted-foreground py-8">No events yet.</td></tr>
            ) : events.map((e) => (
              <tr key={e.id} className="border-t border-border">
                <td className="px-5 py-2 text-xs text-muted-foreground whitespace-nowrap">{format(new Date(e.at), "dd-MMM-yyyy HH:mm:ss")}</td>
                <td className="px-5 py-2 text-xs">{e.actor_email}</td>
                <td className="px-5 py-2"><span className="text-xs uppercase tracking-wider px-1.5 py-0.5 rounded bg-secondary">{e.action}</span></td>
                <td className="px-5 py-2 text-xs">{e.entity}</td>
                <td className="px-5 py-2 text-xs font-mono">{e.entity_id}</td>
                <td className="px-5 py-2 text-xs text-muted-foreground font-mono break-all max-w-md">{e.details}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}