import { useEffect, useId, useRef, useState } from "react";
import { CircleAlert } from "lucide-react";
import { LabelPicker } from "./Labels.jsx";

export default function MerchantMatch({ alias, blocker, candidates, merchants, onSave, onClose }) {
  const dialog = useRef(null);
  const heading = useId();
  const [choice, setChoice] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const collision = blocker === "alias-conflict";
  const suggested = new Set(candidates);
  const options = merchants
    .filter(({ id }) => !collision || suggested.has(id))
    .sort((a, b) => Number(suggested.has(b.id)) - Number(suggested.has(a.id)))
    .map(({ id, name, nickname, aliases }) => ({
      id,
      title: `${nickname ? `${nickname} (${name})` : name}${suggested.has(id) ? " — suggested" : ""}`,
      searchText: [nickname, name, ...aliases].join(" "),
    }));
  if (!collision) options.push({ id: "new", title: "Create a new merchant" });

  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
  }, []);

  function close() {
    dialog.current.close();
    onClose();
  }

  async function save(event) {
    event.preventDefault();
    if (pending || !choice) return;
    setPending(true);
    setError("");
    try {
      await onSave(choice);
      close();
    } catch (error) {
      setError(error.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <dialog ref={dialog} className="confirm-dialog merchant-match-dialog" aria-labelledby={heading}
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) close();
      }}>
      <h2 id={heading}>{collision ? "Resolve merchant conflict" : "Review merchant match"}</h2>
      <p>Statement merchant: <strong>{alias}</strong></p>
      <form onSubmit={save}>
        <LabelPicker kind="merchants" label="Merchant" labels={options}
          selectedIds={[choice]} onSelect={setChoice} disabled={pending} />
        {error && <p className="notice error" role="alert"><CircleAlert size={18} /> {error}</p>}
        <div className="confirm-actions">
          <button type="button" className="button secondary" disabled={pending} onClick={close}>Cancel</button>
          <button type="submit" className="button primary" disabled={!choice || pending}>Confirm match</button>
        </div>
      </form>
    </dialog>
  );
}
