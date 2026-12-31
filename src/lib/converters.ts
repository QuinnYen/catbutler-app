import {
  type DocumentData,
  type FirestoreDataConverter,
  type QueryDocumentSnapshot,
  type SnapshotOptions,
  type WithFieldValue,
} from "firebase/firestore";
import { type DailyDoc, type DailyLogDoc, dailyDocSchema, dailyLogDocSchema } from "@/schemas/daily";
import { type TripDoc, tripDocSchema } from "@/schemas/trip";
import { type ListDoc, type TodoDoc, listDocSchema, todoDocSchema } from "@/schemas/todo";
import {
  handleDocSchema,
  userDocSchema,
  type HandleDoc,
  type UserDoc,
} from "@/schemas/user";

/** 讀取一律經 zod 驗證；寫入型別允許 serverTimestamp()。 */
export const userConverter: FirestoreDataConverter<UserDoc, DocumentData> = {
  toFirestore: (value: WithFieldValue<UserDoc>): WithFieldValue<DocumentData> => value,
  fromFirestore: (snapshot: QueryDocumentSnapshot): UserDoc =>
    userDocSchema.parse(snapshot.data()),
};

export const handleConverter: FirestoreDataConverter<HandleDoc, DocumentData> = {
  toFirestore: (value: WithFieldValue<HandleDoc>): WithFieldValue<DocumentData> => value,
  fromFirestore: (snapshot: QueryDocumentSnapshot): HandleDoc =>
    handleDocSchema.parse(snapshot.data()),
};

/** 本機尚未同步的 serverTimestamp() 以預估值讀出，避免 zod 驗證到 null。 */
const LOCAL_READ: SnapshotOptions = { serverTimestamps: "estimate" };

export const todoConverter: FirestoreDataConverter<TodoDoc, DocumentData> = {
  toFirestore: (value: WithFieldValue<TodoDoc>): WithFieldValue<DocumentData> => value,
  fromFirestore: (snapshot: QueryDocumentSnapshot): TodoDoc =>
    todoDocSchema.parse(snapshot.data(LOCAL_READ)),
};

export const listConverter: FirestoreDataConverter<ListDoc, DocumentData> = {
  toFirestore: (value: WithFieldValue<ListDoc>): WithFieldValue<DocumentData> => value,
  fromFirestore: (snapshot: QueryDocumentSnapshot): ListDoc =>
    listDocSchema.parse(snapshot.data(LOCAL_READ)),
};

export const dailyConverter: FirestoreDataConverter<DailyDoc, DocumentData> = {
  toFirestore: (value: WithFieldValue<DailyDoc>): WithFieldValue<DocumentData> => value,
  fromFirestore: (snapshot: QueryDocumentSnapshot): DailyDoc =>
    dailyDocSchema.parse(snapshot.data(LOCAL_READ)),
};

export const dailyLogConverter: FirestoreDataConverter<DailyLogDoc, DocumentData> = {
  toFirestore: (value: WithFieldValue<DailyLogDoc>): WithFieldValue<DocumentData> => value,
  fromFirestore: (snapshot: QueryDocumentSnapshot): DailyLogDoc =>
    dailyLogDocSchema.parse(snapshot.data(LOCAL_READ)),
};

export const tripConverter: FirestoreDataConverter<TripDoc, DocumentData> = {
  toFirestore: (value: WithFieldValue<TripDoc>): WithFieldValue<DocumentData> => value,
  fromFirestore: (snapshot: QueryDocumentSnapshot): TripDoc =>
    tripDocSchema.parse(snapshot.data(LOCAL_READ)),
};
