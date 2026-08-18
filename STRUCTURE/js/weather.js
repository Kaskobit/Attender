/**
 * Attender — NWS weather alerts
 * Geocode + NWS go through the local Attender server (avoids browser CORS).
 */
(function (global) {
  let lastFetch = null;
  let cache = { alerts: [], tornadoWatch: false, error: null, place: null, fetchedAt: null };

  function addressQuery(profile) {
    const parts = [profile.address1, profile.city, profile.state, profile.zip].filter(Boolean);
    return parts.join(", ").trim();
  }

  /** Prefer city/state/ZIP for lookup; skip placeholder street names. */
  function geocodeQuery(profile) {
    const street = String(profile.address1 || "").trim();
    const skipStreet = !street || /^home\s*base$/i.test(street);
    const parts = [];
    if (!skipStreet) parts.push(street);
    if (profile.city) parts.push(profile.city);
    if (profile.state) parts.push(profile.state);
    if (profile.zip) parts.push(profile.zip);
    return parts.join(", ").trim();
  }

  function geoKey(profile) {
    return geocodeQuery(profile).toLowerCase();
  }

  async function geocodeAddress(profile) {
    const q = geocodeQuery(profile);
    if (!q || (!profile.zip && !profile.city)) {
      throw new Error("Add a city and ZIP (and state if you can) in Account Preferences.");
    }

    const data = SIS.get();
    if (
      data.geo &&
      data.geo.key === geoKey(profile) &&
      typeof data.geo.lat === "number" &&
      typeof data.geo.lon === "number"
    ) {
      return data.geo;
    }

    const res = await fetch("/api/geocode?" + new URLSearchParams({ address: q }), {
      cache: "no-store"
    });
    const json = await res.json().catch(function () { return {}; });
    if (!res.ok || !json.ok) {
      throw new Error((json && json.error) || ("Geocoder unavailable (" + res.status + ")"));
    }

    const geo = {
      key: geoKey(profile),
      lat: Number(json.lat),
      lon: Number(json.lon),
      matched: json.matched || q,
      source: json.source || "",
      updatedAt: new Date().toISOString()
    };
    SIS.update(function (d) {
      d.geo = geo;
    });
    return geo;
  }

  function isTornadoWatch(alert) {
    const props = alert.properties || {};
    const event = String(props.event || "");
    const lower = event.toLowerCase();
    return lower.includes("tornado watch");
  }

  function isSevereRelevant(alert) {
    const event = String((alert.properties || {}).event || "").toLowerCase();
    return (
      event.includes("tornado") ||
      event.includes("severe thunderstorm") ||
      event.includes("flash flood")
    );
  }

  async function fetchActiveAlerts(lat, lon) {
    const res = await fetch(
      "/api/weather/alerts?" + new URLSearchParams({ lat: String(lat), lon: String(lon) }),
      { cache: "no-store" }
    );
    const json = await res.json().catch(function () { return {}; });
    if (!res.ok || !json.ok) {
      throw new Error((json && json.error) || ("NWS alerts unavailable (" + res.status + ")"));
    }
    return Array.isArray(json.alerts) ? json.alerts : [];
  }

  async function refresh(force) {
    const data = SIS.get();
    if (!force && lastFetch && Date.now() - lastFetch < 5 * 60 * 1000 && cache.fetchedAt) {
      return summarize(data);
    }

    try {
      const geo = await geocodeAddress(data.profile);
      const alerts = await fetchActiveAlerts(geo.lat, geo.lon);
      cache = {
        alerts: alerts,
        tornadoWatch: alerts.some(isTornadoWatch),
        error: null,
        place: geo.matched || addressQuery(data.profile),
        fetchedAt: new Date().toISOString()
      };
      lastFetch = Date.now();
    } catch (err) {
      cache = {
        alerts: cache.alerts || [],
        tornadoWatch: false,
        error: err.message || String(err),
        place: cache.place,
        fetchedAt: new Date().toISOString()
      };
      lastFetch = Date.now();
    }
    return summarize(data);
  }

  function summarize(data) {
    const d = data || SIS.get();
    const test = !!(d.settings && d.settings.testTornadoWatch);
    const weatherCancel = !!(d.settings && d.settings.simulateWeatherCancel);
    const realWatch = !!cache.tornadoWatch;
    const showBanner = test || realWatch || weatherCancel;

    let headline = "";
    let detail = "";
    if (test) {
      headline = "TORNADO WATCH (TEST) — Simulated alert for your area";
      detail = "Simulation is on in Account Preferences. Turn it off to use live NWS data.";
    } else if (realWatch) {
      const watch = cache.alerts.find(isTornadoWatch);
      const p = (watch && watch.properties) || {};
      headline = (p.event || "Tornado Watch").toUpperCase() + " — " + (p.headline || "Active for your area");
      detail = p.description ? String(p.description).slice(0, 280) : (p.areaDesc || "");
    } else if (weatherCancel) {
      headline = "ATTENDER CANCELLED — Weather Day (SIMULATION)";
      detail = "Weather day cancellation is simulated in Account Preferences. Attendance is not required today.";
    }

    const other = (cache.alerts || []).filter(isSevereRelevant).map(function (a) {
      const p = a.properties || {};
      return {
        event: p.event || "Alert",
        headline: p.headline || "",
        severity: p.severity || "",
        ends: p.ends || p.expires || "",
        isWatch: isTornadoWatch(a)
      };
    });

    return {
      showBanner: showBanner,
      headline: headline,
      detail: detail,
      test: test,
      weatherCancel: weatherCancel,
      realWatch: realWatch,
      error: cache.error,
      place: cache.place,
      fetchedAt: cache.fetchedAt,
      alerts: other
    };
  }

  function getCached() {
    return summarize(SIS.get());
  }

  global.Weather = {
    refresh: refresh,
    getCached: getCached,
    addressQuery: addressQuery,
    geocodeAddress: geocodeAddress
  };
})(window);
