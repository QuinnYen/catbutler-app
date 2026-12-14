import {
  type DocumentData,
  type FirestoreDataConverter,
  type QueryDocumentSnapshot,
  type WithFieldValue,
} from "firebase/firestore";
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
