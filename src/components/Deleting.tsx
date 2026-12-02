"use client";

import { useEffect, useRef } from "react";
import { ArchiveRestore, Trash } from "lucide-react";
import { Button, Dialog, DialogActions } from "./ui";

/**
 * Deleting anything asks first, right where the Delete button was: what will go,
 * where it can be found again, and the choices (Delete, or for a repeating event
 * just this one or every one), with Keep it to back out.
 */
export function ConfirmDelete({
  title,
  choices,
  onCancel,
}: {
  /** What's being deleted, as the question: "Delete Lab 5?" */
  title: string;
  /** The ways to delete it; the first takes the keyboard. */
  choices: { label: string; onClick: () => void }[];
  onCancel: () => void;
}) {
  // It opens where the Delete button was, often low in a long panel: bring it into view and onto its first choice.
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    box.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus({ preventScroll: true });
  }, []);
  return (
    <div ref={box} className="ss-confirm-delete" role="alertdialog" aria-label={title} aria-describedby="confirm-delete-note">
      <div className="flex items-start gap-2.5">
        <span className="ss-confirm-delete-icon" aria-hidden>
          <Trash size={16} />
        </span>
        <div className="min-w-0">
          <p className="font-semibold leading-snug">{title}</p>
          <p id="confirm-delete-note" className="mt-0.5 text-xs text-muted leading-relaxed">
            You can put it back from Settings → Calendars &amp; class times → Deleted.
          </p>
        </div>
      </div>
      <div className="mt-3 grid gap-2">
        {choices.map((c, i) => (
          <Button key={c.label} variant="danger" block data-autofocus={i === 0 || undefined} onClick={c.onClick}>
            {c.label}
          </Button>
        ))}
        <Button block onClick={onCancel}>
          Keep it
        </Button>
      </div>
    </div>
  );
}

/**
 * Shown once, after the first thing someone deletes: where deleted things go,
 * and a button straight there.
 */
export function DeletedTip({ onShow, onClose }: { onShow: () => void; onClose: () => void }) {
  return (
    <Dialog
      title="Deleted, not gone for good"
      description="Anything you delete is kept in Settings → Calendars & class times → Deleted. Open it any time to put something back."
      onClose={onClose}
      size="sm"
    >
      <div className="ss-deleted-tip-art" aria-hidden>
        <ArchiveRestore size={28} />
      </div>
      <DialogActions>
        <Button onClick={onClose} data-autofocus>
          Got it
        </Button>
        <Button variant="primary" onClick={onShow}>
          Show me
        </Button>
      </DialogActions>
    </Dialog>
  );
}
