import { geocodeAddress } from "../../lib/geocode.js";
import { withCors } from "../lib/http.js";

async function handler(req, res) {
  if (req.method !== "GET") {
    res.status(405).json({ ok: false, error: "Method not allowed" });
    return;
  }

  const address = String(req.query?.address || "").trim();
  try {
    const geo = await geocodeAddress(address);
    res.status(200).json({ ok: true, ...geo });
  } catch (err) {
    const message = err?.message || "Geocoder failed";
    const status = message.includes("required") || message.includes("Could not find") ? 400 : 502;
    res.status(status).json({ ok: false, error: message });
  }
}

export default withCors(handler);
