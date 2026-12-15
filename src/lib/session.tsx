import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, getMode, setMode } from "./api";
import { enterDemo } from "./api.demo";
import type { AppNotification, Profile, Role } from "./types";
import { onAuthStateChanged } from "firebase/auth";
import { auth, isConfigured } from "./firebase";
import { registerPush, unregisterPush } from "./push";

interface Session {
  profile: Profile | null;
  ready: boolean;
  demo: boolean;
  unread: number;
  toast: string | null;
  showToast: (msg: string) => void;
  refreshUnread: () => void;
  startDemo: (role: Role) => void;
  reloadProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [ready, setReady] = useState(false);
  const [unread, setUnread] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((t) => (t === msg ? null : t)), 3200);
  }, []);

  const reloadProfile = useCallback(async () => {
    try {
      setProfile(await api.currentProfile());
    } catch {
      setProfile(null);
    } finally {
      setReady(true);
    }
  }, []);

  const refreshUnread = useCallback(async () => {
    if (!profile) return setUnread(0);
    const list = await api.notifications().catch(() => [] as AppNotification[]);
    setUnread(list.filter((n) => !n.read_at).length);
  }, [profile]);

  useEffect(() => {
    if (getMode() === "demo" || !isConfigured) { setReady(true); return; }
    // Fires once on start-up with the restored session, then on every sign-in or sign-out
    return onAuthStateChanged(auth, () => { if (getMode() === "live") reloadProfile(); });
  }, [reloadProfile]);

  // Unread count + realtime push into a toast
  useEffect(() => {
    if (!profile) return;
    if (getMode() === "live") registerPush(profile.id).catch(() => {});
    refreshUnread();
    return api.subscribe(profile.id, (n) => {
      setUnread((u) => u + 1);
      showToast(n.title);
    });
  }, [profile, refreshUnread, showToast]);

  const startDemo = (role: Role) => {
    setMode("demo");
    setProfile(enterDemo(role));
    setReady(true);
    window.location.hash = "#/";
  };

  const signOut = async () => {
    if (getMode() === "live") await unregisterPush(profile?.id ?? null);
    await api.signOut();
    setProfile(null);
    if (isConfigured) setMode("live");
    window.location.hash = "#/";
  };

  return (
    <Ctx.Provider value={{ profile, ready, demo: getMode() === "demo", unread, toast, showToast, refreshUnread, startDemo, reloadProfile, signOut }}>
      {children}
    </Ctx.Provider>
  );
}

export function useSession() {
  const s = useContext(Ctx);
  if (!s) throw new Error("SessionProvider missing");
  return s;
}
