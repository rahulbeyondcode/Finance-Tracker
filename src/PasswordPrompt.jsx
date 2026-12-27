import { useEffect, useId, useRef, useState } from "react";
import { CircleAlert, Eye, EyeOff, LoaderCircle } from "lucide-react";

export default function PasswordPrompt({ fileName, onUnlock, onClose }) {
  const dialog = useRef(null);
  const input = useRef(null);
  const id = useId();
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
    input.current.focus();
  }, []);

  function close(unlockedWith) {
    dialog.current?.close();
    onClose(unlockedWith);
  }

  async function submit(event) {
    event.preventDefault();
    if (!password || pending) return;
    setPending(true);
    setError("");
    try {
      await onUnlock(password);
    } catch (error) {
      setError(error.message);
      setPending(false);
      input.current?.focus();
      return;
    }
    close(password);
  }

  return (
    <dialog ref={dialog} className="confirm-dialog password-prompt" aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-description`} onCancel={(event) => {
        event.preventDefault();
        if (!pending) close();
      }}>
      <h2 id={`${id}-title`}>This PDF is locked</h2>
      <p id={`${id}-description`}>Enter the password for {fileName}.</p>
      <form onSubmit={submit}>
        <div className="field">
          <label htmlFor={`${id}-password`}>PDF password</label>
          <div className="password-input">
            <input id={`${id}-password`} ref={input} type={visible ? "text" : "password"} autoComplete="off"
              autoCapitalize="none" spellCheck={false} required readOnly={pending} value={password}
              onChange={(event) => setPassword(event.target.value)} />
            <button type="button" className="icon-button" aria-label={visible ? "Hide password" : "Show password"}
              onClick={() => setVisible(!visible)}>
              {visible ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
        </div>
        {error && <p className="notice error" role="alert"><CircleAlert size={18} /> {error}</p>}
        <div className="confirm-actions">
          <button type="button" className="button secondary" disabled={pending} onClick={() => close()}>Cancel</button>
          <button type="submit" className="button primary" disabled={!password || pending}>
            {pending && <LoaderCircle className="spin" size={17} />} Unlock
          </button>
        </div>
      </form>
    </dialog>
  );
}
