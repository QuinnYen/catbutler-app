import {
  collection,
  deleteDoc,
  doc,
  getDocsFromCache,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type CollectionReference,
  type Firestore,
  type Unsubscribe,
} from "firebase/firestore";
import { listConverter, todoConverter } from "@/lib/converters";
import type {
  ListDoc,
  ListInput,
  Todo,
  TodoDoc,
  TodoInput,
  TodoList,
} from "@/schemas/todo";

/** Firestore 單一 batch 上限為 500 筆，這裡留餘裕。 */
const BATCH_SIZE = 400;

function todosCol(db: Firestore, uid: string): CollectionReference<TodoDoc> {
  return collection(db, "users", uid, "todos").withConverter(todoConverter);
}

function listsCol(db: Firestore, uid: string): CollectionReference<ListDoc> {
  return collection(db, "users", uid, "lists").withConverter(listConverter);
}

export function subscribeTodos(
  db: Firestore,
  uid: string,
  onData: (todos: Todo[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    todosCol(db, uid),
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    onError,
  );
}

export function subscribeLists(
  db: Firestore,
  uid: string,
  onData: (lists: TodoList[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    listsCol(db, uid),
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    onError,
  );
}

/**
 * 以下寫入函式都是樂觀的：Firestore 在本機立即套用並通知監聽者，
 * 回傳的 Promise 在伺服器確認後才完成（被拒絕時本機會自動回復並 reject）。
 * 呼叫端不必等它，只需 catch 來提示失敗。
 */
export function createTodo(db: Firestore, uid: string, input: TodoInput): Promise<void> {
  return setDoc(doc(todosCol(db, uid)), {
    ...input,
    done: false,
    doneAt: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export function updateTodo(
  db: Firestore,
  uid: string,
  id: string,
  input: TodoInput,
): Promise<void> {
  return updateDoc(doc(db, "users", uid, "todos", id), {
    ...input,
    updatedAt: serverTimestamp(),
  });
}

export function setTodoDone(
  db: Firestore,
  uid: string,
  id: string,
  done: boolean,
): Promise<void> {
  return updateDoc(doc(db, "users", uid, "todos", id), {
    done,
    doneAt: done ? serverTimestamp() : null,
    updatedAt: serverTimestamp(),
  });
}

export function deleteTodo(db: Firestore, uid: string, id: string): Promise<void> {
  return deleteDoc(doc(db, "users", uid, "todos", id));
}

/** 刪除全部已完成的待辦。待辦集合有常駐監聽，所以直接查本機快取，不必再問伺服器。 */
export async function clearDoneTodos(db: Firestore, uid: string): Promise<void> {
  const snap = await getDocsFromCache(query(todosCol(db, uid), where("done", "==", true)));
  const commits: Promise<void>[] = [];
  for (let i = 0; i < snap.docs.length; i += BATCH_SIZE) {
    const batch = writeBatch(db);
    for (const d of snap.docs.slice(i, i + BATCH_SIZE)) batch.delete(d.ref);
    commits.push(batch.commit());
  }
  await Promise.all(commits);
}

/** 新清單的 id 在本機就產生，所以可以立刻回傳；`written` 在伺服器確認後完成。 */
export function createList(
  db: Firestore,
  uid: string,
  input: ListInput,
): { id: string; written: Promise<void> } {
  const ref = doc(listsCol(db, uid));
  const written = setDoc(ref, {
    ...input,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return { id: ref.id, written };
}

export function renameList(
  db: Firestore,
  uid: string,
  id: string,
  input: ListInput,
): Promise<void> {
  return updateDoc(doc(db, "users", uid, "lists", id), {
    ...input,
    updatedAt: serverTimestamp(),
  });
}

/** 刪除清單：其待辦先移回收件匣（listId 設為 null），最後才刪清單文件。 */
export async function deleteList(db: Firestore, uid: string, id: string): Promise<void> {
  const snap = await getDocsFromCache(query(todosCol(db, uid), where("listId", "==", id)));
  const commits: Promise<void>[] = [];
  for (let i = 0; i < snap.docs.length; i += BATCH_SIZE) {
    const batch = writeBatch(db);
    for (const d of snap.docs.slice(i, i + BATCH_SIZE)) {
      batch.update(d.ref, { listId: null, updatedAt: serverTimestamp() });
    }
    commits.push(batch.commit());
  }
  commits.push(deleteDoc(doc(db, "users", uid, "lists", id)));
  await Promise.all(commits);
}
