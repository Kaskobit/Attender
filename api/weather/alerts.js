import { fetchNwsAlerts } from "../../../lib/geocode.js";
import { withCors } from "../../../lib/http.js";

async function handler(req, res) {
  if (req.method !== "GET") {
    res.status(405).json({ ok: false, error: "Method not allowed" });
    return;
  }

  const lat = Number(req.query?.lat);
  const lon = Number(req.query?.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    res.status(400).json({ ok: false, error: "lat and lon are required numbers" });
    return;
  }

  try {
    const alerts = await fetchNwsAlerts(lat, lon);
    res.status(200).json({ ok: true, alerts, count: alerts.length });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err?.message ? `NWS failed: ${err.message}` : "NWS failed"
    });
  }
}

export default withCors(handler);
