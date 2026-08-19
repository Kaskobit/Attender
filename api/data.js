import { readSave, writeSave } from "../../lib/save.js";
import { readJsonBody, withCors } from "../../lib/http.js";

async function handler(req, res) {
  if (req.method === "GET") {
    const data = await readSave();
    res.status(200).json({ ok: true, data });
    return;
  }

  if (req.method === "POST") {
    const payload = await readJsonBody(req);
    const data = payload.data ?? payload;
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      res.status(400).json({ ok: false, error: "Expected JSON object" });
      return;
    }

    const result = await writeSave(data);
    res.status(200).json(result);
    return;
  }

  res.status(405).json({ ok: false, error: "Method not allowed" });
}

export default withCors(handler);
