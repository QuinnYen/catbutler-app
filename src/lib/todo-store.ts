import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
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

export async function createTodo(db: Firestore, uid: string, input: TodoInput): Promise<void> {
  await addDoc(todosCol(db, uid), {
    ...input,
    done: false,
    doneAt: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export async function updateTodo(
  db: Firestore,
  uid: string,
  id: string,
  input: TodoInput,
): Promise<void> {
  await updateDoc(doc(db, "users", uid, "todos", id), {
    ...input,
    updatedAt: serverTimestamp(),
  });
}

export async function setTodoDone(
  db: Firestore,
  uid: string,
  id: string,
  done: boolean,
): Promise<void> {
  await updateDoc(doc(db, "users", uid, "todos", id), {
    done,
    doneAt: done ? serverTimestamp() : null,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteTodo(db: Firestore, uid: string, id: string): Promise<void> {
  await deleteDoc(doc(db, "users", uid, "todos", id));
}

/** 刪除全部已完成的待辦，回傳刪除筆數。 */
export async function clearDoneTodos(db: Firestore, uid: string): Promise<number> {
  const snap = await getDocs(query(todosCol(db, uid), where("done", "==", true)));
  for (let i = 0; i < snap.docs.length; i += BATCH_SIZE) {
    const batch = writeBatch(db);
    for (const d of snap.docs.slice(i, i + BATCH_SIZE)) batch.delete(d.ref);
    await batch.commit();
  }
  return snap.size;
}

export async function createList(db: Firestore, uid: string, input: ListInput): Promise<string> {
  const ref = await addDoc(listsCol(db, uid), {
    ...input,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export async function renameList(
  db: Firestore,
  uid: string,
  id: string,
  input: ListInput,
): Promise<void> {
  await updateDoc(doc(db, "users", uid, "lists", id), {
    ...input,
    updatedAt: serverTimestamp(),
  });
}

/** 刪除清單：其待辦先移回收件匣（listId 設為 null），最後才刪清單文件。 */
export async function deleteList(db: Firestore, uid: string, id: string): Promise<void> {
  const snap = await getDocs(query(todosCol(db, uid), where("listId", "==", id)));
  for (let i = 0; i < snap.docs.length; i += BATCH_SIZE) {
    const batch = writeBatch(db);
    for (const d of snap.docs.slice(i, i + BATCH_SIZE)) {
      batch.update(d.ref, { listId: null, updatedAt: serverTimestamp() });
    }
    await batch.commit();
  }
  await deleteDoc(doc(db, "users", uid, "lists", id));
}
