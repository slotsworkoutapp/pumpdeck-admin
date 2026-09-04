import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';

interface AuthState {
  session: Session | null;
  isAdmin: boolean | null; // null = still checking
  loading: boolean;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthState>({
  session: null,
  isAdmin: null,
  loading: true,
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.auth
      .getSession()
      .then(({ data }) => setSession(data.session))
      .catch((e) => console.error('getSession failed:', e))
      .finally(() => setLoading(false)); // never hang on "Loading…"
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  // Whenever we have a session, ask the server if this user is an admin. The
  // real security is RLS on the content_* tables; this just gates the UI.
  useEffect(() => {
    if (!session) {
      setIsAdmin(null);
      return;
    }
    let cancelled = false;
    // Race the check against a timeout so a stalled request can never leave
    // the gate stuck on "Checking access…" forever.
    const runCheck = () =>
      Promise.race([
        supabase.rpc('is_admin_me'),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('is_admin_me timed out')), 15000)
        ),
      ]);

    (async () => {
      try {
        let result;
        try {
          result = await runCheck();
        } catch {
          // Coming back to a tab that sat closed for hours, the access token is
          // expired. Force the refresh and try once more before treating this
          // as a failure at all.
          if (cancelled) return;
          await supabase.auth.refreshSession().catch(() => {});
          if (cancelled) return;
          result = await runCheck();
        }
        if (cancelled) return;
        const { data, error } = result;
        if (error) throw error;
        setIsAdmin(Boolean(data));
      } catch (e) {
        if (cancelled) return;
        console.error('Admin check failed:', e);
        // ONLY a definitive rejection may sign the user out. `signOut()`
        // discards the refresh token, so doing it on a timeout or a network
        // blip permanently ends a session that was still good — which is why
        // the dashboard kept asking for a fresh magic link every few hours.
        // `getUser()` reports a network failure as `{ user: null, error }`
        // too, so the error has to be inspected rather than ignored.
        try {
          const { data: u, error } = await supabase.auth.getUser();
          const status = (error as { status?: number } | null)?.status;
          const rejected = status === 401 || status === 403;
          if (rejected || (!error && !u?.user)) await supabase.auth.signOut();
        } catch {
          /* network failure — keep the session; the next load retries */
        }
        if (!cancelled) setIsAdmin(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [session]);

  const signOut = async () => {
    await supabase.auth.signOut();
    setIsAdmin(null);
  };

  return (
    <Ctx.Provider value={{ session, isAdmin, loading, signOut }}>
      {children}
    </Ctx.Provider>
  );
}

export const useAuth = () => useContext(Ctx);
