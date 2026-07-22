import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { logAudit } from "@/lib/audit";
import { toast } from "sonner";

const IDLE_MS = 20 * 60 * 1000; // 20 minutes
const STORAGE_KEY = "aems.last_activity";
const ACTIVITY_EVENTS = ["mousemove", "mousedown", "keydown", "touchstart", "scroll", "click", "wheel", "visibilitychange"] as const;

/**
 * Auto-logout after 20 minutes of user inactivity.
 * Synced across tabs via localStorage.
 */
export function useIdleLogout(onLogout: () => void) {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;

    const now = () => Date.now();
    const readLast = (): number => {
      try { return Number(localStorage.getItem(STORAGE_KEY)) || now(); } catch { return now(); }
    };
    const writeLast = (t: number) => {
      try { localStorage.setItem(STORAGE_KEY, String(t)); } catch {}
    };

    const doLogout = async () => {
      try { await logAudit("logout", null, { reason: "idle_timeout" }); } catch {}
      try { await supabase.auth.signOut(); } catch {}
      try { localStorage.removeItem(STORAGE_KEY); } catch {}
      toast.info("You have been signed out due to 20 minutes of inactivity.");
      onLogout();
    };

    const schedule = () => {
      if (timer) clearTimeout(timer);
      const last = readLast();
      const remaining = last + IDLE_MS - now();
      if (remaining <= 0) { void doLogout(); return; }
      timer = setTimeout(() => {
        // Re-check in case another tab reset activity
        const last2 = readLast();
        const remaining2 = last2 + IDLE_MS - now();
        if (remaining2 <= 0) void doLogout();
        else schedule();
      }, remaining + 250);
    };

    const bump = () => {
      writeLast(now());
      schedule();
    };

    // Initialise
    if (!localStorage.getItem(STORAGE_KEY)) writeLast(now());
    schedule();

    ACTIVITY_EVENTS.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    const onStorage = (e: StorageEvent) => { if (e.key === STORAGE_KEY) schedule(); };
    window.addEventListener("storage", onStorage);

    return () => {
      if (timer) clearTimeout(timer);
      ACTIVITY_EVENTS.forEach((e) => window.removeEventListener(e, bump));
      window.removeEventListener("storage", onStorage);
    };
  }, [onLogout]);
}
