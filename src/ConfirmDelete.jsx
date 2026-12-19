import { useEffect, useId, useRef, useState } from "react";
import { CircleAlert, LoaderCircle } from "lucide-react";

export default function ConfirmDelete({ title, description, action, confirmStyle = "danger", onConfirm, onClose }) {
  const dialog = useRef(null);
  const id = useId();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
  }, []);

  function close() {
    dialog.current?.close();
    onClose();
  }

  async function confirm() {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      await onConfirm();
      close();
    } catch (error) {
      setError(error.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <dialog ref={dialog} className="confirm-dialog" aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`}
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) close();
      }}>
      <h2 id={`${id}-title`}>{title}</h2>
      <p id={`${id}-description`}>{description}</p>
      {error && <p className="notice error" role="alert"><CircleAlert size={18} /> {error}</p>}
      <div className="confirm-actions">
        <button type="button" className="button secondary" onClick={close} disabled={pending}>Cancel</button>
        <button type="button" className={`button ${confirmStyle}`} onClick={confirm} disabled={pending}>
          {pending && <LoaderCircle className="spin" size={17} />} {action}
        </button>
      </div>
    </dialog>
  );
}
