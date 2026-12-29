"use client";

import { useQuery } from "@tanstack/react-query";
import { fetchAdminSession, type AdminSessionResult } from "@/lib/admin-auth-client";
import { queryKeys } from "@/queries/query-keys";

export function useAdminSessionQuery() {
  return useQuery<AdminSessionResult>({
    queryKey: queryKeys.admin.session(),
    queryFn: fetchAdminSession,
    staleTime: 60_000,
    retry: false,
  });
}
