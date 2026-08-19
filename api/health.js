import { withCors } from "../../lib/http.js";

async function handler(_req, res) {
  res.status(200).json({
    ok: true,
    platform: "vercel",
    blobStorage: Boolean(
      process.env.BLOB_READ_WRITE_TOKEN ||
      process.env.BLOB_STORE_ID ||
      process.env.VERCEL_OIDC_TOKEN
    )
  });
}

export default withCors(handler);
