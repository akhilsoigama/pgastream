"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createAdminCatalogItem,
  deleteAdminCatalogItem,
  fetchJobProgress,
  listAdminCatalog,
  retryMovieTranscode,
  rotateLiveStreamKey,
  toggleLiveStatus,
} from "@/lib/admin-catalog-client";
import type { CreateContentFormValues } from "@/schemas/catalog.schema";
import type { JobProgressData, StudioContentItem } from "@/types/catalog.types";

export const ADMIN_CATALOG_QUERY_KEY = ["admin", "catalog"] as const;

function hasActiveJobs(items: StudioContentItem[] | undefined): boolean {
  if (!items) return false;
  return items.some(
    (item) =>
      item.status === "PROCESSING" ||
      item.status === "TRANSCODING" ||
      item.status === "UPLOADING" ||
      item.liveState === "STARTING"
  );
}

export function useAdminCatalogQuery(enabled: boolean) {
  return useQuery({
    queryKey: ADMIN_CATALOG_QUERY_KEY,
    queryFn: listAdminCatalog,
    enabled,
    refetchInterval: (query) => (hasActiveJobs(query.state.data) ? 2500 : false),
  });
}

export function useActiveJobProgressQuery(items: StudioContentItem[] | undefined) {
  const activeIds = (items ?? [])
    .filter((i) => i.status === "PROCESSING" || i.status === "TRANSCODING")
    .map((i) => i.id);

  return useQuery({
    queryKey: ["admin", "catalog", "progress", activeIds.join(",")],
    enabled: activeIds.length > 0,
    refetchInterval: 2000,
    queryFn: async (): Promise<Record<string, JobProgressData>> => {
      const entries = await Promise.all(
        activeIds.map(async (id) => {
          try {
            const data = await fetchJobProgress(id);
            return [id, data] as const;
          } catch {
            return null;
          }
        })
      );
      const map: Record<string, JobProgressData> = {};
      for (const entry of entries) {
        if (entry) map[entry[0]] = entry[1];
      }
      return map;
    },
  });
}

export function useCreateCatalogMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: CreateContentFormValues) => createAdminCatalogItem(values),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ADMIN_CATALOG_QUERY_KEY });
    },
  });
}

export function useToggleLiveMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, isLive }: { id: string; isLive: boolean }) => toggleLiveStatus(id, isLive),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ADMIN_CATALOG_QUERY_KEY });
    },
  });
}

export function useRetryTranscodeMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => retryMovieTranscode(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ADMIN_CATALOG_QUERY_KEY });
    },
  });
}

export function useDeleteCatalogMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteAdminCatalogItem(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ADMIN_CATALOG_QUERY_KEY });
    },
  });
}

export function useRotateStreamKeyMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => rotateLiveStreamKey(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ADMIN_CATALOG_QUERY_KEY });
    },
  });
}
