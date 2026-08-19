const UA = "AttenderSIS/1.0 (vercel; weather+geocode proxy)";

async function httpJson(url, headers = {}) {
  const res = await fetch(url, {
    headers: {
      "User-Agent": UA,
      Accept: "application/json",
      ...headers
    }
  });
  if (!res.ok) {
    throw new Error(`Request failed (${res.status})`);
  }
  const raw = await res.text();
  return raw ? JSON.parse(raw) : {};
}

function extractZip(text) {
  const match = String(text || "").match(/\b(\d{5})(?:-\d{4})?\b/);
  return match ? match[1] : null;
}

async function geocodeZippopotam(zipCode) {
  try {
    const data = await httpJson(`https://api.zippopotam.us/us/${encodeURIComponent(zipCode)}`);
    const places = data.places || [];
    if (!places.length) return null;
    const place = places[0];
    return {
      lat: Number(place.latitude),
      lon: Number(place.longitude),
      matched: `${place["place name"] || ""}, ${place["state abbreviation"] || data.state || ""} ${zipCode}`.trim(),
      source: "zip"
    };
  } catch {
    return null;
  }
}

async function geocodeNominatim(address) {
  try {
    const qs = new URLSearchParams({ q: address, format: "json", limit: "1" });
    const data = await httpJson(`https://nominatim.openstreetmap.org/search?${qs}`);
    if (!Array.isArray(data) || !data.length) return null;
    const hit = data[0];
    return {
      lat: Number(hit.lat),
      lon: Number(hit.lon),
      matched: hit.display_name || address,
      source: "nominatim"
    };
  } catch {
    return null;
  }
}

async function geocodeCensus(address) {
  try {
    const qs = new URLSearchParams({
      address,
      benchmark: "Public_AR_Current",
      format: "json"
    });
    const data = await httpJson(`https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?${qs}`);
    const matches = data?.result?.addressMatches || [];
    if (!matches.length) return null;
    const hit = matches[0];
    const coords = hit.coordinates || {};
    return {
      lat: Number(coords.y),
      lon: Number(coords.x),
      matched: hit.matchedAddress || address,
      source: "census"
    };
  } catch {
    return null;
  }
}

export async function geocodeAddress(address) {
  const query = String(address || "").trim();
  if (!query) {
    throw new Error("Address is required.");
  }

  const zipCode = extractZip(query);
  if (zipCode) {
    const zipHit = await geocodeZippopotam(zipCode);
    if (zipHit) return zipHit;
  }

  for (const fn of [geocodeNominatim, geocodeCensus]) {
    const hit = await fn(query);
    if (hit) return hit;
  }

  throw new Error("Could not find that address. Check city, state, and ZIP.");
}

export async function fetchNwsAlerts(lat, lon) {
  const url = `https://api.weather.gov/alerts/active?point=${encodeURIComponent(`${lat},${lon}`)}`;
  const data = await httpJson(url, {
    Accept: "application/geo+json"
  });
  return Array.isArray(data.features) ? data.features : [];
}
