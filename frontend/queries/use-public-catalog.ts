"use client";

import { useQuery } from "@tanstack/react-query";
import { listPublicCatalog, searchPublicCatalog } from "@/lib/catalog-client";

export const PUBLIC_CATALOG_QUERY_KEY = ["public", "catalog"] as const;

export function usePublicCatalogQuery() {
  return useQuery({
    queryKey: PUBLIC_CATALOG_QUERY_KEY,
    queryFn: listPublicCatalog,
    staleTime: 15_000,
    refetchInterval: 30_000,
  });
}

export function usePublicCatalogSearchQuery(query: string) {
  const trimmed = query.trim();
  return useQuery({
    queryKey: ["public", "catalog", "search", trimmed],
    queryFn: () => searchPublicCatalog(trimmed),
    enabled: trimmed.length > 0,
    staleTime: 10_000,
  });
}
