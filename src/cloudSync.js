import {
  acceptInvite, getUser, handleAuthCallback, login, logout, onAuthChange, refreshSession, requestPasswordRecovery, updateUser,
} from "@netlify/identity";
import { loadWorkspace, readWorkspaceSnapshot, replaceWorkspaceSnapshot } from "./workspace.js";

export const SYNC_KEY = "ledger-cloud-sync-v1";
const ENDPOINT = "/api/workspace";
const VERSION_HEADER = "x-ledger-version";
const SESSION_SECONDS = 60 * 60 * 24 * 30;
// Browsers only let a request outlive its page when the body is under 64 KB.
const KEEPALIVE_BYTES = 60_000;

/* Session */

// Identity's cookies end with the browser session. Give them a lifetime so each device stays signed in.
onAuthChange((_event, user) => {
  if (!user) return;
  for (const entry of document.cookie.split("; ")) {
    if (/^nf_(jwt|refresh)=./.test(entry)) {
      document.cookie = `${entry}; path=/; secure; samesite=lax; max-age=${SESSION_SECONDS}`;
    }
  }
});

let session;

// Email links can only be used once, so the result is kept for repeated calls.
export function startSession() {
  session ??= (async () => {
    const fromEmail = /^#(invite|recovery|confirmation|email_change)_token=/.test(window.location.hash);
    const callback = fromEmail ? await handleAuthCallback() : null;
    const setup = callback?.type === "invite" || callback?.type === "recovery" ? { type: callback.type, token: callback.token } : null;
    return { user: callback?.user ?? await getUser(), setup };
  })();
  return session;
}

export const signIn = login;
export const signOut = logout;
export const sendPasswordReset = requestPasswordRecovery;

export function choosePassword(setup, password) {
  return setup.type === "invite" ? acceptInvite(setup.token, password) : updateUser({ password });
}

/* What this device last synced */

function readSyncState(userId) {
  try {
    const state = JSON.parse(localStorage.getItem(SYNC_KEY));
    return state?.userId === userId ? state : null;
  } catch {
    return null;
  }
}

function writeSyncState(userId, version, hash) {
  localStorage.setItem(SYNC_KEY, JSON.stringify({ userId, version, hash }));
}

async function hashText(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function hasUnsyncedChanges(userId) {
  const snapshot = readWorkspaceSnapshot();
  return snapshot !== null && await hashText(snapshot) !== readSyncState(userId)?.hash;
}

/* Transfer */

function convert(data, stream) {
  return new Response(new Blob([data]).stream().pipeThrough(stream));
}

async function request(options) {
  await refreshSession();
  let response;
  try {
    response = await fetch(ENDPOINT, { ...options, cache: "no-store", credentials: "same-origin" });
  } catch {
    throw new Error("The cloud could not be reached. Your changes are safe on this device.");
  }
  if (response.status === 401) {
    throw Object.assign(new Error("You have been signed out. Sign in again to keep syncing."), { signedOut: true });
  }
  if (!response.headers.has(VERSION_HEADER)) throw new Error("Cloud sync is not available right now. Your changes are safe on this device.");
  return response;
}

async function download(knownVersion = "") {
  const response = await request({ headers: { [VERSION_HEADER]: knownVersion } });
  if (response.status === 404) return null;
  const version = response.headers.get(VERSION_HEADER);
  if (response.status === 204) return { version, unchanged: true };
  if (!response.ok) throw new Error("The cloud copy could not be loaded. Try again.");
  return { version, text: await convert(await response.arrayBuffer(), new DecompressionStream("gzip")).text() };
}

async function upload(userId, version) {
  loadWorkspace(); // Never send data that Ledger itself cannot read.
  const snapshot = readWorkspaceSnapshot();
  if (snapshot === null) return true;
  const body = await convert(snapshot, new CompressionStream("gzip")).arrayBuffer();
  const response = await request({
    method: "PUT",
    headers: { "content-type": "application/octet-stream", [VERSION_HEADER]: version },
    body,
    keepalive: body.byteLength < KEEPALIVE_BYTES,
  });
  if (response.status === 409) return false;
  if (!response.ok) throw new Error("Your changes could not be uploaded. They are safe on this device.");
  writeSyncState(userId, response.headers.get(VERSION_HEADER), await hashText(snapshot));
  return true;
}

async function applyCloudCopy(userId, cloud, previousSnapshot) {
  const workspace = await replaceWorkspaceSnapshot(cloud.text, previousSnapshot);
  writeSyncState(userId, cloud.version, await hashText(cloud.text));
  return { workspace };
}

/* Sync. Each returns `workspace` when this device's data was replaced, or `conflict` when both copies changed. */

export async function syncWithCloud(userId) {
  const snapshot = readWorkspaceSnapshot();
  const state = readSyncState(userId);
  const cloud = await download(snapshot === null ? "" : state?.version);
  if (!cloud) return await upload(userId, "") ? {} : { conflict: true };

  const changedHere = await hasUnsyncedChanges(userId);
  if (cloud.unchanged) return !changedHere || await upload(userId, cloud.version) ? {} : { conflict: true };
  if (!changedHere) return applyCloudCopy(userId, cloud, snapshot);

  const cloudHash = await hashText(cloud.text);
  if (cloudHash === await hashText(snapshot)) {
    writeSyncState(userId, cloud.version, cloudHash);
    return {};
  }
  return { conflict: true };
}

export async function uploadChanges(userId) {
  if (!await hasUnsyncedChanges(userId)) return {};
  return await upload(userId, readSyncState(userId)?.version ?? "") ? {} : syncWithCloud(userId);
}

export async function resolveConflict(userId, keep) {
  const snapshot = readWorkspaceSnapshot();
  const cloud = await download();
  if (cloud && keep === "cloud") return applyCloudCopy(userId, cloud, snapshot);
  return await upload(userId, cloud?.version ?? "") ? {} : { conflict: true };
}
