import { protectedResourceMetadata } from "@/server/oauth/metadata";

export const dynamic = "force-dynamic";

export function GET(): Response {
  return Response.json(protectedResourceMetadata(), { headers: { "cache-control": "public, max-age=300" } });
}
