import type { MetadataRoute } from "next";
import { appOrigin } from "@/lib/origin";

export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/t/", disallow: ["/app", "/api", "/oauth", "/mcp", "/login"] },
    sitemap: `${appOrigin()}/sitemap.xml`,
  };
}
