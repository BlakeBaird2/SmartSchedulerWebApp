"use client";

import { useState } from "react";
import { Send } from "lucide-react";
import { cleanFeedback, FEEDBACK_MAX } from "@/lib/feedback";
import { useApp } from "./context";
import { feedbackAvailable, sendFeedback } from "./feedback";
import { Button, Dialog, DialogActions } from "./ui";

/**
 * Send feedback (from the profile menu, or Settings → Help & about): a thank-you, one
 * box for the message (up to FEEDBACK_MAX characters, with a count), and Send.
 * It goes to the team's Firebase project (feedback.ts); a message that can't be
 * sent stays in the box with a note, so nothing typed is lost.
 */
export function FeedbackDialog({ onClose }: { onClose: () => void }) {
  const { view, toast } = useApp();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = cleanFeedback(text) !== null;

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!ready || sending) return;
    setSending(true);
    setError(null);
    try {
      await sendFeedback(text, view);
      onClose();
      toast("Thank you! Your feedback is on its way to our team.");
    } catch {
      setError("We couldn't send that just now. Check your connection and try again; your message is still here.");
      setSending(false);
    }
  };

  return (
    <Dialog
      title="Share your feedback"
      description="We want to help you succeed with the tools that work best for you. Every idea, frustration and kind word helps us keep making Schedule Smart better, and we're truly grateful for it."
      onClose={onClose}
      onSubmit={(e) => void submit(e)}
      size="sm"
    >
      {feedbackAvailable ? (
        <>
          <label className="block">
            <span className="sr-only">Your feedback</span>
            <textarea
              className="input ss-feedback-text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={FEEDBACK_MAX}
              rows={6}
              placeholder="What's working well? What's confusing or missing? What would make it better?"
              autoFocus
              data-autofocus
            />
          </label>
          <div className="mt-1.5 flex items-start justify-between gap-3 text-xs text-muted">
            <span>Please don&apos;t include passwords or private details.</span>
            <span aria-live="polite" className="shrink-0 tabular-nums">
              {text.length}/{FEEDBACK_MAX}
            </span>
          </div>
          {error ? (
            <p className="mt-2 text-sm text-danger" role="alert">
              {error}
            </p>
          ) : null}
        </>
      ) : (
        <p className="text-sm text-muted">Feedback can&apos;t be sent from this copy of Schedule Smart, because it isn&apos;t connected to the team&apos;s Firebase project.</p>
      )}
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        {feedbackAvailable ? (
          <Button type="submit" variant="primary" icon={Send} disabled={!ready || sending}>
            {sending ? "Sending…" : "Send feedback"}
          </Button>
        ) : null}
      </DialogActions>
    </Dialog>
  );
}
