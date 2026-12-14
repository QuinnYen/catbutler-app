import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { readFileSync } from "node:fs";
import {
  Timestamp,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Firestore,
} from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { RESERVED_HANDLES } from "@/schemas/handle";
import { HandleTakenError, claimHandle, ensureUserDoc } from "@/lib/user-store";
import type { AppUser } from "@/schemas/user";

let env: RulesTestEnvironment;

const alice: AppUser = { uid: "alice", displayName: "Alice", email: "a@example.com", photoURL: null };
const bob: AppUser = { uid: "bob", displayName: "Bob", email: "b@example.com", photoURL: null };

function dbOf(uid: string): Firestore {
  return env.authenticatedContext(uid).firestore() as unknown as Firestore;
}

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "catbutler-rules-test",
    firestore: { rules: readFileSync("firestore.rules", "utf8") },
  });
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
});

describe("users", () => {
  it("本人可建立自己的文件（handle 為 null）", async () => {
    await assertSucceeds(ensureUserDoc(dbOf("alice"), alice));
  });

  it("不能替別人建立文件", async () => {
    const db = dbOf("bob");
    await assertFails(
      setDoc(doc(db, "users", "alice"), {
        displayName: null, email: null, photoURL: null, handle: null,
        createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      }),
    );
  });

  it("別人讀不到我的文件，本人讀得到", async () => {
    await ensureUserDoc(dbOf("alice"), alice);
    await assertFails(getDoc(doc(dbOf("bob"), "users", "alice")));
    await assertSucceeds(getDoc(doc(dbOf("alice"), "users", "alice")));
  });

  it("未登入完全不能讀寫", async () => {
    const db = env.unauthenticatedContext().firestore() as unknown as Firestore;
    await assertFails(getDoc(doc(db, "users", "alice")));
  });

  it("建立時不可夾帶多餘欄位或過長字串", async () => {
    const db = dbOf("alice");
    const base = {
      displayName: null, email: null, photoURL: null, handle: null,
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    };
    await assertFails(setDoc(doc(db, "users", "alice"), { ...base, admin: true }));
    await assertFails(setDoc(doc(db, "users", "alice"), { ...base, displayName: "x".repeat(201) }));
  });

  it("不能繞過 handles 直接改 handle", async () => {
    const db = dbOf("alice");
    await ensureUserDoc(db, alice);
    await assertFails(updateDoc(doc(db, "users", "alice"), { handle: "alice", updatedAt: serverTimestamp() }));
  });

  it("不能刪除", async () => {
    const db = dbOf("alice");
    await ensureUserDoc(db, alice);
    const { deleteDoc } = await import("firebase/firestore");
    await assertFails(deleteDoc(doc(db, "users", "alice")));
  });

  it("Google 個人資料變動時可同步", async () => {
    const db = dbOf("alice");
    await ensureUserDoc(db, alice);
    await assertSucceeds(ensureUserDoc(db, { ...alice, displayName: "Alice B" }));
  });
});

describe("handles", () => {
  it("設定 handle 成功，並寫入使用者文件", async () => {
    const db = dbOf("alice");
    await ensureUserDoc(db, alice);
    await assertSucceeds(claimHandle(db, "alice", "alice_1"));
    const snap = await getDoc(doc(db, "users", "alice"));
    expect(snap.data()?.handle).toBe("alice_1");
  });

  it("handle 不可重複", async () => {
    await ensureUserDoc(dbOf("alice"), alice);
    await ensureUserDoc(dbOf("bob"), bob);
    await claimHandle(dbOf("alice"), "alice", "cat_lover");
    await expect(claimHandle(dbOf("bob"), "bob", "cat_lover")).rejects.toBeInstanceOf(HandleTakenError);
  });

  it("繞過交易直接搶別人的 handle 會被規則擋下", async () => {
    await ensureUserDoc(dbOf("alice"), alice);
    await ensureUserDoc(dbOf("bob"), bob);
    await claimHandle(dbOf("alice"), "alice", "cat_lover");
    const db = dbOf("bob");
    await assertFails(
      setDoc(doc(db, "handles", "cat_lover"), {
        uid: "bob", redirectTo: null, expiresAt: null, updatedAt: serverTimestamp(),
      }),
    );
  });

  it("格式不符與保留字都會被規則拒絕", async () => {
    const db = dbOf("alice");
    await ensureUserDoc(db, alice);
    const claim = (h: string) =>
      setDoc(doc(db, "handles", h), {
        uid: "alice", redirectTo: null, expiresAt: null, updatedAt: serverTimestamp(),
      });
    await assertFails(claim("ab"));
    await assertFails(claim("Has-Dash"));
    await assertFails(claim("UPPER_case"));
    for (const reserved of RESERVED_HANDLES) {
      await assertFails(claim(reserved));
    }
  });

  it("更換 handle：舊的變成 30 天導向，新的生效", async () => {
    const db = dbOf("alice");
    await ensureUserDoc(db, alice);
    await claimHandle(db, "alice", "first_name");
    await assertSucceeds(claimHandle(db, "alice", "second_name"));
    const old = await getDoc(doc(db, "handles", "first_name"));
    expect(old.data()?.redirectTo).toBe("second_name");
    expect(old.data()?.expiresAt).toBeInstanceOf(Timestamp);
    const user = await getDoc(doc(db, "users", "alice"));
    expect(user.data()?.handle).toBe("second_name");
  });

  it("導向期內別人搶不到舊 handle，本人可換回", async () => {
    await ensureUserDoc(dbOf("alice"), alice);
    await ensureUserDoc(dbOf("bob"), bob);
    await claimHandle(dbOf("alice"), "alice", "first_name");
    await claimHandle(dbOf("alice"), "alice", "second_name");
    await expect(claimHandle(dbOf("bob"), "bob", "first_name")).rejects.toBeInstanceOf(HandleTakenError);
    await assertSucceeds(claimHandle(dbOf("alice"), "alice", "first_name"));
  });

  it("導向過期後別人可以接手", async () => {
    await ensureUserDoc(dbOf("alice"), alice);
    await ensureUserDoc(dbOf("bob"), bob);
    await env.withSecurityRulesDisabled(async (ctx) => {
      const admin = ctx.firestore() as unknown as Firestore;
      await setDoc(doc(admin, "handles", "old_name"), {
        uid: "alice", redirectTo: "new_name",
        expiresAt: Timestamp.fromMillis(Date.now() - 1000), updatedAt: Timestamp.now(),
      });
    });
    await assertSucceeds(claimHandle(dbOf("bob"), "bob", "old_name"));
  });

  it("不能刪除 handle", async () => {
    const db = dbOf("alice");
    await ensureUserDoc(db, alice);
    await claimHandle(db, "alice", "keep_me");
    const { deleteDoc } = await import("firebase/firestore");
    await assertFails(deleteDoc(doc(db, "handles", "keep_me")));
  });
});

describe("預設拒絕", () => {
  it("未列入規則的集合不能讀寫", async () => {
    const db = dbOf("alice");
    await assertFails(getDoc(doc(db, "oauthClients", "x")));
    await assertFails(setDoc(doc(db, "publicTrips", "x"), { a: 1 }));
    await assertFails(setDoc(doc(db, "users", "alice", "todos", "x"), { a: 1 }));
  });
});
