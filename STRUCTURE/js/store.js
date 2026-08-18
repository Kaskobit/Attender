/**
 * Attending SIS — localStorage data layer
 * Single-student personal SIS for weekday structure (8:30–3:30 default).
 */
(function (global) {
  const KEY = "attending_sis_v1";

  const DEFAULT_SCHEDULE = [
    { id: "p1", period: "1", name: "Breakfast / Morning Start", start: "08:25", end: "09:00", location: "Home", color: "breakfast" },
    { id: "p2", period: "2(A)", name: "Personal Desk Work", start: "09:05", end: "10:20", location: "Home Office", color: "work" },
    { id: "p3", period: "3", name: "Gym / Movement", start: "10:30", end: "11:20", location: "Gym", color: "gym" },
    { id: "p4", period: "4", name: "Lunch", start: "11:30", end: "12:30", location: "Home", color: "lunch" },
    { id: "p5", period: "5", name: "Projects / Deep Work", start: "12:40", end: "15:20", location: "Home Office", color: "project" },
    { id: "p6", period: "6", name: "Dismissal", start: "15:20", end: "15:30", location: "Home", color: "dismiss" }
  ];

  const DEFAULTS = {
    credentials: { username: "member", password: "attend" },
    session: { loggedIn: false, username: "", viewMode: "member" },
    profile: {
      name: "Nehemiyah",
      studentNumber: "00001",
      email: "you@example.com",
      gradeLevel: "Member",
      phone: "",
      dob: "2006-12-31",
      address1: "Home Base",
      city: "",
      state: "",
      zip: "",
      snapCode: "attnd0001",
      schoolName: "SCHEDULE TRAINER",
      sessionLabel: "2025-26"
    },
    settings: {
      dayStart: "08:30",
      dayEnd: "15:30",
      workDays: [1, 2, 3, 4, 5], // Mon–Fri (JS getDay())
      brandOrg: "SCHEDULE TRAINER",
      testTornadoWatch: false,
      simulateActiveDay: false,
      simulateWeatherCancel: false,
      simulateBirthday: false
    },
    geo: null, // { key, lat, lon, matched, updatedAt }
    schedule: DEFAULT_SCHEDULE,
    holidays: [], // filled by buildDefaultHolidays() on first load
    attendance: {} // { "YYYY-MM-DD": { status, checkedInAt, note, reasonId, reason, reasonAt } }
  };

  const LATE_REASONS = [
    { id: "overslept", label: "Overslept" },
    { id: "travel", label: "Travel / traffic delay" },
    { id: "family", label: "Family responsibility" },
    { id: "appointment", label: "Appointment ran long" },
    { id: "forgot", label: "Forgot to check in on time" },
    { id: "other", label: "Other" }
  ];

  const ABSENT_REASONS = [
    { id: "sick", label: "Sick" },
    { id: "family", label: "Emergency / responsibility" },
    { id: "appointment", label: "Appointment" },
    { id: "travel", label: "Travel / away" },
    { id: "mental", label: "Mental health day" },
    { id: "forgot", label: "Forgot / did not check in" },
    { id: "other", label: "Other" }
  ];

  /** nth weekday of month: weekday 0=Sun..6=Sat, n=1 first, n=-1 last */
  function nthWeekday(year, monthIndex, weekday, n) {
    if (n > 0) {
      const first = new Date(year, monthIndex, 1);
      let day = 1 + ((weekday - first.getDay() + 7) % 7);
      day += (n - 1) * 7;
      return new Date(year, monthIndex, day);
    }
    const last = new Date(year, monthIndex + 1, 0);
    let day = last.getDate() - ((last.getDay() - weekday + 7) % 7);
    return new Date(year, monthIndex, day);
  }

  function keyFromDate(d) {
    return todayKey(d);
  }

  function addDays(d, n) {
    const x = new Date(d);
    x.setDate(x.getDate() + n);
    return x;
  }

  /** Computus — Easter Sunday (Gregorian) */
  function easterSunday(year) {
    const a = year % 19;
    const b = Math.floor(year / 100);
    const c = year % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4);
    const k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31);
    const day = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(year, month - 1, day);
  }

  function holidayEntry(id, name, start, end, type, closesSchool) {
    const entry = {
      id,
      name,
      start: typeof start === "string" ? start : keyFromDate(start),
      end: typeof end === "string" ? end : keyFromDate(end),
      type: type || "holiday"
    };
    // observances show on the calendar but do not cancel attendance
    entry.closesSchool = closesSchool !== undefined ? closesSchool : type !== "observance";
    return entry;
  }

  /** Observed weekday if fixed date falls on weekend (US common practice). */
  function observedDate(year, monthIndex, day) {
    const d = new Date(year, monthIndex, day);
    const wd = d.getDay();
    if (wd === 0) return addDays(d, 1); // Sunday → Monday
    if (wd === 6) return addDays(d, -1); // Saturday → Friday
    return d;
  }

  /**
   * Popular US holidays + typical K–12 break windows for a calendar year.
   * Breaks use common US calendar timing (exact dates vary by district).
   */
  function holidaysForYear(year) {
    const list = [];

    // ── Fixed / federal holidays (Attender typically closed) ──
    list.push(holidayEntry("nyd-" + year, "New Year's Day", new Date(year, 0, 1), new Date(year, 0, 1), "holiday"));
    const nydObs = observedDate(year, 0, 1);
    if (keyFromDate(nydObs) !== keyFromDate(new Date(year, 0, 1))) {
      list.push(holidayEntry("nyd-obs-" + year, "New Year's Day (Observed)", nydObs, nydObs, "holiday"));
    }

    list.push(holidayEntry("mlk-" + year, "Martin Luther King Jr. Day", nthWeekday(year, 0, 1, 3), nthWeekday(year, 0, 1, 3), "holiday"));
    list.push(holidayEntry("pres-" + year, "Presidents' Day", nthWeekday(year, 1, 1, 3), nthWeekday(year, 1, 1, 3), "holiday"));

    const goodFri = addDays(easterSunday(year), -2);
    list.push(holidayEntry("gf-" + year, "Good Friday", goodFri, goodFri, "holiday"));

    list.push(holidayEntry("mem-" + year, "Memorial Day", nthWeekday(year, 4, 1, -1), nthWeekday(year, 4, 1, -1), "holiday"));
    list.push(holidayEntry("juneteenth-" + year, "Juneteenth", new Date(year, 5, 19), new Date(year, 5, 19), "holiday"));
    const j19Obs = observedDate(year, 5, 19);
    if (keyFromDate(j19Obs) !== keyFromDate(new Date(year, 5, 19))) {
      list.push(holidayEntry("juneteenth-obs-" + year, "Juneteenth (Observed)", j19Obs, j19Obs, "holiday"));
    }

    list.push(holidayEntry("july4-" + year, "Independence Day", new Date(year, 6, 4), new Date(year, 6, 4), "holiday"));
    const j4Obs = observedDate(year, 6, 4);
    if (keyFromDate(j4Obs) !== keyFromDate(new Date(year, 6, 4))) {
      list.push(holidayEntry("july4-obs-" + year, "Independence Day (Observed)", j4Obs, j4Obs, "holiday"));
    }

    list.push(holidayEntry("labor-" + year, "Labor Day", nthWeekday(year, 8, 1, 1), nthWeekday(year, 8, 1, 1), "holiday"));
    list.push(holidayEntry("columbus-" + year, "Columbus Day / Indigenous Peoples' Day", nthWeekday(year, 9, 1, 2), nthWeekday(year, 9, 1, 2), "holiday"));
    list.push(holidayEntry("vet-" + year, "Veterans Day", new Date(year, 10, 11), new Date(year, 10, 11), "holiday"));
    const vetObs = observedDate(year, 10, 11);
    if (keyFromDate(vetObs) !== keyFromDate(new Date(year, 10, 11))) {
      list.push(holidayEntry("vet-obs-" + year, "Veterans Day (Observed)", vetObs, vetObs, "holiday"));
    }

    const thanksgiving = nthWeekday(year, 10, 4, 4);
    list.push(holidayEntry("thanksgiving-" + year, "Thanksgiving Day", thanksgiving, thanksgiving, "holiday"));
    list.push(holidayEntry("blackfriday-" + year, "Day After Thanksgiving", addDays(thanksgiving, 1), addDays(thanksgiving, 1), "holiday"));

    list.push(holidayEntry("xmas-" + year, "Christmas Day", new Date(year, 11, 25), new Date(year, 11, 25), "holiday"));
    const xmasObs = observedDate(year, 11, 25);
    if (keyFromDate(xmasObs) !== keyFromDate(new Date(year, 11, 25))) {
      list.push(holidayEntry("xmas-obs-" + year, "Christmas Day (Observed)", xmasObs, xmasObs, "holiday"));
    }

    // ── Typical Attender breaks (common US public calendar windows) ──
    // Winter Break: Dec 22 through Jan 2 (includes Christmas / New Year)
    list.push(holidayEntry("winter-" + year, "Winter Break", new Date(year, 11, 22), new Date(year + 1, 0, 2), "break"));

    // Spring Break: full week Mon–Fri of the 2nd Monday in March (very common timing)
    const springMon = nthWeekday(year, 2, 1, 2);
    list.push(holidayEntry("spring-" + year, "Spring Break", springMon, addDays(springMon, 4), "break"));

    // Thanksgiving Break: Mon–Fri of Thanksgiving week (many districts)
    const tgMon = addDays(thanksgiving, -3);
    list.push(holidayEntry("thanks-break-" + year, "Thanksgiving Break", tgMon, addDays(tgMon, 4), "break"));

    // Fall Break: mid-October Mon–Fri (common in many Southern / Midwestern districts)
    const fallMon = nthWeekday(year, 9, 1, 2); // week of Columbus Day
    list.push(holidayEntry("fall-" + year, "Fall Break", fallMon, addDays(fallMon, 4), "break"));

    // Summer Break: 2nd Monday in June → day before first Wednesday of August
    // Attender always starts on the first Wednesday of August
    const summerStart = nthWeekday(year, 5, 1, 2);
    const firstWedAug = nthWeekday(year, 7, 3, 1); // August = month index 7, Wednesday = 3
    const summerEnd = addDays(firstWedAug, -1);
    list.push(holidayEntry("summer-" + year, "Summer Break", summerStart, summerEnd, "break"));
    list.push(holidayEntry("firstday-" + year, "First Day of Attender", firstWedAug, firstWedAug, "observance", false));

    // ── Popular observances (on calendar; Attender usually still in session) ──
    list.push(holidayEntry("valentine-" + year, "Valentine's Day", new Date(year, 1, 14), new Date(year, 1, 14), "observance", false));
    list.push(holidayEntry("stpatrick-" + year, "St. Patrick's Day", new Date(year, 2, 17), new Date(year, 2, 17), "observance", false));
    list.push(holidayEntry("easter-" + year, "Easter Sunday", easterSunday(year), easterSunday(year), "observance", false));
    list.push(holidayEntry("mother-" + year, "Mother's Day", nthWeekday(year, 4, 0, 2), nthWeekday(year, 4, 0, 2), "observance", false));
    list.push(holidayEntry("father-" + year, "Father's Day", nthWeekday(year, 5, 0, 3), nthWeekday(year, 5, 0, 3), "observance", false));
    list.push(holidayEntry("halloween-" + year, "Halloween", new Date(year, 9, 31), new Date(year, 9, 31), "observance", false));
    list.push(holidayEntry("xeve-" + year, "Christmas Eve", new Date(year, 11, 24), new Date(year, 11, 24), "observance", false));
    list.push(holidayEntry("nye-" + year, "New Year's Eve", new Date(year, 11, 31), new Date(year, 11, 31), "observance", false));

    return list;
  }

  const HOLIDAYS_VERSION = 4;

  function buildDefaultHolidays() {
    const y = new Date().getFullYear();
    const map = {};
    [y - 1, y, y + 1].forEach((yr) => {
      holidaysForYear(yr).forEach((h) => {
        map[h.id] = h;
      });
    });
    return Object.values(map).sort((a, b) => a.start.localeCompare(b.start));
  }

  function ensureHolidays(data) {
    const needsRefresh =
      !Array.isArray(data.holidays) ||
      data.holidays.length === 0 ||
      data.holidaysVersion !== HOLIDAYS_VERSION;
    if (needsRefresh) {
      data.holidays = buildDefaultHolidays();
      data.holidaysVersion = HOLIDAYS_VERSION;
    }
    return data;
  }

  function migrateProfileDefaults(data) {
    if (!data.profile) return data;
    if (data.profile.name === "Entrepreneur") data.profile.name = "Nehemiyah";
    if (data.profile.gradeLevel === "Graduate / Founder") data.profile.gradeLevel = "Member";
    if (!data.profile.dob) data.profile.dob = "2006-12-31";
    if (
      !data.profile.schoolName ||
      data.profile.schoolName === "Home Enterprise Academy" ||
      data.profile.schoolName === "HOME ENTERPRISE ACADEMY" ||
      data.profile.schoolName === "WAKEUP TRAINER"
    ) {
      data.profile.schoolName = "SCHEDULE TRAINER";
    }
    if (data.settings) {
      if (
        !data.settings.brandOrg ||
        data.settings.brandOrg === "HOME ENTERPRISE ACADEMY" ||
        data.settings.brandOrg === "Home Enterprise Academy" ||
        data.settings.brandOrg === "WAKEUP TRAINER"
      ) {
        data.settings.brandOrg = "SCHEDULE TRAINER";
      }
    }
    if (data.credentials && data.credentials.username === "student") {
      data.credentials.username = "member";
    }
    if (data.session && data.session.username === "student") {
      data.session.username = "member";
    }
    return data;
  }

  function parseKey(key) {
    const [y, m, d] = key.split("-").map(Number);
    return new Date(y, m - 1, d, 12, 0, 0, 0);
  }

  function holidayOnDate(data, d) {
    const key = todayKey(d);
    const list = (data && data.holidays) || [];
    let best = null;
    let observance = null;
    for (let i = 0; i < list.length; i++) {
      const h = list[i];
      if (key >= h.start && key <= h.end) {
        if (h.closesSchool === false) {
          if (!observance) observance = h;
          continue;
        }
        // Prefer multi-day breaks over same-day holidays (e.g. Fall Break over Columbus Day)
        if (!best) {
          best = h;
        } else {
          const bestLen = best.start === best.end ? 0 : 1;
          const hLen = h.start === h.end ? 0 : 1;
          if (hLen > bestLen) best = h;
          else if (hLen === bestLen && h.type === "break" && best.type !== "break") best = h;
        }
      }
    }
    return best || observance;
  }

  function closesSchoolOn(data, d) {
    const hol = holidayOnDate(data, d);
    return !!(hol && hol.closesSchool !== false);
  }

  function isSimulatedActiveToday(data, d) {
    if (!data || !data.settings || !data.settings.simulateActiveDay) return false;
    return todayKey(d || new Date()) === todayKey();
  }

  function isWeatherCancelledToday(data, d) {
    if (!data || !data.settings || !data.settings.simulateWeatherCancel) return false;
    return todayKey(d || new Date()) === todayKey();
  }

  /** True when profile DOB matches today (month/day), or birthday simulation is on. */
  function isBirthdayToday(data, d) {
    if (!data) return false;
    if (data.settings && data.settings.simulateBirthday) return true;
    const dob = data.profile && data.profile.dob;
    if (!dob) return false;
    const m = String(dob).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return false;
    const now = d || new Date();
    return Number(m[2]) === now.getMonth() + 1 && Number(m[3]) === now.getDate();
  }

  /** True if attendance is expected (weekday and not a closing holiday/break). */
  function isSchoolDay(d, data) {
    if (isWeatherCancelledToday(data, d) && !isSimulatedActiveToday(data, d)) return false;
    if (isSimulatedActiveToday(data, d)) return true;
    if (!data || !data.settings) return isWorkDay(d, data);
    if (!isWorkDay(d, data.settings)) return false;
    if (closesSchoolOn(data, d)) return false;
    return true;
  }

  function clone(o) {
    return JSON.parse(JSON.stringify(o));
  }

  function save(data) {
    localStorage.setItem(KEY, JSON.stringify(data));
    persistToDisk(data);
  }

  function persistToDisk(data) {
    try {
      const payload = JSON.stringify({ data: data });
      fetch("/api/data", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
        keepalive: true
      }).catch(function () { /* offline / plain static host */ });
    } catch (e) { /* ignore */ }
  }

  function normalizeLoaded(rawObj) {
    let data;
    let needsSave = false;
    if (!rawObj || typeof rawObj !== "object" || !Object.keys(rawObj).length) {
      data = clone(DEFAULTS);
      needsSave = true;
    } else {
      data = deepMerge(clone(DEFAULTS), rawObj);
      needsSave =
        !Array.isArray(rawObj.holidays) ||
        rawObj.holidays.length === 0 ||
        rawObj.holidaysVersion !== HOLIDAYS_VERSION;
    }
    ensureHolidays(data);
    const beforeName = data.profile && data.profile.name;
    const beforeGrade = data.profile && data.profile.gradeLevel;
    const beforeSchool = data.profile && data.profile.schoolName;
    const beforeBrand = data.settings && data.settings.brandOrg;
    const beforeUser = data.credentials && data.credentials.username;
    migrateProfileDefaults(data);
    if (
      needsSave ||
      (data.profile && (
        data.profile.name !== beforeName ||
        data.profile.gradeLevel !== beforeGrade ||
        data.profile.schoolName !== beforeSchool
      )) ||
      (data.settings && data.settings.brandOrg !== beforeBrand) ||
      (data.credentials && data.credentials.username !== beforeUser)
    ) {
      save(data);
    } else {
      // keep localStorage mirror even when disk already had data
      localStorage.setItem(KEY, JSON.stringify(data));
    }
    return data;
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) {
        const d = clone(DEFAULTS);
        ensureHolidays(d);
        migrateProfileDefaults(d);
        return d;
      }
      return normalizeLoaded(JSON.parse(raw));
    } catch (e) {
      const d = clone(DEFAULTS);
      ensureHolidays(d);
      return d;
    }
  }

  /**
   * Prefer SAVE DATA from disk, then localStorage, then defaults.
   * Call once at page start: await SIS.hydrate()
   */
  function hydrate() {
    return fetch("/api/data", { cache: "no-store" })
      .then(function (res) {
        if (!res.ok) throw new Error("no api");
        return res.json();
      })
      .then(function (json) {
        const disk = (json && json.data) || {};
        const localRaw = localStorage.getItem(KEY);
        let local = {};
        try {
          local = localRaw ? JSON.parse(localRaw) : {};
        } catch (e) {
          local = {};
        }
        // Prefer disk when it has real content; else localStorage; merge local attendance into disk if disk empty attendance
        let chosen = disk;
        const diskEmpty = !disk || !Object.keys(disk).length || (!disk.profile && !disk.attendance);
        if (diskEmpty && local && Object.keys(local).length) {
          chosen = local;
        } else if (disk && local && local.attendance) {
          // merge any newer local attendance keys into disk
          chosen = deepMerge(clone(disk), { attendance: local.attendance });
          if (local.profile) chosen.profile = deepMerge(clone(disk.profile || {}), local.profile);
          if (local.settings) chosen.settings = deepMerge(clone(disk.settings || {}), local.settings);
          if (local.schedule) chosen.schedule = local.schedule;
          if (local.credentials) chosen.credentials = local.credentials;
          if (local.session) chosen.session = deepMerge(clone(disk.session || {}), local.session);
        }
        return normalizeLoaded(chosen);
      })
      .catch(function () {
        return load();
      });
  }

  function deepMerge(base, over) {
    for (const k of Object.keys(over)) {
      if (over[k] && typeof over[k] === "object" && !Array.isArray(over[k])) {
        base[k] = deepMerge(base[k] || {}, over[k]);
      } else {
        base[k] = over[k];
      }
    }
    return base;
  }

  function get() {
    return load();
  }

  function update(mutator) {
    const data = load();
    mutator(data);
    save(data);
    return data;
  }

  function todayKey(d) {
    const x = d || new Date();
    const y = x.getFullYear();
    const m = String(x.getMonth() + 1).padStart(2, "0");
    const day = String(x.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function parseTime(hhmm) {
    const [h, m] = hhmm.split(":").map(Number);
    return h * 60 + m;
  }

  function formatTime12(hhmm) {
    const [h, m] = hhmm.split(":").map(Number);
    const ampm = h >= 12 ? "PM" : "AM";
    const h12 = h % 12 || 12;
    return `${h12}:${String(m).padStart(2, "0")} ${ampm}`;
  }

  function minutesNow(d) {
    const x = d || new Date();
    return x.getHours() * 60 + x.getMinutes();
  }

  function isWorkDay(d, settings) {
    const day = (d || new Date()).getDay();
    return (settings.workDays || [1, 2, 3, 4, 5]).includes(day);
  }

  function dayName(d) {
    return ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][(d || new Date()).getDay()];
  }

  /** Resolve attendance for a date: present / late / absent / off / none */
  function resolveAttendance(data, dateKey) {
    const d = parseKey(dateKey);
    const simulating = isSimulatedActiveToday(data, d);
    const weatherCancel = isWeatherCancelledToday(data, d);

    if (weatherCancel && !simulating) {
      return { status: "off", label: "Weather cancellation (simulated)", weatherCancel: true };
    }

    if (!simulating) {
      const hol = holidayOnDate(data, d);
      if (hol && hol.closesSchool !== false) {
        return { status: "off", label: hol.name, holiday: hol };
      }
      if (!isWorkDay(d, data.settings)) return { status: "off", label: "Weekend" };
    }

    const rec = data.attendance[dateKey];
    if (rec && rec.status) {
      if (simulating && !rec.note) {
        return Object.assign({}, rec, { note: rec.note || "Simulated active day" });
      }
      return rec;
    }

    const today = todayKey();
    if (dateKey < today) {
      return { status: "absent", label: "Absent", auto: true };
    }
    if (dateKey === today) {
      const now = minutesNow();
      const end = parseTime(data.settings.dayEnd);
      if (now > end && !simulating) {
        return { status: "absent", label: "Absent", auto: true };
      }
      // When simulating after day-end, still allow check-in (don't auto-absent)
      if (now > end && simulating) {
        return { status: "none", label: "Not checked in (simulated day)" };
      }
      return { status: "none", label: simulating ? "Not checked in (simulated day)" : "Not checked in" };
    }
    return { status: "none", label: "Upcoming" };
  }

  function checkIn() {
    return update((data) => {
      const key = todayKey();
      const simulating = !!(data.settings && data.settings.simulateActiveDay);
      const weatherCancel = isWeatherCancelledToday(data);
      if (weatherCancel && !simulating) {
        throw new Error("No check-in today — weather cancellation (simulated).");
      }
      const hol = holidayOnDate(data, new Date());
      if (!simulating && hol && hol.closesSchool !== false) {
        throw new Error("No check-in today — " + hol.name + ".");
      }
      if (!simulating && !isWorkDay(new Date(), data.settings)) {
        throw new Error("Today is not a work day — weekends are free.");
      }
      if (data.attendance[key] && (data.attendance[key].status === "present" || data.attendance[key].status === "late")) {
        throw new Error("Already checked in for today.");
      }
      const now = new Date();
      const cutoff = parseTime(data.settings.dayStart);
      const mins = minutesNow(now);
      const status = mins <= cutoff ? "present" : "late";
      data.attendance[key] = {
        status,
        checkedInAt: now.toISOString(),
        note: simulating
          ? (status === "late" ? "Checked in late (simulated day)" : "On time (simulated day)")
          : (status === "late" ? "Checked in late" : "On time")
      };
    });
  }

  function currentPeriod(data, d) {
    const mins = minutesNow(d);
    const schedule = data.schedule || [];
    for (const block of schedule) {
      const s = parseTime(block.start);
      const e = parseTime(block.end);
      if (mins >= s && mins < e) return { block, state: "current" };
    }
    // next upcoming
    let next = null;
    for (const block of schedule) {
      if (parseTime(block.start) > mins) {
        next = block;
        break;
      }
    }
    if (next) return { block: next, state: "upcoming" };
    if (schedule.length) {
      const last = schedule[schedule.length - 1];
      if (mins >= parseTime(last.end)) return { block: last, state: "done" };
    }
    return { block: null, state: "none" };
  }

  function weekDates(around) {
    const d = around ? new Date(around) : new Date();
    const day = d.getDay();
    const mondayOffset = day === 0 ? -6 : 1 - day;
    const monday = new Date(d);
    monday.setDate(d.getDate() + mondayOffset);
    monday.setHours(12, 0, 0, 0);
    const days = [];
    for (let i = 0; i < 5; i++) {
      const x = new Date(monday);
      x.setDate(monday.getDate() + i);
      days.push(x);
    }
    return days;
  }

  function attendanceStats(data) {
    let present = 0, late = 0, absent = 0;
    const keys = Object.keys(data.attendance);
    for (const k of keys) {
      const s = data.attendance[k].status;
      if (s === "present") present++;
      else if (s === "late") late++;
      else if (s === "absent") absent++;
    }
    const now = new Date();
    for (let i = 0; i < 30; i++) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      if (!isSchoolDay(d, data)) continue;
      const key = todayKey(d);
      if (key === todayKey()) continue;
      if (!data.attendance[key]) absent++;
    }
    return { present, late, absent };
  }

  function reasonsForStatus(status) {
    if (status === "late") return LATE_REASONS.slice();
    if (status === "absent") return ABSENT_REASONS.slice();
    return [];
  }

  /** First Wednesday of August for the Attender year containing (or next after) date d. */
  function attenderYearStart(d) {
    const x = d || new Date();
    const start = nthWeekday(x.getFullYear(), 7, 3, 1);
    start.setHours(12, 0, 0, 0);
    return start;
  }

  /**
   * Late/absent Attender days that need (or already have) a reason.
   * Only counts days on/after this year's First Day of Attender (first Wednesday of August).
   * Before the year starts, pending is empty.
   */
  function listAttendanceReasonItems(data, lookbackDays) {
    const days = typeof lookbackDays === "number" ? lookbackDays : 120;
    const now = new Date();
    const today = todayKey(now);
    const yearStart = attenderYearStart(now);
    const yearStartKey = todayKey(yearStart);
    const pending = [];
    const completed = [];

    for (let i = 0; i < days; i++) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const key = todayKey(d);

      // Don't ask for reasons before this Attender year begins
      if (key < yearStartKey) {
        if (!(key === today && isSimulatedActiveToday(data, d))) continue;
      }

      if (!isSchoolDay(d, data)) continue;
      const resolved = resolveAttendance(data, key);
      if (resolved.status !== "late" && resolved.status !== "absent") continue;

      // Today's open check-in window: don't demand an absent reason yet
      if (key === today && resolved.status === "absent" && resolved.auto) {
        const mins = minutesNow(now);
        const end = parseTime(data.settings.dayEnd);
        if (mins <= end) continue;
      }

      const stored = (data.attendance && data.attendance[key]) || {};
      const item = {
        date: key,
        status: resolved.status,
        checkedInAt: stored.checkedInAt || resolved.checkedInAt || "",
        reasonId: stored.reasonId || "",
        reason: stored.reason || "",
        reasonOther: stored.reasonOther || "",
        reasonAt: stored.reasonAt || "",
        auto: !!(resolved.auto && !stored.status)
      };

      if (item.reasonId && item.reason) completed.push(item);
      else pending.push(item);
    }

    pending.sort((a, b) => b.date.localeCompare(a.date));
    completed.sort((a, b) => b.date.localeCompare(a.date));
    return { pending, completed };
  }

  function setAttendanceReason(dateKey, reasonId, otherText) {
    return update((data) => {
      const resolved = resolveAttendance(data, dateKey);
      if (resolved.status !== "late" && resolved.status !== "absent") {
        throw new Error("Only late or absent days need a reason.");
      }
      const options = reasonsForStatus(resolved.status);
      const opt = options.find((o) => o.id === reasonId);
      if (!opt) throw new Error("Pick a reason from the list.");

      let reasonLabel = opt.label;
      let reasonOther = "";
      if (opt.id === "other") {
        reasonOther = String(otherText || "").trim();
        if (!reasonOther) throw new Error("Type your reason for Other.");
        reasonLabel = reasonOther;
      }

      const existing = data.attendance[dateKey] || {};
      data.attendance[dateKey] = Object.assign({}, existing, {
        status: resolved.status,
        checkedInAt: existing.checkedInAt || resolved.checkedInAt || "",
        note: existing.note || resolved.note || (resolved.auto ? "Auto-marked" : ""),
        reasonId: opt.id,
        reason: reasonLabel,
        reasonOther: reasonOther,
        reasonAt: new Date().toISOString()
      });
    });
  }

  function clearAttendanceReason(dateKey) {
    return update((data) => {
      const existing = data.attendance[dateKey];
      if (!existing) return;
      delete existing.reasonId;
      delete existing.reason;
      delete existing.reasonOther;
      delete existing.reasonAt;
      // Keep status / check-in; day returns to "Needs a response"
      data.attendance[dateKey] = existing;
    });
  }

  /** Month grid weeks (Sun–Sat), each cell is a Date at noon. */
  function monthWeeks(year, monthIndex) {
    const first = new Date(year, monthIndex, 1, 12, 0, 0, 0);
    const start = addDays(first, -first.getDay());
    const weeks = [];
    let cursor = start;
    for (let w = 0; w < 6; w++) {
      const week = [];
      for (let i = 0; i < 7; i++) {
        week.push(new Date(cursor));
        cursor = addDays(cursor, 1);
      }
      weeks.push(week);
      if (cursor.getMonth() !== monthIndex && w >= 3) break;
    }
    return weeks;
  }

  /** Spans for one week row intersecting holidays (Spring Break–style banners). */
  function holidaySpansForWeek(weekDatesArr, holidays) {
    const spans = [];
    const weekStart = todayKey(weekDatesArr[0]);
    const weekEnd = todayKey(weekDatesArr[6]);
    (holidays || []).forEach((h) => {
      if (h.end < weekStart || h.start > weekEnd) return;
      let startCol = -1;
      let endCol = -1;
      for (let i = 0; i < 7; i++) {
        const k = todayKey(weekDatesArr[i]);
        if (k >= h.start && k <= h.end) {
          if (startCol < 0) startCol = i;
          endCol = i;
        }
      }
      if (startCol >= 0) {
        spans.push({
          name: h.name,
          type: h.type || "holiday",
          startCol,
          endCol,
          id: h.id
        });
      }
    });
    return spans.sort((a, b) => (b.endCol - b.startCol) - (a.endCol - a.startCol));
  }

  global.SIS = {
    get,
    update,
    save,
    load,
    hydrate,
    todayKey,
    parseTime,
    formatTime12,
    minutesNow,
    isWorkDay,
    isSchoolDay,
    isSimulatedActiveToday,
    isWeatherCancelledToday,
    isBirthdayToday,
    dayName,
    resolveAttendance,
    checkIn,
    currentPeriod,
    weekDates,
    attendanceStats,
    reasonsForStatus,
    listAttendanceReasonItems,
    attenderYearStart,
    setAttendanceReason,
    clearAttendanceReason,
    LATE_REASONS,
    ABSENT_REASONS,
    holidayOnDate,
    buildDefaultHolidays,
    monthWeeks,
    holidaySpansForWeek,
    parseKey,
    DEFAULT_SCHEDULE,
    KEY
  };
})(window);
