import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { safeNext } from "@/lib/safe-next";
import { parseRequestedScopes } from "@/schemas/oauth";
import { redirectUriMatches, validateClientIdUrl } from "@/server/oauth/client";
import { randomToken, sha256Hex, verifyPkce } from "@/server/oauth/crypto";
import { OAuthError } from "@/server/oauth/errors";

beforeEach(() => {
  process.env.OAUTH_ALLOWED_CLIENT_HOSTS = "claude.ai";
});

describe("PKCE", () => {
  const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
  const challenge = createHash("sha256").update(verifier).digest("base64url");

  it("接受正確的 verifier", () => {
    expect(verifyPkce(verifier, challenge)).toBe(true);
  });

  it("拒絕錯誤的 verifier", () => {
    expect(verifyPkce(`${verifier}x`, challenge)).toBe(false);
    expect(verifyPkce(verifier, "short")).toBe(false);
  });
});

describe("token 產生", () => {
  it("隨機且為 base64url，雜湊為 64 字元十六進位", () => {
    const a = randomToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(randomToken()).not.toBe(a);
    expect(sha256Hex(a)).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("redirect_uri 比對", () => {
  const claude = "https://claude.ai/api/mcp/auth_callback";
  const loopback = ["http://localhost/callback", "http://127.0.0.1/callback"];

  it("https 必須完全相同", () => {
    expect(redirectUriMatches(claude, [claude])).toBe(true);
    expect(redirectUriMatches(`${claude}/x`, [claude])).toBe(false);
    expect(redirectUriMatches("https://claude.ai.evil.com/api/mcp/auth_callback", [claude])).toBe(false);
    expect(redirectUriMatches(`${claude}?a=1`, [claude])).toBe(false);
  });

  it("loopback 忽略埠，但主機與路徑要相同", () => {
    expect(redirectUriMatches("http://localhost:3118/callback", loopback)).toBe(true);
    expect(redirectUriMatches("http://127.0.0.1:54321/callback", loopback)).toBe(true);
    expect(redirectUriMatches("http://localhost:3118/other", loopback)).toBe(false);
    expect(redirectUriMatches("http://[::1]:3118/callback", loopback)).toBe(false);
  });

  it("拒絕非 loopback 的 http 與 fragment", () => {
    expect(redirectUriMatches("http://evil.com/callback", ["http://evil.com/callback"])).toBe(false);
    expect(redirectUriMatches(`${claude}#frag`, [claude])).toBe(false);
  });
});

describe("client_id 網址", () => {
  it("接受允許清單內的 https 網址", () => {
    expect(validateClientIdUrl("https://claude.ai/oauth/client.json")).toBe("claude.ai");
  });

  it.each([
    "http://claude.ai/oauth/client.json",
    "https://claude.ai/",
    "https://claude.ai:8443/oauth/client.json",
    "https://user:pw@claude.ai/oauth/client.json",
    "https://evil.example/oauth/client.json",
    "https://169.254.169.254/computeMetadata/v1/",
    "https://claude.ai/oauth/client.json#x",
  ])("拒絕 %s", (url) => {
    expect(() => validateClientIdUrl(url)).toThrow(OAuthError);
  });
});

describe("scope 解析", () => {
  it("只保留支援的 scope，沒給時為全部", () => {
    expect(parseRequestedScopes(undefined)).toEqual(["read", "write"]);
    expect(parseRequestedScopes("read offline_access")).toEqual(["read"]);
    expect(parseRequestedScopes("admin")).toEqual([]);
  });
});

describe("登入後的 next", () => {
  it("只接受授權請求", () => {
    expect(safeNext("/oauth/authorize?client_id=x")).toBe("/oauth/authorize?client_id=x");
    expect(safeNext(null)).toBeNull();
    expect(safeNext("/app")).toBeNull();
    expect(safeNext("https://evil.com/oauth/authorize?x=1")).toBeNull();
    expect(safeNext("//evil.com")).toBeNull();
    expect(safeNext("/oauth/authorize?x=1\\evil")).toBeNull();
  });
});
