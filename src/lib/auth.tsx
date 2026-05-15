import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { db, ensureSeeded, type Role, type User } from "./db";
import { hashPassword, randomId, randomSalt, verifyPassword } from "./crypto";

export interface AuthState {
  ready: boolean;
  isAuthenticated: boolean;
  user: User | null;
  hasRole: (role: Role) => boolean;
  hasAnyRole: (roles: Role[]) => boolean;
  canEdit: boolean;
  needsSetup: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  createInitialAdmin: (
    email: string,
    name: string,
    password: string,
  ) => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export async function logAudit(
  actor: { id: string; email: string },
  action: string,
  entity: string,
  entity_id: string,
  details: Record<string, unknown> = {},
): Promise<void> {
  await db.audit.add({
    at: Date.now(),
    actor_id: actor.id,
    actor_email: actor.email,
    action,
    entity,
    entity_id,
    details: JSON.stringify(details),
  });
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);

  const refresh = useCallback(async () => {
    await ensureSeeded();
    const userCount = await db.users.count();
    if (userCount === 0) {
      setNeedsSetup(true);
      setUser(null);
      setReady(true);
      return;
    }
    setNeedsSetup(false);
    const session = await db.session.get("current");
    if (session) {
      const u = await db.users.get(session.user_id);
      setUser(u ?? null);
    } else {
      setUser(null);
    }
    setReady(true);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const login = useCallback(async (email: string, password: string) => {
    const u = await db.users.where("email").equals(email.toLowerCase()).first();
    if (!u) throw new Error("Invalid email or password");
    const ok = await verifyPassword(password, u.salt, u.password_hash);
    if (!ok) throw new Error("Invalid email or password");
    await db.session.put({ id: "current", user_id: u.id, created_at: Date.now() });
    await logAudit({ id: u.id, email: u.email }, "login", "user", u.id);
    setUser(u);
  }, []);

  const logout = useCallback(async () => {
    if (user) {
      await logAudit(
        { id: user.id, email: user.email },
        "logout",
        "user",
        user.id,
      );
    }
    await db.session.delete("current");
    setUser(null);
  }, [user]);

  const createInitialAdmin = useCallback(
    async (email: string, name: string, password: string) => {
      const userCount = await db.users.count();
      if (userCount > 0) throw new Error("Setup already complete");
      const salt = randomSalt();
      const hash = await hashPassword(password, salt);
      const newUser: User = {
        id: randomId(),
        email: email.toLowerCase(),
        name,
        password_hash: hash,
        salt,
        role: "admin",
        created_at: Date.now(),
      };
      await db.users.add(newUser);
      await logAudit(
        { id: newUser.id, email: newUser.email },
        "create",
        "user",
        newUser.id,
        { initial_admin: true },
      );
      await db.session.put({
        id: "current",
        user_id: newUser.id,
        created_at: Date.now(),
      });
      setNeedsSetup(false);
      setUser(newUser);
    },
    [],
  );

  const value = useMemo<AuthState>(() => {
    const role = user?.role;
    return {
      ready,
      isAuthenticated: !!user,
      user,
      needsSetup,
      hasRole: (r) => role === r,
      hasAnyRole: (rs) => !!role && rs.includes(role),
      canEdit: role === "admin" || role === "finance",
      login,
      logout,
      createInitialAdmin,
      refresh,
    };
  }, [user, ready, needsSetup, login, logout, createInitialAdmin, refresh]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}