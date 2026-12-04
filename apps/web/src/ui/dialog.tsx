import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Button, TextArea } from './controls';

export function Dialog({
  open,
  title,
  onClose,
  children,
  busy = false,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const opener = useRef<HTMLElement | null>(null);
  // Opens and closes with the commit: a closed dialog is never left on screen with its content gone.
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    opener.current = document.activeElement as HTMLElement | null;
    dialog.showModal();
    return () => dialog.close();
  }, [open]);
  // Focus goes back afterwards, once the whole screen is updated (the opener may be enabled again).
  useEffect(() => {
    if (!open) return;
    return () => opener.current?.focus();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-busy={busy}
      onKeyDown={(e) => {
        if (e.key !== 'Tab') return;
        const controls = Array.from(
          e.currentTarget.querySelectorAll<HTMLElement>(
            'button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]',
          ),
        ).filter((element) => !element.closest('[hidden]'));
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      className="m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-lg overflow-auto rounded-sheet border border-line bg-surface p-6 text-ink shadow-xl"
    >
      <h2 id={titleId} className="mb-5 text-3xl font-semibold">
        {title}
      </h2>
      {children}
    </dialog>
  );
}

export function ReasonDialog({
  open,
  title,
  onClose,
  onConfirm,
  pending = false,
  error,
  initialReason = '',
  maxLength,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  onConfirm: (reason: string) => void;
  pending?: boolean;
  error?: string;
  /** Text the field holds when the dialog opens; the user may change it. */
  initialReason?: string;
  maxLength?: number;
}) {
  const [reason, setReason] = useState(initialReason);
  const [missing, setMissing] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const submitted = useRef(false);
  // Only while closed: a change of `initialReason` never overwrites what is being typed or sent.
  useEffect(() => {
    if (!open) {
      setReason(initialReason);
      setMissing(false);
      submitted.current = false;
    }
  }, [open, initialReason]);
  // With the commit, not after it: a retry can come as soon as the error is on screen.
  useLayoutEffect(() => {
    if (!pending) submitted.current = false;
  }, [pending, error]);
  return (
    <Dialog {...{ open, title, onClose }} busy={pending}>
      <form
        ref={form}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (pending || submitted.current) return;
          if (!reason.trim()) {
            setMissing(true);
            form.current?.querySelector('textarea')?.focus();
            return;
          }
          submitted.current = true;
          onConfirm(reason.trim());
        }}
        className="space-y-5"
      >
        <TextArea
          label="Lý do (bắt buộc)"
          required
          maxLength={maxLength}
          value={reason}
          disabled={pending}
          error={missing ? 'Vui lòng nhập lý do.' : undefined}
          onChange={(e) => {
            setReason(e.target.value);
            setMissing(false);
            submitted.current = false;
          }}
        />
        {error && (
          <p role="alert" className="text-danger-text">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="secondary" disabled={pending} onClick={onClose}>
            Quay lại
          </Button>
          <Button type="submit" variant="danger" disabled={pending}>
            {pending ? 'Đang gửi…' : 'Xác nhận'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
