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
  collection,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Firestore,
} from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { trip } from "./trip-fixtures";
import { RESERVED_HANDLES } from "@/schemas/handle";
import { HandleTakenError, claimHandle, ensureUserDoc } from "@/lib/user-store";
import {
  createList,
  createTodo,
  deleteList,
  deleteTodo,
  emptyTrash,
  renameList,
  restoreTodo,
  setTodoOrders,
  setTodoDone,
  subscribeTodos,
  trashDoneTodos,
  trashTodo,
  updateTodo,
} from "@/lib/todo-store";
import {
  createDaily,
  deleteDaily,
  emptyDailyTrash,
  restoreDaily,
  setDailyDone,
  setDailyOrders,
  subscribeDailies,
  trashDaily,
  updateDaily,
} from "@/lib/daily-store";
import { DAILY_NOTE_MAX, DAILY_ORDER_MAX, DAILY_TITLE_MAX, dailyLogId, type DailyInput } from "@/schemas/daily-input";
import { createTrip, deleteTrip, emptyTripTrash, restoreTrip, saveTripDays, subscribeTrips, trashTrip, updateTripMeta } from "@/lib/trip-store";
import { TRIP_MAX_DAYS, TRIP_SUMMARY_MAX, TRIP_TITLE_MAX, type TripMeta } from "@/schemas/trip-input";
import type { Todo } from "@/schemas/todo";
import { LIST_NAME_MAX, TODO_NOTE_MAX, TODO_ORDER_MAX, TODO_TITLE_MAX, type TodoInput } from "@/schemas/todo-input";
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

/** 先確認待辦集合已進本機快取（App 裡由常駐監聽保證），清除與刪除清單才查得到。 */
function watchTodos(db: ReturnType<typeof dbOf>, uid: string): Promise<() => void> {
  return new Promise((resolve, reject) => {
    const stop = subscribeTodos(db, uid, () => resolve(stop), reject);
  });
}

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

const baseTodo: TodoInput = {
  title: "買貓砂",
  note: "",
  dueDate: null,
  dueTime: null,
  location: "",
  repeat: null,
  reminders: [],
  listId: null,
  important: false,
};

function rawTodo(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    ...baseTodo,
    done: false,
    doneAt: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

async function todosOf(uid: string): Promise<Array<{ id: string; listId: unknown; done: unknown }>> {
  const snap = await getDocs(collection(dbOf(uid), "users", uid, "todos"));
  return snap.docs.map((d) => ({ id: d.id, listId: d.data().listId, done: d.data().done }));
}

async function purgeAtOf(uid: string): Promise<Array<{ id: string; trashed: boolean }>> {
  const snap = await getDocs(collection(dbOf(uid), "users", uid, "todos"));
  return snap.docs.map((d) => ({ id: d.id, trashed: d.data().purgeAt != null }));
}

describe("todos", () => {
  it("本人可新增、修改、完成、刪除", async () => {
    const db = dbOf("alice");
    await assertSucceeds(createTodo(db, "alice", baseTodo));
    const [todo] = await todosOf("alice");
    if (!todo) throw new Error("沒有建立成功");
    await assertSucceeds(
      updateTodo(db, "alice", todo.id, { ...baseTodo, title: "買貓糧", dueDate: "2026-12-31" }),
    );
    await assertSucceeds(setTodoDone(db, "alice", todo.id, true));
    await assertSucceeds(setTodoDone(db, "alice", todo.id, false));
    await assertSucceeds(deleteTodo(db, "alice", todo.id));
    expect(await todosOf("alice")).toHaveLength(0);
  });

  it("別人讀、寫、改、刪都被拒絕，未登入也不行", async () => {
    await createTodo(dbOf("alice"), "alice", baseTodo);
    const [todo] = await todosOf("alice");
    if (!todo) throw new Error("沒有建立成功");
    const bobDb = dbOf("bob");
    await assertFails(getDocs(collection(bobDb, "users", "alice", "todos")));
    await assertFails(createTodo(bobDb, "alice", baseTodo));
    await assertFails(updateTodo(bobDb, "alice", todo.id, baseTodo));
    await assertFails(deleteTodo(bobDb, "alice", todo.id));
    const anon = env.unauthenticatedContext().firestore() as unknown as Firestore;
    await assertFails(getDocs(collection(anon, "users", "alice", "todos")));
  });

  it("欄位、型別與長度都要檢查", async () => {
    const col = collection(dbOf("alice"), "users", "alice", "todos");
    await assertSucceeds(setDoc(doc(col, "ok"), rawTodo()));
    await assertFails(setDoc(doc(col, "extra"), rawTodo({ admin: true })));
    await assertFails(setDoc(doc(col, "empty"), rawTodo({ title: "" })));
    await assertFails(setDoc(doc(col, "long"), rawTodo({ title: "x".repeat(TODO_TITLE_MAX + 1) })));
    await assertSucceeds(setDoc(doc(col, "max"), rawTodo({ title: "x".repeat(TODO_TITLE_MAX) })));
    await assertFails(setDoc(doc(col, "note"), rawTodo({ note: "x".repeat(TODO_NOTE_MAX + 1) })));
    await assertFails(setDoc(doc(col, "date"), rawTodo({ dueDate: "明天" })));
    await assertFails(setDoc(doc(col, "list"), rawTodo({ listId: "" })));
    await assertFails(setDoc(doc(col, "done"), rawTodo({ done: "yes" })));
  });

  it("時間、地點、重複、提醒的格式與上限", async () => {
    const col = collection(dbOf("alice"), "users", "alice", "todos");
    const repeat = { freq: "week", interval: 2, weekdays: [1, 3], monthMode: "date", end: { type: "count", count: 5 } };
    const reminder = { amount: 15, unit: "minute", at: null };
    await assertSucceeds(
      setDoc(doc(col, "full"), rawTodo({ dueDate: "2026-12-14", dueTime: "14:30", location: "家", repeat, reminders: [reminder] })),
    );
    await assertFails(setDoc(doc(col, "time"), rawTodo({ dueTime: "25:00" })));
    await assertFails(setDoc(doc(col, "loc"), rawTodo({ location: "x".repeat(101) })));
    await assertFails(setDoc(doc(col, "freq"), rawTodo({ repeat: { ...repeat, freq: "hour" } })));
    await assertFails(setDoc(doc(col, "interval"), rawTodo({ repeat: { ...repeat, interval: 0 } })));
    await assertFails(setDoc(doc(col, "rkeys"), rawTodo({ repeat: { ...repeat, extra: 1 } })));
    await assertFails(setDoc(doc(col, "rem"), rawTodo({ reminders: "none" })));
    await assertFails(setDoc(doc(col, "rems"), rawTodo({ reminders: Array.from({ length: 6 }, () => reminder) })));
  });

  it("done 與 doneAt 必須一致", async () => {
    const col = collection(dbOf("alice"), "users", "alice", "todos");
    await assertFails(setDoc(doc(col, "a"), rawTodo({ done: true, doneAt: null })));
    await assertFails(setDoc(doc(col, "b"), rawTodo({ done: false, doneAt: serverTimestamp() })));
    await assertSucceeds(setDoc(doc(col, "c"), rawTodo({ done: true, doneAt: serverTimestamp() })));
  });

  it("createdAt 不可偽造或修改，updatedAt 必須是伺服器時間", async () => {
    const col = collection(dbOf("alice"), "users", "alice", "todos");
    await assertFails(setDoc(doc(col, "a"), rawTodo({ createdAt: Timestamp.fromMillis(0) })));
    await assertFails(setDoc(doc(col, "b"), rawTodo({ updatedAt: Timestamp.fromMillis(0) })));
    await assertSucceeds(setDoc(doc(col, "c"), rawTodo()));
    await assertFails(updateDoc(doc(col, "c"), { createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
  });

  it("訂閱讀得到本機尚未同步的待辦（serverTimestamp 以預估值讀出）", async () => {
    const db = dbOf("alice");
    let write: Promise<void> = Promise.resolve();
    const todos = await new Promise<Todo[]>((resolve, reject) => {
      const unsubscribe = subscribeTodos(
        db,
        "alice",
        (data) => {
          if (data.length === 0) return;
          unsubscribe();
          resolve(data);
        },
        reject,
      );
      write = createTodo(db, "alice", baseTodo);
      write.catch(reject);
    });
    await write; // 等寫入真的完成，避免殘留到下一個測試
    expect(todos[0]?.title).toBe("買貓砂");
    expect(todos[0]?.createdAt.toMillis()).toBeGreaterThan(0);
  });

  it("清除已完成只把已完成的丟進垃圾桶，不是永久刪除", async () => {
    const db = dbOf("alice");
    await createTodo(db, "alice", baseTodo);
    await createTodo(db, "alice", { ...baseTodo, title: "已做完" });
    const todos = await todosOf("alice");
    const first = todos[0];
    if (!first) throw new Error("沒有建立成功");
    await setTodoDone(db, "alice", first.id, true);
    const stop = await watchTodos(db, "alice");
    await trashDoneTodos(db, "alice");
    stop();
    const after = await purgeAtOf("alice");
    expect(after).toHaveLength(2);
    expect(after.filter((t) => t.trashed).map((t) => t.id)).toEqual([first.id]);
  });

  it("丟進垃圾桶、還原、永久刪除", async () => {
    const db = dbOf("alice");
    await createTodo(db, "alice", baseTodo);
    const [todo] = await todosOf("alice");
    if (!todo) throw new Error("沒有建立成功");
    await assertSucceeds(trashTodo(db, "alice", todo.id));
    expect((await purgeAtOf("alice"))[0]?.trashed).toBe(true);
    await assertSucceeds(restoreTodo(db, "alice", todo.id));
    expect((await purgeAtOf("alice"))[0]?.trashed).toBe(false);
    await assertSucceeds(trashTodo(db, "alice", todo.id));
    await assertSucceeds(deleteTodo(db, "alice", todo.id));
    expect(await todosOf("alice")).toHaveLength(0);
  });

  it("別人不能替我丟進垃圾桶或還原", async () => {
    await createTodo(dbOf("alice"), "alice", baseTodo);
    const [todo] = await todosOf("alice");
    if (!todo) throw new Error("沒有建立成功");
    await assertFails(trashTodo(dbOf("bob"), "alice", todo.id));
    await assertFails(restoreTodo(dbOf("bob"), "alice", todo.id));
  });

  it("purgeAt 必須約為現在加 30 天", async () => {
    const col = collection(dbOf("alice"), "users", "alice", "todos");
    const inDays = (days: number) => Timestamp.fromMillis(Date.now() + days * 86_400_000);
    await assertSucceeds(setDoc(doc(col, "ok"), rawTodo({ purgeAt: inDays(30) })));
    await assertFails(setDoc(doc(col, "short"), rawTodo({ purgeAt: inDays(1) })));
    await assertFails(setDoc(doc(col, "long"), rawTodo({ purgeAt: inDays(40) })));
    await assertFails(setDoc(doc(col, "type"), rawTodo({ purgeAt: "someday" })));
  });

  it("order 只能是不超過上限的字串，可批次寫入", async () => {
    const db = dbOf("alice");
    await createTodo(db, "alice", baseTodo);
    await createTodo(db, "alice", { ...baseTodo, title: "第二個" });
    const todos = await todosOf("alice");
    await assertSucceeds(setTodoOrders(db, "alice", todos.map((t, i) => ({ id: t.id, order: String(i + 1).padStart(6, "0") }))));
    const id = todos[0]?.id ?? "";
    await assertFails(updateDoc(doc(db, "users", "alice", "todos", id), { order: "x".repeat(TODO_ORDER_MAX + 1), updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(db, "users", "alice", "todos", id), { order: 5, updatedAt: serverTimestamp() }));
  });

  it("important 只能是布林；沒有 important 的舊文件仍可修改", async () => {
    const db = dbOf("alice");
    await assertSucceeds(setDoc(doc(db, "users", "alice", "todos", "heart"), rawTodo({ important: true })));
    await assertFails(setDoc(doc(db, "users", "alice", "todos", "bad"), rawTodo({ important: "yes" })));
    await assertSucceeds(updateDoc(doc(db, "users", "alice", "todos", "heart"), { important: false, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(db, "users", "alice", "todos", "heart"), { important: 1, updatedAt: serverTimestamp() }));
  });

  it("沒有 order、purgeAt 的舊文件仍可修改與丟進垃圾桶", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const legacy = rawTodo({ createdAt: Timestamp.fromMillis(1000), updatedAt: Timestamp.fromMillis(1000) });
      await setDoc(doc(ctx.firestore(), "users", "alice", "todos", "legacy"), legacy);
    });
    const db = dbOf("alice");
    await assertSucceeds(updateTodo(db, "alice", "legacy", { ...baseTodo, title: "改過" }));
    await assertSucceeds(trashTodo(db, "alice", "legacy"));
  });

  it("清空垃圾桶只永久刪除垃圾桶裡的", async () => {
    const db = dbOf("alice");
    await createTodo(db, "alice", baseTodo);
    await createTodo(db, "alice", { ...baseTodo, title: "要丟" });
    const todos = await todosOf("alice");
    const target = todos[0];
    if (!target) throw new Error("沒有建立成功");
    await trashTodo(db, "alice", target.id);
    const stop = await watchTodos(db, "alice");
    await emptyTrash(db, "alice");
    stop();
    const left = await todosOf("alice");
    expect(left).toHaveLength(1);
    expect(left[0]?.id).not.toBe(target.id);
  });
});

describe("lists", () => {
  it("本人可新增、改名，別人不行", async () => {
    const db = dbOf("alice");
    const { id, written } = createList(db, "alice", { name: "工作" });
    await assertSucceeds(written);
    await assertSucceeds(renameList(db, "alice", id, { name: "家裡" }));
    await assertFails(renameList(dbOf("bob"), "alice", id, { name: "駭" }));
    await assertFails(getDoc(doc(dbOf("bob"), "users", "alice", "lists", id)));
  });

  it("名稱長度與多餘欄位會被拒絕", async () => {
    const col = collection(dbOf("alice"), "users", "alice", "lists");
    const base = { name: "x", createdAt: serverTimestamp(), updatedAt: serverTimestamp() };
    await assertFails(setDoc(doc(col, "a"), { ...base, name: "" }));
    await assertFails(setDoc(doc(col, "b"), { ...base, name: "x".repeat(LIST_NAME_MAX + 1) }));
    await assertFails(setDoc(doc(col, "c"), { ...base, extra: 1 }));
    await assertSucceeds(setDoc(doc(col, "d"), base));
  });

  it("刪除清單時，其待辦移回收件匣、其他清單不受影響", async () => {
    const db = dbOf("alice");
    const created = [createList(db, "alice", { name: "工作" }), createList(db, "alice", { name: "家裡" })];
    await Promise.all(created.map((c) => c.written));
    const work = created[0]?.id ?? "";
    const home = created[1]?.id ?? "";
    await createTodo(db, "alice", { ...baseTodo, title: "A", listId: work });
    await createTodo(db, "alice", { ...baseTodo, title: "B", listId: home });
    const stop = await watchTodos(db, "alice");
    await assertSucceeds(deleteList(db, "alice", work));
    stop();
    const todos = await todosOf("alice");
    expect(todos.map((t) => t.listId).sort()).toEqual([null, home].sort());
    expect((await getDoc(doc(db, "users", "alice", "lists", work))).exists()).toBe(false);
  });
});

const baseDaily: DailyInput = { title: "早晨伸展", note: "", weekdays: [0, 1, 2, 3, 4, 5, 6], startDate: "2026-12-16" };

function rawDaily(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    ...baseDaily,
    order: "",
    purgeAt: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

async function dailyIdsOf(uid: string): Promise<string[]> {
  const snap = await getDocs(collection(dbOf(uid), "users", uid, "dailies"));
  return snap.docs.map((d) => d.id);
}

async function logIdsOf(uid: string): Promise<string[]> {
  const snap = await getDocs(collection(dbOf(uid), "users", uid, "dailyLogs"));
  return snap.docs.map((d) => d.id).sort();
}

describe("dailies", () => {
  it("本人可新增、修改、丟進垃圾桶、還原、永久刪除，別人不行", async () => {
    const db = dbOf("alice");
    await assertSucceeds(createDaily(db, "alice", baseDaily));
    const [id] = await dailyIdsOf("alice");
    if (!id) throw new Error("沒有建立成功");
    await assertSucceeds(updateDaily(db, "alice", id, { ...baseDaily, title: "伸展", weekdays: [1, 3, 5] }));
    await assertSucceeds(trashDaily(db, "alice", id));
    await assertSucceeds(restoreDaily(db, "alice", id));
    await assertFails(trashDaily(dbOf("bob"), "alice", id));
    await assertFails(updateDaily(dbOf("bob"), "alice", id, baseDaily));
    await assertFails(getDoc(doc(dbOf("bob"), "users", "alice", "dailies", id)));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore() as unknown as Firestore, "users", "alice", "dailies", id)));
    await assertSucceeds(deleteDaily(db, "alice", id));
    expect(await dailyIdsOf("alice")).toHaveLength(0);
  });

  it("欄位、型別與長度都要檢查", async () => {
    const col = collection(dbOf("alice"), "users", "alice", "dailies");
    await assertFails(setDoc(doc(col, "a"), rawDaily({ title: "" })));
    await assertFails(setDoc(doc(col, "b"), rawDaily({ title: "x".repeat(DAILY_TITLE_MAX + 1) })));
    await assertFails(setDoc(doc(col, "c"), rawDaily({ note: "x".repeat(DAILY_NOTE_MAX + 1) })));
    await assertFails(setDoc(doc(col, "d"), rawDaily({ weekdays: [] })));
    await assertFails(setDoc(doc(col, "e"), rawDaily({ weekdays: [0, 1, 2, 3, 4, 5, 6, 0] })));
    await assertFails(setDoc(doc(col, "f"), rawDaily({ startDate: "12/16" })));
    await assertFails(setDoc(doc(col, "g"), rawDaily({ order: "x".repeat(DAILY_ORDER_MAX + 1) })));
    await assertFails(setDoc(doc(col, "h"), rawDaily({ purgeAt: "yesterday" })));
    await assertFails(setDoc(doc(col, "i"), rawDaily({ extra: 1 })));
    await assertFails(setDoc(doc(col, "j"), { ...baseDaily, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
    await assertSucceeds(setDoc(doc(col, "k"), rawDaily()));
  });

  it("createdAt 不可偽造或修改，updatedAt 必須是伺服器時間", async () => {
    const col = collection(dbOf("alice"), "users", "alice", "dailies");
    await assertFails(setDoc(doc(col, "a"), rawDaily({ createdAt: Timestamp.fromMillis(0) })));
    await assertFails(setDoc(doc(col, "b"), rawDaily({ updatedAt: Timestamp.fromMillis(0) })));
    await assertSucceeds(setDoc(doc(col, "c"), rawDaily()));
    await assertFails(updateDoc(doc(col, "c"), { createdAt: Timestamp.fromMillis(0), updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(col, "c"), { title: "改" }));
  });

  it("purgeAt 必須約為現在加 30 天；垃圾桶的項目可還原、永久刪除、清空", async () => {
    const db = dbOf("alice");
    const col = collection(db, "users", "alice", "dailies");
    const day = 24 * 60 * 60 * 1000;
    await assertFails(setDoc(doc(col, "a"), rawDaily({ purgeAt: Timestamp.fromMillis(Date.now() + 5 * day) })));
    await assertFails(setDoc(doc(col, "b"), rawDaily({ purgeAt: Timestamp.fromMillis(Date.now() + 60 * day) })));
    await assertSucceeds(setDoc(doc(col, "c"), rawDaily({ purgeAt: Timestamp.fromMillis(Date.now() + 30 * day) })));
    await createDaily(db, "alice", baseDaily);
    const ids = await dailyIdsOf("alice");
    const other = ids.find((id) => id !== "c") ?? "";
    await setDailyDone(db, "alice", "c", "2026-12-16", true);
    await assertSucceeds(restoreDaily(db, "alice", "c"));
    await assertSucceeds(trashDaily(db, "alice", "c"));
    await assertSucceeds(emptyDailyTrash(db, "alice", ["c"]));
    expect(await dailyIdsOf("alice")).toEqual([other]);
    expect(await logIdsOf("alice")).toEqual([]);
  });

  it("手動排序：order 為不超過上限的字串，可批次寫入", async () => {
    const db = dbOf("alice");
    await createDaily(db, "alice", baseDaily);
    await createDaily(db, "alice", { ...baseDaily, title: "喝水" });
    const ids = await dailyIdsOf("alice");
    await assertSucceeds(setDailyOrders(db, "alice", ids.map((id, i) => ({ id, order: String(i + 1).padStart(6, "0") }))));
    await assertFails(setDailyOrders(db, "alice", [{ id: ids[0] ?? "", order: "x".repeat(DAILY_ORDER_MAX + 1) }]));
  });

  it("訂閱讀得到本機尚未同步的項目（serverTimestamp 以預估值讀出）", async () => {
    const db = dbOf("alice");
    const seen = new Promise<string[]>((resolve, reject) => {
      const stop = subscribeDailies(db, "alice", (dailies) => {
        if (dailies.length > 0) {
          stop();
          resolve(dailies.map((d) => d.title));
        }
      }, reject);
    });
    await createDaily(db, "alice", baseDaily);
    expect(await seen).toEqual(["早晨伸展"]);
  });
});

describe("dailyLogs", () => {
  it("打卡與取消打卡；同一天重複打卡仍只有一筆", async () => {
    const db = dbOf("alice");
    await assertSucceeds(setDailyDone(db, "alice", "abc123", "2026-12-16", true));
    await assertSucceeds(setDailyDone(db, "alice", "abc123", "2026-12-16", true));
    await assertSucceeds(setDailyDone(db, "alice", "abc123", "2026-12-15", true));
    expect(await logIdsOf("alice")).toEqual([dailyLogId("abc123", "2026-12-15"), dailyLogId("abc123", "2026-12-16")]);
    await assertSucceeds(setDailyDone(db, "alice", "abc123", "2026-12-16", false));
    expect(await logIdsOf("alice")).toEqual([dailyLogId("abc123", "2026-12-15")]);
  });

  it("文件 id 必須是 dailyId_date，欄位與時間都要檢查", async () => {
    const col = collection(dbOf("alice"), "users", "alice", "dailyLogs");
    const base = { dailyId: "abc123", date: "2026-12-16", doneAt: serverTimestamp() };
    await assertFails(setDoc(doc(col, "wrong-id"), base));
    await assertFails(setDoc(doc(col, "abc123_2026-12-15"), base));
    await assertFails(setDoc(doc(col, "abc123_2026-12-16"), { ...base, extra: 1 }));
    await assertFails(setDoc(doc(col, "abc123_2026-12-16"), { ...base, doneAt: Timestamp.fromMillis(0) }));
    await assertFails(setDoc(doc(col, "abc123_16-12"), { ...base, date: "16-12" }));
    await assertSucceeds(setDoc(doc(col, "abc123_2026-12-16"), base));
  });

  it("別人讀、寫、刪都被拒絕，未登入也不行", async () => {
    await setDailyDone(dbOf("alice"), "alice", "abc123", "2026-12-16", true);
    const id = dailyLogId("abc123", "2026-12-16");
    await assertFails(getDoc(doc(dbOf("bob"), "users", "alice", "dailyLogs", id)));
    await assertFails(setDailyDone(dbOf("bob"), "alice", "abc123", "2026-12-15", true));
    await assertFails(setDailyDone(dbOf("bob"), "alice", "abc123", "2026-12-16", false));
    const anon = env.unauthenticatedContext().firestore() as unknown as Firestore;
    await assertFails(getDocs(collection(anon, "users", "alice", "dailyLogs")));
  });

  it("永久刪除項目時一併刪掉全部打卡，別人的項目不受影響", async () => {
    const db = dbOf("alice");
    await createDaily(db, "alice", baseDaily);
    await createDaily(db, "alice", { ...baseDaily, title: "喝水" });
    const [first, second] = await dailyIdsOf("alice");
    if (!first || !second) throw new Error("沒有建立成功");
    await setDailyDone(db, "alice", first, "2026-12-16", true);
    await setDailyDone(db, "alice", first, "2026-01-02", true);
    await setDailyDone(db, "alice", second, "2026-12-16", true);
    await assertSucceeds(deleteDaily(db, "alice", first));
    expect(await logIdsOf("alice")).toEqual([dailyLogId(second, "2026-12-16")]);
    expect(await dailyIdsOf("alice")).toEqual([second]);
  });
});

describe("預設拒絕", () => {
  it("未列入規則的集合不能讀寫", async () => {
    const db = dbOf("alice");
    await assertFails(getDoc(doc(db, "oauthClients", "x")));
    // OAuth 的授權請求、授權碼與授權紀錄只有伺服器（Admin SDK）能存取。
    for (const name of ["oauthRequests", "oauthCodes", "oauthGrants"]) {
      await assertFails(getDoc(doc(db, name, "x")));
      await assertFails(getDocs(collection(db, name)));
      await assertFails(setDoc(doc(db, name, "x"), { uid: "alice" }));
    }
    // MCP 的操作稽核在使用者底下，但連本人都不能讀寫。
    await assertFails(getDocs(collection(db, "users", "alice", "mcpActivity")));
    await assertFails(setDoc(doc(db, "users", "alice", "mcpActivity", "x"), { tool: "x" }));
    await assertFails(setDoc(doc(db, "publicTrips", "x"), { a: 1 }));
    await assertFails(setDoc(doc(db, "users", "alice", "secrets", "x"), { a: 1 }));
  });
});

const { days: baseDays, ...baseMeta } = trip();

function rawTrip(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    ...baseMeta,
    days: baseDays,
    visibility: "private",
    shareId: null,
    purgeAt: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

async function tripIdsOf(uid: string): Promise<string[]> {
  const snap = await getDocs(collection(dbOf(uid), "users", uid, "trips"));
  return snap.docs.map((d) => d.id);
}

describe("shares", () => {
  it("客戶端一律不能讀寫 shares", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore() as unknown as Firestore, "shares", "x".repeat(22)), { uid: "alice", tripId: "t", visibility: "public" });
    });
    const ref = doc(dbOf("alice"), "shares", "x".repeat(22));
    await assertFails(getDoc(ref));
    await assertFails(setDoc(doc(dbOf("alice"), "shares", "y".repeat(22)), { uid: "alice", tripId: "t", visibility: "public" }));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore() as unknown as Firestore, "shares", "x".repeat(22))));
  });
});

describe("trips", () => {
  it("本人可新增、修改、丟進垃圾桶、還原、永久刪除，別人不行", async () => {
    const db = dbOf("alice");
    const { id, written } = createTrip(db, "alice", trip());
    await assertSucceeds(written);
    const meta: TripMeta = { ...baseMeta, title: "大阪" };
    await assertSucceeds(updateTripMeta(db, "alice", id, meta));
    await assertSucceeds(saveTripDays(db, "alice", id, [...baseDays, { title: "", note: "", items: [] }]));
    await assertSucceeds(trashTrip(db, "alice", id));
    await assertSucceeds(restoreTrip(db, "alice", id));
    await assertFails(trashTrip(dbOf("bob"), "alice", id));
    await assertFails(updateTripMeta(dbOf("bob"), "alice", id, meta));
    await assertFails(getDoc(doc(dbOf("bob"), "users", "alice", "trips", id)));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore() as unknown as Firestore, "users", "alice", "trips", id)));
    await assertSucceeds(deleteTrip(db, "alice", id));
    expect(await tripIdsOf("alice")).toHaveLength(0);
  });

  it("欄位、型別與長度都要檢查", async () => {
    const col = collection(dbOf("alice"), "users", "alice", "trips");
    await assertFails(setDoc(doc(col, "a"), rawTrip({ title: "" })));
    await assertFails(setDoc(doc(col, "b"), rawTrip({ title: "x".repeat(TRIP_TITLE_MAX + 1) })));
    await assertFails(setDoc(doc(col, "c"), rawTrip({ summary: "x".repeat(TRIP_SUMMARY_MAX + 1) })));
    await assertFails(setDoc(doc(col, "d"), rawTrip({ startDate: "3/14" })));
    await assertFails(setDoc(doc(col, "e"), rawTrip({ currency: "twd" })));
    await assertFails(setDoc(doc(col, "f"), rawTrip({ color: "red" })));
    await assertFails(setDoc(doc(col, "g"), rawTrip({ days: [] })));
    await assertFails(setDoc(doc(col, "h"), rawTrip({ days: Array.from({ length: TRIP_MAX_DAYS + 1 }, () => ({ title: "", note: "", items: [] })) })));
    await assertFails(setDoc(doc(col, "i"), rawTrip({ showCosts: "yes" })));
    await assertFails(setDoc(doc(col, "j"), rawTrip({ extra: 1 })));
    await assertFails(setDoc(doc(col, "k"), { ...baseMeta, days: baseDays, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
    await assertSucceeds(setDoc(doc(col, "l"), rawTrip()));
    await assertSucceeds(setDoc(doc(col, "m"), rawTrip({ startDate: null })));
  });

  it("visibility 與 shareId 客戶端不可設定或修改", async () => {
    const col = collection(dbOf("alice"), "users", "alice", "trips");
    await assertFails(setDoc(doc(col, "a"), rawTrip({ visibility: "public" })));
    await assertFails(setDoc(doc(col, "b"), rawTrip({ visibility: "unlisted" })));
    await assertFails(setDoc(doc(col, "c"), rawTrip({ shareId: "x".repeat(22) })));
    await assertSucceeds(setDoc(doc(col, "d"), rawTrip()));
    await assertFails(updateDoc(doc(col, "d"), { visibility: "public", updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(col, "d"), { shareId: "x".repeat(22), updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(col, "d"), { title: "改", updatedAt: serverTimestamp() }));
    // 伺服器端（略過規則）設定後，客戶端仍不能改回去。
    await env.withSecurityRulesDisabled(async (ctx) => {
      const admin = ctx.firestore() as unknown as Firestore;
      await updateDoc(doc(admin, "users", "alice", "trips", "d"), { visibility: "unlisted", shareId: "s".repeat(22) });
    });
    await assertFails(updateDoc(doc(col, "d"), { visibility: "private", shareId: null, updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(col, "d"), { title: "再改", updatedAt: serverTimestamp() }));
  });

  it("createdAt 不可偽造或修改，updatedAt 必須是伺服器時間", async () => {
    const col = collection(dbOf("alice"), "users", "alice", "trips");
    await assertFails(setDoc(doc(col, "a"), rawTrip({ createdAt: Timestamp.fromMillis(0) })));
    await assertFails(setDoc(doc(col, "b"), rawTrip({ updatedAt: Timestamp.fromMillis(0) })));
    await assertSucceeds(setDoc(doc(col, "c"), rawTrip()));
    await assertFails(updateDoc(doc(col, "c"), { createdAt: Timestamp.fromMillis(0), updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(col, "c"), { title: "改" }));
  });

  it("purgeAt 必須約為現在加 30 天；垃圾桶的旅程可還原、永久刪除、清空", async () => {
    const db = dbOf("alice");
    const col = collection(db, "users", "alice", "trips");
    const day = 24 * 60 * 60 * 1000;
    await assertFails(setDoc(doc(col, "a"), rawTrip({ purgeAt: Timestamp.fromMillis(Date.now() + 5 * day) })));
    await assertFails(setDoc(doc(col, "b"), rawTrip({ purgeAt: Timestamp.fromMillis(Date.now() + 60 * day) })));
    await assertSucceeds(setDoc(doc(col, "c"), rawTrip({ purgeAt: Timestamp.fromMillis(Date.now() + 30 * day) })));
    await assertSucceeds(restoreTrip(db, "alice", "c"));
    await assertSucceeds(trashTrip(db, "alice", "c"));
    await assertSucceeds(emptyTripTrash(db, "alice", ["c"]));
    expect(await tripIdsOf("alice")).toEqual([]);
  });

  it("訂閱讀得到本機尚未同步的旅程（serverTimestamp 以預估值讀出）", async () => {
    const db = dbOf("alice");
    const seen = new Promise<string[]>((resolve, reject) => {
      const stop = subscribeTrips(db, "alice", (trips) => {
        if (trips.length > 0) {
          stop();
          resolve(trips.map((t) => t.title));
        }
      }, reject);
    });
    createTrip(db, "alice", trip());
    expect(await seen).toEqual(["京都三天兩夜"]);
  });
});
