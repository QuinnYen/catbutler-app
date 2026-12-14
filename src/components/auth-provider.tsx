"use client";

import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
} from "firebase/auth";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { onSnapshot } from "firebase/firestore";
import { getDb, getFirebaseAuth } from "@/lib/firebase";
import { ensureUserDoc, userRef } from "@/lib/user-store";
import { appUserSchema, type AppUser, type UserDoc } from "@/schemas/user";

type AuthStatus = "loading" | "signedOut" | "signedIn";

interface AuthContextValue {
  status: AuthStatus;
  user: AppUser | null;
  /** Firestore 的使用者文件；登入後尚未載入前為 null。 */
  profile: UserDoc | null;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
}

interface AuthProviderProps {
  children: ReactNode;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: AuthProviderProps) {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [user, setUser] = useState<AppUser | null>(null);
  const [profile, setProfile] = useState<UserDoc | null>(null);

  useEffect(() => {
    return onAuthStateChanged(getFirebaseAuth(), (fbUser) => {
      if (!fbUser) {
        setUser(null);
        setProfile(null);
        setStatus("signedOut");
        return;
      }
      setUser(
        appUserSchema.parse({
          uid: fbUser.uid,
          displayName: fbUser.displayName,
          email: fbUser.email,
          photoURL: fbUser.photoURL,
        }),
      );
      setStatus("signedIn");
    });
  }, []);

  const uid = user?.uid ?? null;
  const displayName = user?.displayName ?? null;
  const email = user?.email ?? null;
  const photoURL = user?.photoURL ?? null;

  useEffect(() => {
    if (!uid) return;
    const db = getDb();
    let unsubscribe: (() => void) | undefined;
    let cancelled = false;
    ensureUserDoc(db, { uid, displayName, email, photoURL }).then(() => {
      if (cancelled) return;
      unsubscribe = onSnapshot(userRef(db, uid), (snap) => {
        setProfile(snap.data() ?? null);
      });
    });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [uid, displayName, email, photoURL]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      profile,
      signInWithGoogle: async () => {
        const credential = await signInWithPopup(getFirebaseAuth(), new GoogleAuthProvider());
        const response = await fetch("/api/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idToken: await credential.user.getIdToken() }),
        });
        if (!response.ok) throw new Error("建立 session 失敗");
      },
      signOut: async () => {
        await fetch("/api/session", { method: "DELETE" });
        await firebaseSignOut(getFirebaseAuth());
      },
    }),
    [status, user, profile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth 必須在 AuthProvider 內使用");
  return ctx;
}
