/**
 * Feedback anyone can send from the app (profile menu → Send feedback, or
 * Settings → Help & about). It's saved to the Firebase project's `feedback` collection,
 * where the team reads it in the Firebase console (see FIREBASE_SETUP.md).
 */

/** Most characters one message can have: plenty for a few paragraphs, and the same limit firestore.rules enforces. */
export const FEEDBACK_MAX = 1000;

/** A message ready to send: trimmed, at most FEEDBACK_MAX characters, or null when there's nothing to send. */
export function cleanFeedback(text: string): string | null {
  const t = text.replace(/\r\n?/g, "\n").trim();
  if (!t) return null;
  return t.length > FEEDBACK_MAX ? t.slice(0, FEEDBACK_MAX).trimEnd() : t;
}
