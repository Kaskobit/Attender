import fs from "node:fs/promises";
import path from "node:path";
import { head, put } from "@vercel/blob";

const BLOB_PATH = "attender-save.json";
const SEED_PATH = path.join(process.cwd(), "SAVE DATA", "attender-save.json");

function blobEnabled() {
  return Boolean(
    process.env.BLOB_READ_WRITE_TOKEN ||
    process.env.BLOB_STORE_ID ||
    process.env.VERCEL_OIDC_TOKEN
  );
}

export async function readSeedSave() {
  try {
    const raw = await fs.readFile(SEED_PATH, "utf8");
    const data = JSON.parse(raw);
    return data && typeof data === "object" ? data : {};
  } catch {
    return {};
  }
}

export async function readSave() {
  if (blobEnabled()) {
    try {
      const meta = await head(BLOB_PATH);
      if (meta?.url) {
        const res = await fetch(meta.url, { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          if (data && typeof data === "object" && Object.keys(data).length) {
            return data;
          }
        }
      }
    } catch {
      // Blob missing or unreadable — seed from bundled save data once.
      const seed = await readSeedSave();
      if (seed && Object.keys(seed).length) {
        try {
          await writeSave(seed);
          return seed;
        } catch {
          return seed;
        }
      }
    }
  }

  return readSeedSave();
}

export async function writeSave(data) {
  const payload = {
    ...data,
    _savedAt: new Date().toISOString()
  };

  if (!blobEnabled()) {
    return {
      ok: true,
      savedAt: payload._savedAt,
      storage: "local-only"
    };
  }

  await put(BLOB_PATH, JSON.stringify(payload, null, 2), {
    access: "public",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json"
  });

  return {
    ok: true,
    savedAt: payload._savedAt,
    storage: "blob"
  };
}
