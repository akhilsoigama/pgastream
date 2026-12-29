import { z } from "zod";

export const createContentSchema = z.object({
  title: z.string().trim().min(2, "Title must be at least 2 characters").max(120, "Title is too long"),
  type: z.enum(["movie", "series", "live"]),
  plan: z.enum(["FREE", "VIP", "PREMIUM"]),
  rail: z.enum(["billboard", "top-picks", "new-on-pgastream"]),
  poster: z.string().trim().min(1, "Poster path or URL is required"),
  tag: z.string().trim().min(1, "Badge tag is required").max(40, "Tag is too long"),
  top10: z.boolean(),
});

export type CreateContentFormValues = z.infer<typeof createContentSchema>;
