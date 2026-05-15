import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { db, type Role, type User } from "@/lib/db";
import { useAuth, logAudit } from "@/lib/auth";
import { hashPassword, randomId, randomSalt } from "@/lib/crypto";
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
import { Trash2 } from "lucide-react";
import { format } from "date-fns";

export const Route = createFileRoute("/_authenticated/admin/users")({
  head: () => ({ meta: [{ title: "Users — CIRD Admin" }] }),
  component: UsersAdmin,
});

function UsersAdmin() {
  const auth = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("viewer");

  async function refresh() {
    setUsers(await db.users.toArray());
  }
  useEffect(() => { refresh(); }, []);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!auth.user) return;
    if (password.length < 8) return toast.error("Password must be at least 8 characters");
    const exists = await db.users.where("email").equals(email.toLowerCase()).first();
    if (exists) return toast.error("Email already exists");
    const salt = randomSalt();
    const hash = await hashPassword(password, salt);
    const u: User = {
      id: randomId(),
      email: email.toLowerCase(),
      name,
      password_hash: hash,
      salt,
      role,
      created_at: Date.now(),
    };
    await db.users.add(u);
    await logAudit(auth.user, "create", "user", u.id, { role });
    toast.success("User created");
    setName(""); setEmail(""); setPassword(""); setRole("viewer");
    refresh();
  }

  async function del(u: User) {
    if (!auth.user) return;
    if (u.id === auth.user.id) return toast.error("You cannot delete yourself");
    if (!confirm(`Delete user ${u.email}?`)) return;
    await db.users.delete(u.id);
    await logAudit(auth.user, "delete", "user", u.id);
    refresh();
  }

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <h1 className="text-2xl font-semibold tracking-tight">Users</h1>
      <p className="text-sm text-muted-foreground mt-1">Manage local accounts and roles.</p>

      <form onSubmit={add} className="bg-card border border-border rounded-lg p-5 mt-5 grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
        <div className="space-y-1.5"><Label>Name</Label><Input required value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div className="space-y-1.5"><Label>Email</Label><Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        <div className="space-y-1.5"><Label>Password</Label><Input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} /></div>
        <div className="space-y-1.5">
          <Label>Role</Label>
          <Select value={role} onValueChange={(v) => setRole(v as Role)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="admin">Admin</SelectItem>
              <SelectItem value="finance">Finance Team</SelectItem>
              <SelectItem value="viewer">Viewer</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <Button type="submit">Add user</Button>
      </form>

      <div className="bg-card border border-border rounded-lg mt-5 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="text-xs uppercase text-muted-foreground bg-muted/40">
            <tr><th className="text-left px-5 py-2">Name</th><th className="text-left px-5 py-2">Email</th><th className="text-left px-5 py-2">Role</th><th className="text-left px-5 py-2">Created</th><th></th></tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-t border-border">
                <td className="px-5 py-2.5">{u.name}</td>
                <td className="px-5 py-2.5">{u.email}</td>
                <td className="px-5 py-2.5"><span className="text-xs uppercase tracking-wider px-1.5 py-0.5 rounded bg-secondary">{u.role}</span></td>
                <td className="px-5 py-2.5 text-xs text-muted-foreground">{format(new Date(u.created_at), "dd-MMM-yyyy")}</td>
                <td className="px-5 py-2.5 text-right">
                  <button onClick={() => del(u)} className="text-destructive hover:bg-destructive/10 p-1 rounded"><Trash2 className="w-4 h-4" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}