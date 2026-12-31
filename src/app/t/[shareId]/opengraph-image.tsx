import { notFound } from "next/navigation";
import { ImageResponse } from "next/og";
import { OG_COLORS, ogText } from "@/lib/trip-seo";
import { readSharedTrip } from "@/server/shares";

/** 預覽圖一天快取一次；連結失效時回 404（社群平台退回純文字預覽）。 */
export const revalidate = 86400;
export const alt = "旅程預覽";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** 向 Google Fonts 取「只含這張圖用到的字」的 Noto Sans TC（幾十 KB）。不帶 User-Agent 會拿到 TTF，satori 才讀得了。 */
async function loadFont(text: string): Promise<ArrayBuffer> {
  const css = await (await fetch(`https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@900&text=${encodeURIComponent(text)}`)).text();
  const url = /src: url\((https:\/\/[^)]+)\)/.exec(css)?.[1];
  if (url === undefined) throw new Error("取不到預覽圖的字型");
  return (await fetch(url)).arrayBuffer();
}

export default async function Image({ params }: { params: Promise<{ shareId: string }> }) {
  const shared = await readSharedTrip((await params).shareId);
  if (shared === null) notFound();
  const text = ogText(shared.trip);
  const font = await loadFont(`${text.title}${text.meta}${text.owner}貓管家 CatButler`);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#e9e4ff", padding: 56, fontFamily: "Noto Sans TC" }}>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            width: "100%",
            background: OG_COLORS[shared.trip.color],
            border: "8px solid #111111",
            borderRadius: 48,
            boxShadow: "16px 16px 0 #111111",
            padding: 56,
            color: "#111111",
          }}
        >
          <div style={{ display: "flex", fontSize: 36 }}>{text.owner}</div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontSize: 72, lineHeight: 1.2 }}>{text.title}</div>
            <div style={{ display: "flex", fontSize: 44, marginTop: 24 }}>{text.meta}</div>
          </div>
          <div style={{ display: "flex", fontSize: 32 }}>貓管家 CatButler</div>
        </div>
      </div>
    ),
    { ...size, fonts: [{ name: "Noto Sans TC", data: font, weight: 900, style: "normal" }] },
  );
}
