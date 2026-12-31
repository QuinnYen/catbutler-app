import { z } from "zod";

/** 署名長度上限，須與 firestore.rules 的 validSignature 一致。 */
export const SIGNATURE_MAX = 30;

/** 署名：顯示在首頁與分享行程頁的名字，任意文字、可重複。 */
export const signatureSchema = z
  .string()
  .trim()
  .min(1, "署名不能空白")
  .max(SIGNATURE_MAX, `署名最多 ${SIGNATURE_MAX} 個字`);
