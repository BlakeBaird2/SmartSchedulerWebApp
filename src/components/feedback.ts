"use client";

import { cleanFeedback } from "@/lib/feedback";

/*
 * Sending feedback to the team: one document per message in Firestore's
 * `feedback` collection, read in the Firebase console (Firestore → Data →
 * feedback; see FIREBASE_SETUP.md). Anyone can send it, signed in or not: like
 * the usability study, it uses its own Firebase app ("feedback") signed in
 * anonymously, so it never touches the account someone uses to sync their
 * setup. firestore.rules lets anyone signed in (anonymously counts) add a
 * message and nobody but researchers read them.
 */

const CONFIG = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

/** Whether this deployment has somewhere to send feedback. */
export const feedbackAvailable = Boolean(CONFIG.apiKey && CONFIG.authDomain && CONFIG.projectId && CONFIG.appId);

/** Saves one message. Throws if it can't (offline, or the rules aren't published yet). */
export async function sendFeedback(text: string, view: string): Promise<void> {
  const message = cleanFeedback(text);
  if (!message) throw new Error("Nothing to send");
  if (!feedbackAvailable) throw new Error("Feedback isn't set up on this site");
  const [{ initializeApp, getApps }, auth, fs] = await Promise.all([import("firebase/app"), import("firebase/auth"), import("firebase/firestore")]);
  const app = getApps().find((a) => a.name === "feedback") ?? initializeApp(CONFIG, "feedback");
  const a = auth.getAuth(app);
  const db = fs.getFirestore(app);
  if (process.env.NEXT_PUBLIC_FIREBASE_EMULATOR === "true" && !a.emulatorConfig) {
    auth.connectAuthEmulator(a, "http://127.0.0.1:9099", { disableWarnings: true });
    fs.connectFirestoreEmulator(db, "127.0.0.1", 8080);
  }
  await a.authStateReady();
  if (!a.currentUser) await auth.signInAnonymously(a);
  const mobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) || window.innerWidth < 700;
  await fs.addDoc(fs.collection(db, "feedback"), {
    uid: a.currentUser!.uid,
    message,
    // Where they were, and on what: enough to follow up on a bug, nothing about who they are.
    view,
    mobile,
    userAgent: navigator.userAgent.slice(0, 300),
    createdAt: fs.serverTimestamp(),
  });
}
