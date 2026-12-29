export const queryKeys = {
  auth: {
    all: ["auth"] as const,
    session: () => [...queryKeys.auth.all, "session"] as const,
  },
  admin: {
    all: ["admin"] as const,
    session: () => [...queryKeys.admin.all, "session"] as const,
    catalog: (filters?: Record<string, string>) =>
      [...queryKeys.admin.all, "catalog", filters ?? {}] as const,
  },
  catalog: {
    all: ["catalog"] as const,
    home: () => [...queryKeys.catalog.all, "home"] as const,
    detail: (slug: string) => [...queryKeys.catalog.all, "detail", slug] as const,
    search: (query: string) => [...queryKeys.catalog.all, "search", query] as const,
  },
} as const;
