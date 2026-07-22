import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Session } from "@supabase/supabase-js";

export function useSession() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }: any) => {
      setSession(data.session);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e: any, s: any) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);
  return { session, loading, user: session?.user ?? null };
}

export function useIsAdmin(userId: string | undefined) {
  return useQuery({
    queryKey: ["is-admin", userId],
    enabled: !!userId,
    staleTime: Infinity,
    gcTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,

    queryFn: async () => {
      if (!userId) return false;
      const { data, error } = await (supabase as any)
        .from("user_roles")
        .select("role")
        .eq("user_id", userId)
        .eq("role", "admin")
        .maybeSingle();
      if (error) return false;
      return !!data;
    },
  });
}

export function useProfile(userId: string | undefined) {
  return useQuery({
    queryKey: ["profile", userId],
    enabled: !!userId,
    // Keep the profile (roles + module_permissions) cached for the whole session
    // so a background refetch can never briefly "remove" a user's granted access.
    staleTime: Infinity,
    gcTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,

    queryFn: async () => {
      if (!userId) return null;
      const { data } = await (supabase as any)
        .from("profiles")
        .select("id,email,full_name,assigned_org,assigned_orgs,module_permissions")
        .eq("id", userId)
        .maybeSingle();
      return data as {
        id: string; email: string; full_name: string | null;
        assigned_org: "sanstha" | "pharmacy" | "school" | null;
        assigned_orgs: ("sanstha" | "pharmacy" | "school")[] | null;
        module_permissions: Record<string, string[]> | null;
      } | null;
    },
  });
}

