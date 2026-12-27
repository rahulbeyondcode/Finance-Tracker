import { getStore } from "@netlify/blobs";

export const config = { path: "/api/workspace", method: ["GET", "PUT"] };

const VERSION_HEADER = "x-ledger-version";

function reply(status, version = "none", body = null) {
  return new Response(body, {
    status,
    headers: {
      "cache-control": "no-store",
      "content-type": "application/octet-stream",
      [VERSION_HEADER]: version,
    },
  });
}

// Identity itself confirms the token, so an expired or altered one is never trusted.
async function getSignedInUserId(request, context) {
  const token = context.cookies.get("nf_jwt");
  if (!token) return null;
  const response = await fetch(new URL("/.netlify/identity/user", context.site.url ?? request.url), {
    headers: { authorization: `Bearer ${token}` },
  });
  if (response.status === 401 || response.status === 403 || response.status === 404) return null;
  if (!response.ok) throw new Error(`Identity replied with ${response.status}`);
  return (await response.json()).id ?? null;
}

export default async function handler(request, context) {
  const userId = await getSignedInUserId(request, context);
  if (!userId) return reply(401);

  const store = getStore({ name: "ledger-workspaces", consistency: "strong" });
  const key = `${userId}/workspace.json.gz`;
  const knownVersion = request.headers.get(VERSION_HEADER) ?? "";

  if (request.method === "GET") {
    const saved = await store.getWithMetadata(key, {
      type: "arrayBuffer",
      ...(knownVersion && { etag: knownVersion }),
    });
    if (!saved) return reply(404);
    // No data means the caller already has this version.
    return saved.data ? reply(200, saved.etag, saved.data) : reply(204, saved.etag);
  }

  const body = await request.arrayBuffer();
  if (!body.byteLength) return reply(400);
  // Refuses the save if another device saved after the version this one last saw.
  const { modified, etag } = await store.set(key, body, knownVersion ? { onlyIfMatch: knownVersion } : { onlyIfNew: true });
  return modified ? reply(204, etag) : reply(409);
}
