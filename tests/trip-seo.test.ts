import { describe, expect, it } from "vitest";
import { toPublicTrip } from "@/lib/trip-public";
import { jsonLdString, ogText, seoDescription, seoRobots, seoTitle, tripJsonLd } from "@/lib/trip-seo";
import { item, trip } from "./trip-fixtures";

const pub = toPublicTrip(trip({ showCosts: true }), "alice");

describe("trip seo", () => {
  it("只有公開的可被收錄，連結分享一律 noindex", () => {
    expect(seoRobots("public")).toEqual({ index: true, follow: true });
    expect(seoRobots("unlisted")).toEqual({ index: false, follow: false });
  });

  it("標題與描述", () => {
    expect(seoTitle(pub)).toBe("京都三天兩夜");
    expect(seoTitle({ ...pub, title: "春日之旅" })).toBe("春日之旅（京都）");
    expect(seoDescription(pub)).toBe("第一次去京都");
    expect(seoDescription({ ...pub, summary: "" })).toContain("2 天");
    expect(seoDescription({ ...pub, summary: "長".repeat(300) })).toHaveLength(160);
  });

  it("結構化資料只含行程名稱，不含費用、地址與隱藏項目", () => {
    const text = JSON.stringify(tripJsonLd(pub, "https://x.test/t/abc"));
    expect(text).toContain("TouristTrip");
    expect(text).toContain("京都駅前飯店");
    for (const secret of ["SECRET", "24000", "私下碰面"]) expect(text).not.toContain(secret);
  });

  it("JSON-LD 內容含 </script> 也不會跳出標籤", () => {
    const pubTrip = toPublicTrip(trip({ days: [{ title: "", note: "", items: [item({ title: "</script><b>x" })] }] }), "a");
    expect(jsonLdString(tripJsonLd(pubTrip, "https://x.test/t/abc"))).not.toContain("</script>");
  });

  it("預覽圖文字只用公開資料，過長的標題截斷", () => {
    expect(ogText(pub)).toEqual({ title: "京都三天兩夜", meta: "京都 · 2 天", owner: "由 @alice 規劃" });
    expect(ogText({ ...pub, title: "長".repeat(80), destination: "", ownerHandle: "" })).toEqual({ title: `${"長".repeat(35)}…`, meta: "2 天", owner: "" });
    expect(JSON.stringify(ogText(pub))).not.toContain("SECRET");
  });
});
