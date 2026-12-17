import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

type Row = { id: string; name: string; created_at?: string };

/**
 * Org-scoped master list (departments / categories / suppliers) with a long
 * staleTime so switching pages or reopening a dialog is instant — the data
 * changes rarely and is refetched only after 5 minutes or on explicit refresh.
 */
export function useMasterNames(table: string, org: string) {
  return useQuery<Row[], Error>({
    queryKey: [table, org],
    queryFn: async () => {
      const { data, error } = await supabase
        .from(table)
        .select("id,name,created_at")
        .eq("org", org)
        .order("name");
      if (error) throw error;
      return (data ?? []) as Row[];
    },
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    enabled: !!org,
  });
}
