import type { Scope } from "@/schemas/oauth";

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const STYLE = `
body{margin:0;min-height:100dvh;display:flex;align-items:center;justify-content:center;background:#fff8e7;color:#111;font:16px/1.6 system-ui,sans-serif;padding:16px;box-sizing:border-box}
main{width:100%;max-width:420px;border:3px solid #111;border-radius:12px;background:#fff;padding:24px;box-shadow:5px 5px 0 #111}
h1{font-size:20px;margin:0 0 12px}
dl{margin:12px 0}dt{font-size:13px;opacity:.7}dd{margin:0 0 8px;font-weight:700;word-break:break-all}
label{display:flex;gap:8px;align-items:flex-start;margin:8px 0;min-height:44px}
input[type=checkbox]{width:22px;height:22px;flex:none;margin-top:2px}
.row{display:flex;gap:12px;margin-top:20px}
button{flex:1;min-height:48px;border:3px solid #111;border-radius:10px;font:inherit;font-weight:700;background:#fff;cursor:pointer;box-shadow:3px 3px 0 #111}
button.primary{background:#ffd54a}
small{display:block;opacity:.7;font-size:13px}
`;

/** 同意頁與錯誤頁共用的外框。CSP 禁止嵌入與外部資源。 */
function page(title: string, body: string): Response {
  const html = `<!DOCTYPE html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(title)}</title><style>${STYLE}</style></head><body><main>${body}</main></body></html>`;
  return new Response(html, {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-frame-options": "DENY",
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
      // 不可用 no-referrer：Chrome 在 no-referrer 下送出同站表單時 Origin 會變成 "null"，POST 的來源檢查就會失敗。
      "referrer-policy": "same-origin",
    },
  });
}

export function errorPage(message: string, status = 400): Response {
  const response = page("無法授權", `<h1>無法完成授權</h1><p>${escapeHtml(message)}</p><p><small>請回到應用程式重新連線。</small></p>`);
  return new Response(response.body, { status, headers: response.headers });
}

const SCOPE_LABELS: Record<Scope, string> = {
  read: "讀取：查看待辦與分類",
  write: "寫入：新增、修改、完成、丟進垃圾桶（永久刪除只能在貓管家內進行）",
};

export interface ConsentView {
  requestId: string;
  clientHost: string;
  redirectHost: string;
  displayName: string | null;
  scopes: Scope[];
}

export function consentPage(view: ConsentView): Response {
  const scopeRows = view.scopes
    .map((scope) => {
      const locked = scope === "read";
      return `<label><input type="checkbox" name="scopes" value="${scope}" checked${locked ? " disabled" : ""}><span>${escapeHtml(SCOPE_LABELS[scope])}</span></label>${locked ? `<input type="hidden" name="scopes" value="${scope}">` : ""}`;
    })
    .join("");
  const body = `<h1>要讓這個應用程式使用貓管家嗎？</h1>
<dl><dt>應用程式</dt><dd>${escapeHtml(view.clientHost)}</dd>
<dt>授權完成後會回到</dt><dd>${escapeHtml(view.redirectHost)}</dd>
<dt>登入身分</dt><dd>${escapeHtml(view.displayName ?? "（未命名）")}</dd></dl>
<form method="post" action="/oauth/authorize">
<input type="hidden" name="request_id" value="${escapeHtml(view.requestId)}">
${scopeRows}
<div class="row"><button type="submit" name="decision" value="deny">拒絕</button><button class="primary" type="submit" name="decision" value="approve">允許</button></div>
</form>`;
  return page("授權貓管家", body);
}
