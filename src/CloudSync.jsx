import { useEffect, useRef, useState } from "react";
import { Check, CircleAlert, Cloud, CloudUpload, LoaderCircle, LockKeyhole, LogOut } from "lucide-react";
import {
  SYNC_KEY, choosePassword, hasUnsyncedChanges, resolveConflict, sendPasswordReset, signIn, signOut, startSession, syncWithCloud,
  uploadChanges,
} from "./cloudSync.js";

const SYNC_INTERVAL = 5 * 60 * 1000;

export function useCloudSync(data, onReplace) {
  const [state, setState] = useState({ user: null, setup: null, status: "idle", unsynced: false, error: "" });
  const running = useRef(false);
  const downloaded = useRef(false);
  const latest = useRef(null);
  const userId = state.user?.id;
  const waiting = state.unsynced || Boolean(state.error);

  function update(changes) {
    setState((current) => ({ ...current, ...changes }));
  }

  async function run(task) {
    if (!userId || running.current) return;
    running.current = true;
    update({ status: "syncing", error: "" });
    try {
      const result = await (navigator.locks ? navigator.locks.request(SYNC_KEY, task) : task());
      downloaded.current = true;
      if (result.workspace) onReplace(result.workspace);
      update({ status: result.conflict ? "conflict" : "idle", unsynced: await hasUnsyncedChanges(userId) });
    } catch (error) {
      update({ status: "idle", error: error.message, ...(error.signedOut && { user: null }) });
    } finally {
      running.current = false;
    }
  }

  function syncNow() {
    return run(() => downloaded.current ? uploadChanges(userId) : syncWithCloud(userId));
  }

  async function syncIfNeeded() {
    if (!userId || state.status !== "idle") return;
    if (!downloaded.current || await hasUnsyncedChanges(userId)) await syncNow();
  }

  latest.current = { syncNow, syncIfNeeded };

  useEffect(() => {
    let active = true;
    startSession().then(({ user, setup }) => {
      if (!active) return;
      update({ user, setup });
      if (setup) window.location.hash = "sync";
    }).catch((error) => {
      if (!active) return;
      update({ error: error.message });
      window.location.hash = "sync";
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!userId) return;
    downloaded.current = false;
    latest.current.syncNow();
    function syncWhenLeaving() {
      if (document.visibilityState === "hidden") latest.current.syncIfNeeded();
    }
    document.addEventListener("visibilitychange", syncWhenLeaving);
    return () => document.removeEventListener("visibilitychange", syncWhenLeaving);
  }, [userId]);

  // Counts from the first unsynced change. Undoing it or syncing stops the timer, and a failed sync is retried.
  useEffect(() => {
    if (!userId || !waiting) return;
    const timer = window.setInterval(() => latest.current.syncIfNeeded(), SYNC_INTERVAL);
    return () => window.clearInterval(timer);
  }, [userId, waiting]);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    async function check() {
      const unsynced = await hasUnsyncedChanges(userId);
      if (active) update({ unsynced });
    }
    function checkOtherTab(event) {
      if (event.key === SYNC_KEY) check();
    }
    check();
    window.addEventListener("storage", checkOtherTab);
    return () => {
      active = false;
      window.removeEventListener("storage", checkOtherTab);
    };
  }, [userId, data]);

  return {
    ...state,
    syncNow,
    resolve: (keep) => run(() => resolveConflict(userId, keep)),
    async signIn(email, password) {
      update({ user: await signIn(email, password), error: "" });
    },
    async choosePassword(password) {
      update({ user: await choosePassword(state.setup, password), setup: null, error: "" });
    },
    async signOut() {
      await signOut();
      update({ user: null, status: "idle", unsynced: false, error: "" });
    },
  };
}

function syncLabel({ user, status, unsynced, error }) {
  if (!user) return "On this device";
  if (status === "syncing") return "Syncing…";
  return status === "conflict" || unsynced || error ? "Not synced" : "Synced";
}

export function SyncBadge({ sync, className = "" }) {
  return (
    <a href="#sync" className={`local-badge ${className}`} title="Cloud sync"><span /> {syncLabel(sync)}</a>
  );
}

export function SyncBanner({ sync }) {
  const { user, status, unsynced, error } = sync;
  if (status === "conflict") {
    return (
      <div className="sync-banner" role="alert">
        <p><CircleAlert size={18} aria-hidden="true" /> This device and the cloud have different changes. Which copy do you want to keep? It replaces the other one.</p>
        <div className="sync-banner-actions">
          <button type="button" className="button secondary" onClick={() => sync.resolve("device")}>Keep this device</button>
          <button type="button" className="button secondary" onClick={() => sync.resolve("cloud")}>Use cloud copy</button>
        </div>
      </div>
    );
  }
  if (error) {
    return (
      <div className="sync-banner" role="alert">
        <p><CircleAlert size={18} aria-hidden="true" /> {error}</p>
        {user
          ? <button type="button" className="button primary" onClick={sync.syncNow}>Try again</button>
          : <a className="button primary" href="#sync">Sign in</a>}
      </div>
    );
  }
  if (!user || (status !== "syncing" && !unsynced)) return null;
  const syncing = status === "syncing";
  return (
    <div className="sync-banner" role="status">
      <p><CloudUpload size={18} aria-hidden="true" /> {syncing ? "Syncing with the cloud…" : "You have unsynced changes."}</p>
      <button type="button" className="button primary" onClick={sync.syncNow} disabled={syncing}>
        {syncing && <LoaderCircle className="spin" size={16} aria-hidden="true" />} Sync now
      </button>
    </div>
  );
}

function AccountForm({ sync }) {
  const { setup } = sync;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState(null);

  async function attempt(action) {
    if (pending) return;
    setPending(true);
    setFeedback(null);
    try {
      const message = await action();
      if (message) setFeedback({ message });
    } catch (error) {
      setFeedback({ error: error.message });
    } finally {
      setPending(false);
    }
  }

  function submit(event) {
    event.preventDefault();
    attempt(() => setup ? sync.choosePassword(password) : sync.signIn(email.trim(), password));
  }

  function resetPassword() {
    attempt(async () => {
      if (!email.trim()) throw new Error("Enter your email first.");
      await sendPasswordReset(email.trim());
      return "Check your email for a link to choose a new password.";
    });
  }

  return (
    <form className="card-body sync-form" onSubmit={submit}>
      {!setup && (
        <div className="field">
          <label htmlFor="sync-email">Email</label>
          <input id="sync-email" type="email" autoComplete="username" required value={email}
            onChange={(event) => setEmail(event.target.value)} />
        </div>
      )}
      <div className="field">
        <label htmlFor="sync-password">{setup ? "New password" : "Password"}</label>
        <input id="sync-password" type="password" autoComplete={setup ? "new-password" : "current-password"} required
          minLength={setup ? 10 : undefined} value={password} onChange={(event) => setPassword(event.target.value)} />
        {setup && <span className="field-hint">Use at least 10 characters.</span>}
      </div>
      {feedback?.error && <p className="notice error" role="alert"><CircleAlert size={17} /> {feedback.error}</p>}
      {feedback?.message && <p className="notice success" role="status"><Check size={17} /> {feedback.message}</p>}
      <div className="sync-actions">
        <button type="submit" className="button primary" disabled={pending}>
          {pending && <LoaderCircle className="spin" size={16} aria-hidden="true" />} {setup ? "Save password" : "Sign in"}
        </button>
        {!setup && <button type="button" className="button text" disabled={pending} onClick={resetPassword}>Forgot password?</button>}
      </div>
    </form>
  );
}

function AccountStatus({ sync }) {
  const [error, setError] = useState("");
  const busy = sync.status !== "idle";

  async function leave() {
    setError("");
    try {
      await sync.signOut();
    } catch (error) {
      setError(error.message);
    }
  }

  return (
    <div className="card-body">
      <p>Signed in as <strong>{sync.user.email}</strong>. Status: <strong>{syncLabel(sync)}</strong></p>
      <p>Changes upload within 5 minutes, or as soon as you leave this tab. Reload Ledger to get changes from another device. Signing out keeps the data on this device.</p>
      {error && <p className="notice error" role="alert"><CircleAlert size={17} /> {error}</p>}
      <div className="sync-actions">
        <button type="button" className="button primary" disabled={busy || !sync.unsynced} onClick={sync.syncNow}>
          <CloudUpload size={16} aria-hidden="true" /> Sync now
        </button>
        <button type="button" className="button secondary" disabled={sync.status === "syncing"} onClick={leave}>
          <LogOut size={16} aria-hidden="true" /> Sign out
        </button>
      </div>
    </div>
  );
}

export default function CloudSync({ sync }) {
  const { user, setup } = sync;
  const signedIn = user && !setup;
  return (
    <section className="card sync-card" aria-labelledby="sync-title">
      <div className="card-heading">
        <span className="heading-icon lavender"><Cloud size={21} /></span>
        <div>
          <h2 id="sync-title">{setup ? "Choose your password" : signedIn ? "Sync is on" : "Sign in to sync"}</h2>
          <p>{signedIn ? "Your data is saved here and in the cloud." : "Pick up where you left off on any device."}</p>
        </div>
      </div>
      {signedIn ? <AccountStatus sync={sync} /> : <AccountForm key={setup?.type ?? "sign-in"} sync={sync} />}
      <div className="helper-upload-note sync-note">
        <LockKeyhole size={15} aria-hidden="true" />
        <p>Statement PDFs never leave this device. When you are signed in, your transactions, merchants, parsers and labels are stored in your Netlify project.</p>
      </div>
    </section>
  );
}
