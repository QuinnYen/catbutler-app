import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TripView } from "@/components/trip-view";
import { toPublicTrip } from "@/lib/trip-public";
import { item, trip } from "./trip-fixtures";

function render(overrides: Parameters<typeof trip>[0] = {}): string {
  return renderToStaticMarkup(createElement(TripView, { trip: toPublicTrip(trip(overrides), "quinn") }));
}

describe("TripView", () => {
  it("輸出標題、每天的 h2、天數錨點與擁有者", () => {
    const html = render();
    expect(html).toContain("<h1");
    expect(html).toContain("京都三天兩夜");
    expect(html).toContain('href="#day-2"');
    expect(html).toContain('id="day-2"');
    expect(html).toContain("由 @quinn 規劃");
    expect(html).toContain("2027/3/14 – 3/15");
  });

  it("不含祕密與 hidden 項目；費用依 showCosts", () => {
    for (const showCosts of [false, true]) {
      const html = render({ showCosts });
      expect(html).not.toContain("SECRET");
      expect(html).not.toContain("私下碰面");
    }
    expect(render({ showCosts: false })).not.toContain("24,000");
    expect(render({ showCosts: true })).toContain("24,000");
  });

  it("外部連結帶 nofollow ugc；文字一律跳脫", () => {
    const days = [
      { title: "<script>x</script>", note: "", items: [item({ id: "ddddddd1", title: "<b>粗體</b>", mapsUrl: "https://maps.example/x", url: "https://example.com" })] },
    ];
    const html = render({ days });
    expect(html).toContain('rel="noopener noreferrer nofollow ugc"');
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<b>粗體</b>");
    expect(html).toContain("&lt;b&gt;粗體&lt;/b&gt;");
  });
});
