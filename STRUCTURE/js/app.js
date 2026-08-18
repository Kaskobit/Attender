/**
 * Attender — main SPA views (PowerSchool-leaning personal SIS)
 */
(function () {
  const BREADCRUMBS = {
    home: "Member > Member Portal",
    calendar: "Member > Calendar",
    attendance: "Member > My Attendance",
    reasons: "Member > Late & Absent Reasons",
    demographic: "Admin > Demographics",
    schedule: "Member > My Schedule",
    progress: "Admin > Attendance Summary",
    reportcard: "Admin > Week Report",
    settings: "Admin > Account Preferences"
  };

  const PAGE_TITLES = {
    home: "Member Portal",
    calendar: "Calendar",
    attendance: "My Attendance",
    reasons: "Late & Absent Reasons",
    demographic: "Demographics",
    schedule: "My Schedule",
    progress: "Attendance Summary",
    reportcard: "Week Report",
    settings: "Account Preferences"
  };

  let tickTimer = null;
  let bellTimer = null;
  let lastBellKey = "";
  let bellUnlocked = false;
  let calCursor = { y: new Date().getFullYear(), m: new Date().getMonth() };
  let calTab = "breaks"; // month | breaks | week
  let calSelectedKey = null;
  let reasonTab = "pending"; // pending | completed

  function requireAuth() {
    const d = SIS.get();
    if (!d.session.loggedIn) {
      location.href = "index.html";
      return false;
    }
    return true;
  }

  function statusClass(status) {
    if (status === "present") return "status-present";
    if (status === "late") return "status-late";
    if (status === "absent") return "status-absent";
    if (status === "off") return "status-off";
    return "status-empty";
  }

  function statusLetter(status) {
    if (status === "present") return "P";
    if (status === "late") return "L";
    if (status === "absent") return "A";
    if (status === "off") return "—";
    return "";
  }

  function statusLabel(status, detail) {
    if (detail && status === "off") return detail;
    if (status === "present") return "Present (on time)";
    if (status === "late") return "Late check-in";
    if (status === "absent") return "Absent";
    if (status === "off") return "Off / Weekend";
    return "Not checked in";
  }

  function fmtClock(d) {
    return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }

  function fmtDateLong(d) {
    return d.toLocaleDateString([], { weekday: "long", year: "numeric", month: "long", day: "numeric" });
  }

  function colorClass(c) {
    return "color-" + (c || "default");
  }

  const MEMBER_PAGES = ["home", "calendar", "attendance", "schedule", "reasons"];
  const MEMBER_NAV = [
    { page: "home", label: "Today" },
    { page: "calendar", label: "Calendar" },
    { page: "attendance", label: "Attendance" },
    { page: "reasons", label: "Reasons" },
    { page: "schedule", label: "Schedule" }
  ];
  const ADMIN_NAV = `
      <div class="nav-section">
        <div class="nav-section-title">Member Tools</div>
        <a href="#home" data-page="home">Member Portal</a>
        <a href="#attendance" data-page="attendance">My Attendance</a>
        <a href="#reasons" data-page="reasons">Late &amp; Absent Reasons</a>
        <a href="#schedule" data-page="schedule">My Schedule</a>
        <a href="#calendar" data-page="calendar">Calendar</a>
      </div>
      <div class="nav-section">
        <div class="nav-section-title">Admin</div>
        <a href="#demographic" data-page="demographic">Demographics</a>
        <a href="#progress" data-page="progress">Attendance Summary</a>
        <a href="#reportcard" data-page="reportcard">Week Report</a>
        <a href="#settings" data-page="settings">Account Preferences</a>
      </div>`;

  function getViewMode() {
    const d = SIS.get();
    return (d.session && d.session.viewMode) === "admin" ? "admin" : "member";
  }

  function setViewMode(mode) {
    SIS.update((d) => {
      d.session.viewMode = mode === "admin" ? "admin" : "member";
    });
    applyViewMode();
    location.hash = "#home";
    route();
  }

  function applyViewMode() {
    const mode = getViewMode();
    document.body.classList.toggle("mode-member", mode === "member");
    document.body.classList.toggle("mode-admin", mode === "admin");
    const adminBtn = document.getElementById("modeAdmin");
    const memberBtn = document.getElementById("modeMember");
    if (adminBtn) adminBtn.classList.toggle("active", mode === "admin");
    if (memberBtn) memberBtn.classList.toggle("active", mode === "member");
    const sidebar = document.getElementById("sidebar");
    if (sidebar) {
      if (mode === "admin") {
        sidebar.innerHTML = ADMIN_NAV;
        sidebar.classList.remove("hidden");
      } else {
        sidebar.innerHTML = "";
        sidebar.classList.add("hidden");
      }
    }
    const sub = document.getElementById("memberSubnav");
    if (sub) {
      if (mode === "member") {
        const pendingCount = (SIS.listAttendanceReasonItems(SIS.get()).pending || []).length;
        sub.innerHTML = MEMBER_NAV.map((item) => {
          const badge =
            item.page === "reasons" && pendingCount
              ? ` <span class="nav-badge">${pendingCount}</span>`
              : "";
          return `<a href="#${item.page}" data-page="${item.page}">${item.label}${badge}</a>`;
        }).join("");
        sub.classList.remove("hidden");
      } else {
        sub.innerHTML = "";
        sub.classList.add("hidden");
      }
    }
  }

  /* ── Shell ── */
  function refreshShell() {
    const d = SIS.get();
    document.getElementById("welcomeName").textContent = d.session.username || d.profile.name;
    const nameEl = document.getElementById("headerStudentName");
    if (nameEl) nameEl.textContent = d.profile.name;
    const cake = document.getElementById("headerBirthdayCake");
    if (cake) {
      const bday = SIS.isBirthdayToday(d);
      cake.classList.toggle("hidden", !bday);
      cake.title = d.settings && d.settings.simulateBirthday
        ? "Happy Birthday! (simulated)"
        : "Happy Birthday!";
    }
    const metaEl = document.getElementById("headerStudentMeta");
    if (metaEl) {
      metaEl.textContent = `${d.profile.schoolName} · ${d.profile.sessionLabel} · #${d.profile.studentNumber}`;
    }
    const stu = document.getElementById("studentSelect");
    if (stu) stu.textContent = `${d.profile.name} (${d.profile.studentNumber})`;
    const sess = document.getElementById("sessionSelect");
    if (sess) sess.textContent = `${d.profile.schoolName} | ${d.profile.sessionLabel}`;
    applyViewMode();
  }

  function setActiveNav(page) {
    document.querySelectorAll(".sidebar a").forEach((a) => {
      a.classList.toggle("active", a.dataset.page === page);
    });
    document.querySelectorAll("#memberSubnav a").forEach((a) => {
      a.classList.toggle("active", a.dataset.page === page);
    });
    const title = document.getElementById("pageTitle");
    const crumb = document.getElementById("breadcrumb");
    if (getViewMode() === "member") {
      if (title) title.textContent = page === "home" ? "Today" : (PAGE_TITLES[page] || page);
      if (crumb) crumb.textContent = page === "home" ? "Member > Today" : (BREADCRUMBS[page] || page);
    } else {
      if (title) title.textContent = PAGE_TITLES[page] || page;
      if (crumb) crumb.textContent = BREADCRUMBS[page] || page;
    }
  }

  function route() {
    if (!requireAuth()) return;
    applyViewMode();
    let hash = (location.hash || "#home").replace("#", "");
    if (!BREADCRUMBS[hash]) hash = "home";
    if (getViewMode() === "member" && MEMBER_PAGES.indexOf(hash) === -1) {
      hash = "home";
      if (location.hash !== "#home") location.hash = "#home";
    }
    setActiveNav(hash);
    const view = document.getElementById("view");
    const renderers = {
      home: renderHome,
      calendar: renderCalendar,
      attendance: renderAttendance,
      reasons: renderReasons,
      demographic: renderDemographic,
      schedule: renderSchedule,
      progress: renderProgress,
      reportcard: renderWeekReport,
      settings: renderSettings
    };
    (renderers[hash] || renderHome)(view);
  }

  /* ── Weather alert banner ── */
  function applyAlertBanner(wx) {
    const banner = document.getElementById("alertBanner");
    if (!banner) return;
    const title = document.getElementById("alertBannerTitle");
    const detail = document.getElementById("alertBannerDetail");
    if (wx && wx.showBanner) {
      banner.classList.remove("hidden");
      if (title) title.textContent = wx.headline || "TORNADO WATCH";
      if (detail) detail.textContent = wx.detail || "";
      document.body.classList.add("has-alert-banner");
    } else {
      banner.classList.add("hidden");
      document.body.classList.remove("has-alert-banner");
    }
  }

  async function refreshWeather(force) {
    if (!window.Weather) return null;
    try {
      const wx = await Weather.refresh(!!force);
      applyAlertBanner(wx);
      return wx;
    } catch (e) {
      const wx = Weather.getCached();
      applyAlertBanner(wx);
      return wx;
    }
  }

  /* ── Home: Member day rail OR Admin portal ── */
  function renderCheckInBar(d, now, key, hol, work, att) {
    const simulating = SIS.isSimulatedActiveToday(d, now);
    const weatherCancel = SIS.isWeatherCancelledToday(d, now);
    if (weatherCancel && !simulating) {
      return `<div class="weekend-banner holiday-banner"><strong>Weather cancellation (simulated).</strong> Day off — no check-in required. Red banner is on.</div>`;
    }
    if (!simulating && hol && hol.closesSchool !== false) {
      return `<div class="weekend-banner holiday-banner"><strong>${escapeHtml(hol.name)}.</strong> Day off — no check-in required.</div>`;
    }
    if (!simulating && !SIS.isWorkDay(now, d.settings)) {
      return `<div class="weekend-banner"><strong>Weekend.</strong> No attendance required — you're free.</div>`;
    }
    const already = att.status === "present" || att.status === "late";
    return `
      <div class="checkin-bar">
        <div>
          <button class="btn btn-checkin" id="btnCheckIn" ${already ? "disabled" : ""}>
            ${already ? "Checked In" : "Check In"}
          </button>
        </div>
        <div>
          <div class="checkin-status-big">
            <span class="status-dot ${statusClass(att.status || "none")}">${statusLetter(att.status || "")}</span>
            ${statusLabel(att.status || "none", att.label)}
          </div>
          <div class="checkin-meta">
            ${simulating ? `<span class="alert-pill alert-pill-test" style="margin-right:8px">Simulated active day</span>` : ""}
            ${weatherCancel && simulating ? `<span class="alert-pill" style="margin-right:8px;background:#ffebee;color:#b71c1c">Weather banner on</span>` : ""}
            Day starts <strong>${SIS.formatTime12(d.settings.dayStart)}</strong>
            · Day ends <strong>${SIS.formatTime12(d.settings.dayEnd)}</strong>
            ${att.checkedInAt ? " · Checked in at <strong>" + new Date(att.checkedInAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) + "</strong>" : ""}
          </div>
        </div>
        <div class="clock-live" id="liveClock">${fmtClock(now)}</div>
      </div>`;
  }

  function bindCheckIn() {
    const btn = document.getElementById("btnCheckIn");
    if (!btn) return;
    btn.addEventListener("click", () => {
      try {
        SIS.checkIn();
        const d = SIS.get();
        const key = SIS.todayKey();
        const rec = d.attendance[key];
        if (rec && rec.status === "late" && !rec.reasonId) {
          location.hash = "#reasons";
          return;
        }
        route();
      } catch (err) {
        alert(err.message);
      }
    });
  }

  /** PowerSchool-style day timeline with live “now” marker */
  function renderDayRail(d, now, work, cur) {
    const mins = SIS.minutesNow(now);

    let nowDoing = "—";
    if (!work) nowDoing = "Off day";
    else if (cur.state === "current" && cur.block) nowDoing = cur.block.name;
    else if (cur.state === "upcoming" && cur.block) nowDoing = "Next: " + cur.block.name;
    else if (cur.state === "done") nowDoing = "Day complete";

    if (!work) {
      return `
        <div class="day-rail-wrap">
          <div class="day-rail-head">
            <span>${fmtDateLong(now)}</span>
            <span id="nowDoing">${escapeHtml(nowDoing)}</span>
          </div>
          <div class="weekend-banner" style="margin:12px">No blocks today.</div>
        </div>`;
    }

    const schedule = d.schedule || [];
    let nowInserted = false;
    const rows = [];

    schedule.forEach((b, idx) => {
      const s = SIS.parseTime(b.start);
      const e = SIS.parseTime(b.end);
      let state = "upcoming";
      if (mins >= s && mins < e) state = "current";
      else if (mins >= e) state = "past";

      // Insert now line before the first upcoming period (or inside current)
      if (!nowInserted && mins < s) {
        rows.push(`
          <div class="day-tl-now" id="dayNowLine">
            <div class="day-tl-now-label">Now · ${fmtClock(now)}</div>
            <div class="day-tl-now-rule"></div>
          </div>`);
        nowInserted = true;
      }

      const progress =
        state === "current" && e > s
          ? Math.max(0, Math.min(100, ((mins - s) / (e - s)) * 100))
          : 0;

      rows.push(`
        <div class="day-tl-item ${state}" data-id="${b.id}">
          <div class="day-tl-time">
            <span class="day-tl-start">${SIS.formatTime12(b.start)}</span>
            <span class="day-tl-end">${SIS.formatTime12(b.end)}</span>
          </div>
          <div class="day-tl-gutter">
            <span class="day-tl-dot"></span>
            ${idx < schedule.length - 1 ? '<span class="day-tl-stem"></span>' : ""}
          </div>
          <div class="day-tl-card ${colorClass(b.color)}">
            <div class="day-tl-card-inner">
              <div class="day-tl-period">BLOCK ${escapeHtml(b.period)}</div>
              <div class="day-tl-title">${escapeHtml(b.name)}</div>
              <div class="day-tl-meta">
                ${b.location ? `<span>${escapeHtml(b.location)}</span>` : ""}
                <span>${SIS.formatTime12(b.start)} – ${SIS.formatTime12(b.end)}</span>
              </div>
              ${state === "current" ? `<div class="day-tl-progress"><span style="width:${progress}%"></span></div>` : ""}
            </div>
          </div>
        </div>`);

      if (!nowInserted && state === "current") {
        // now line sits under current card edge via progress; also show marker after if near end
      }
    });

    if (!nowInserted && schedule.length) {
      const lastEnd = SIS.parseTime(schedule[schedule.length - 1].end);
      if (mins >= lastEnd) {
        rows.push(`
          <div class="day-tl-now" id="dayNowLine">
            <div class="day-tl-now-label">Now · ${fmtClock(now)} · Day complete</div>
            <div class="day-tl-now-rule"></div>
          </div>`);
      }
    }

    return `
      <div class="day-rail-wrap">
        <div class="day-rail-head">
          <span>${fmtDateLong(now)}</span>
          <span id="nowDoing">Now: ${escapeHtml(nowDoing)}</span>
        </div>
        <div class="day-timeline" id="dayRail">
          ${rows.join("")}
        </div>
      </div>`;
  }

  function renderHome(el) {
    const d = SIS.get();
    const now = new Date();
    const key = SIS.todayKey(now);
    const hol = SIS.holidayOnDate(d, now);
    const work = SIS.isSchoolDay(now, d);
    const att = SIS.resolveAttendance(d, key);
    const cur = SIS.currentPeriod(d, now);
    const checkinHtml = renderCheckInBar(d, now, key, hol, work, att);

    if (getViewMode() === "member") {
      const reasonLists = SIS.listAttendanceReasonItems(d);
      const pendingN = reasonLists.pending.length;
      const pendingBanner = pendingN
        ? `<div class="weekend-banner reason-pending-banner">
            <strong>${pendingN} day${pendingN === 1 ? "" : "s"} need a reason.</strong>
            Explain late or absent days.
            <a href="#reasons" class="btn btn-primary" style="margin-left:10px">Answer now</a>
          </div>`
        : "";
      el.innerHTML = `
        <div class="member-today">
          ${pendingBanner}
          ${checkinHtml}
          ${renderDayRail(d, now, work, cur)}
        </div>`;
      bindCheckIn();
      startMinuteTick(() => route());
      return;
    }

    // Admin portal (fuller tools on home)
    const wxCached = window.Weather ? Weather.getCached() : { alerts: [], error: null, place: null };
    const addr = window.Weather ? Weather.addressQuery(d.profile) : "";
    const alertRows = (wxCached.alerts || []).map((a) =>
      `<tr>
        <td>${escapeHtml(a.event)}</td>
        <td>${escapeHtml(a.severity || "—")}</td>
        <td>${escapeHtml((a.headline || "").slice(0, 120))}</td>
      </tr>`
    ).join("");

    el.innerHTML = `
      <div class="student-portal">
        <p class="portal-lead">Admin overview — member check-in, live day, and weather alerts.</p>
        <div class="portal-grid">
          <div class="portal-main">
            ${checkinHtml}
            ${renderDayRail(d, now, work, cur)}
          </div>
          <aside class="portal-side">
            <div class="panel">
              <div class="panel-title">Alerts</div>
              <div class="panel-body" id="alertsPanel">
                <div class="alert-status" id="alertStatus">
                  <div class="checkin-meta">Checking NWS for your area…</div>
                </div>
                <table class="data-table" style="margin-top:10px" id="alertsTable">
                  <thead><tr><th>Event</th><th>Severity</th><th>Headline</th></tr></thead>
                  <tbody id="alertsBody">
                    ${alertRows || "<tr><td colspan=3>No severe alerts loaded yet.</td></tr>"}
                  </tbody>
                </table>
                <p class="checkin-meta" style="margin-top:8px">
                  Address: <strong id="wxPlace">${escapeHtml(addr || "Set address in Account Preferences")}</strong>
                </p>
                <button type="button" class="btn btn-secondary" id="btnRefreshWx" style="margin-top:8px">Refresh Weather</button>
              </div>
            </div>
          </aside>
        </div>
      </div>`;

    bindCheckIn();
    const btnWx = document.getElementById("btnRefreshWx");
    if (btnWx) btnWx.addEventListener("click", () => updateAlertsPanel(true));
    updateAlertsPanel(false);
    startMinuteTick(() => route());
  }

  async function updateAlertsPanel(force) {
    const status = document.getElementById("alertStatus");
    const body = document.getElementById("alertsBody");
    const place = document.getElementById("wxPlace");
    if (status) status.innerHTML = `<div class="checkin-meta">${force ? "Refreshing…" : "Checking NWS…"}</div>`;
    const wx = await refreshWeather(force);
    applyAlertBanner(wx);

    if (place) place.textContent = wx.place || Weather.addressQuery(SIS.get().profile) || "Set address in Account Preferences";

    if (status) {
      if (wx.test) {
        status.innerHTML = `<div class="alert-pill alert-pill-test">TEST MODE — Tornado Watch banner is forced on</div>`;
      } else if (wx.realWatch) {
        status.innerHTML = `<div class="alert-pill alert-pill-danger">Active Tornado Watch for your area</div>`;
      } else if (wx.error) {
        status.innerHTML = `<div class="alert-pill alert-pill-warn">${escapeHtml(wx.error)}</div>`;
      } else {
        status.innerHTML = `<div class="checkin-meta">Last check: ${wx.fetchedAt ? new Date(wx.fetchedAt).toLocaleTimeString() : "—"}</div>`;
      }
    }

    if (body) {
      const rows = (wx.alerts || []).map((a) =>
        `<tr>
          <td>${escapeHtml(a.event)}</td>
          <td>${escapeHtml(a.severity || "—")}</td>
          <td>${escapeHtml((a.headline || "").slice(0, 120))}</td>
        </tr>`
      ).join("");
      body.innerHTML = rows || "<tr><td colspan=3>No active severe alerts for this location.</td></tr>";
    }
  }

  /* ── Calendar: traditional month + breaks + week periods ── */
  function renderCalendar(el) {
    const d = SIS.get();
    const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

    el.innerHTML = `
      <div class="cal-tabs">
        <button type="button" class="cal-tab ${calTab === "month" ? "active" : ""}" data-caltab="month">Month</button>
        <button type="button" class="cal-tab ${calTab === "breaks" ? "active" : ""}" data-caltab="breaks">Breaks &amp; Holidays</button>
        <button type="button" class="cal-tab ${calTab === "week" ? "active" : ""}" data-caltab="week">This Week</button>
      </div>
      <div id="calBody"></div>
    `;

    el.querySelectorAll("[data-caltab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        calTab = btn.dataset.caltab;
        route();
      });
    });

    const body = el.querySelector("#calBody");
    if (calTab === "week") {
      renderWeekPeriods(body, d);
      startMinuteTick(() => route());
      return;
    }
    if (calTab === "breaks") {
      renderBreaksCalendar(body, d, monthNames);
      return;
    }
    renderTraditionalMonth(body, d, monthNames);
  }

  function bindCalNav() {
    document.getElementById("calPrev").onclick = () => {
      calCursor.m -= 1;
      if (calCursor.m < 0) { calCursor.m = 11; calCursor.y -= 1; }
      route();
    };
    document.getElementById("calNext").onclick = () => {
      calCursor.m += 1;
      if (calCursor.m > 11) { calCursor.m = 0; calCursor.y += 1; }
      route();
    };
    document.getElementById("calToday").onclick = () => {
      const n = new Date();
      calCursor = { y: n.getFullYear(), m: n.getMonth() };
      calSelectedKey = SIS.todayKey(n);
      route();
    };
  }

  function renderTraditionalMonth(body, d, monthNames) {
    const y = calCursor.y;
    const m = calCursor.m;
    const todayKey = SIS.todayKey();
    if (!calSelectedKey) calSelectedKey = todayKey;
    const weeks = SIS.monthWeeks(y, m);

    const weekRows = weeks.map((week) => {
      const daysHtml = week.map((day) => {
        const key = SIS.todayKey(day);
        const inMonth = day.getMonth() === m;
        const isToday = key === todayKey;
        const selected = key === calSelectedKey;
        const hol = SIS.holidayOnDate(d, day);
        const att = SIS.resolveAttendance(d, key);
        let cls = "trad-day";
        if (!inMonth) cls += " other-month";
        if (isToday) cls += " is-today";
        if (selected) cls += " is-selected";
        if (hol) cls += " is-holiday";
        if (day.getDay() === 0 || day.getDay() === 6) cls += " is-weekend";

        const events = [];
        if (hol) {
          if (hol.type === "break") {
            events.push(`<span class="trad-event ev-break">${escapeHtml(hol.name)}</span>`);
          } else if (hol.closesSchool === false || hol.type === "observance") {
            events.push(`<span class="trad-event ev-observe">${escapeHtml(hol.name)}</span>`);
          } else {
            events.push(`<span class="trad-event ev-holiday">${escapeHtml(hol.name)}</span>`);
          }
        } else if (SIS.isWorkDay(day, d.settings) && inMonth) {
          if (att.status === "present") events.push(`<span class="trad-event ev-att-present">Present</span>`);
          else if (att.status === "late") events.push(`<span class="trad-event ev-att-late">Late</span>`);
          else if (att.status === "absent") events.push(`<span class="trad-event ev-att-absent">Absent</span>`);
          else if (key === todayKey) events.push(`<span class="trad-event ev-off">Attender day</span>`);
        } else if ((day.getDay() === 0 || day.getDay() === 6) && inMonth) {
          events.push(`<span class="trad-event ev-off">Weekend</span>`);
        }

        return `
          <div class="${cls}" data-date="${key}" role="button" tabindex="0">
            <div class="trad-daynum"><span class="trad-daynum-badge">${day.getDate()}</span></div>
            ${events.join("")}
          </div>`;
      }).join("");
      return `<div class="trad-week">${daysHtml}</div>`;
    }).join("");

    const selectedDate = SIS.parseKey(calSelectedKey);
    const selHol = SIS.holidayOnDate(d, selectedDate);
    const selAtt = SIS.resolveAttendance(d, calSelectedKey);
    const isSchool = SIS.isSchoolDay(selectedDate, d);
    let detailBody = "";
    if (selHol) {
      if (selHol.closesSchool === false) {
        detailBody = `<p><strong>${escapeHtml(selHol.name)}</strong> — observance (Attender day still counts).</p>`;
      } else {
        detailBody = `<p><strong>${escapeHtml(selHol.name)}</strong> — no attendance required.</p>
          <p style="color:#666;margin-top:6px">${selHol.start === selHol.end ? selHol.start : selHol.start + " → " + selHol.end}</p>`;
      }
    } else if (!SIS.isWorkDay(selectedDate, d.settings)) {
      detailBody = `<p>Weekend — you're off.</p>`;
    } else {
      detailBody = `<p>Status: <strong>${statusLabel(selAtt.status, selAtt.label)}</strong></p>`;
      if (selAtt.checkedInAt) {
        detailBody += `<p style="margin-top:6px">Checked in at ${new Date(selAtt.checkedInAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</p>`;
      }
      if (isSchool && calSelectedKey === todayKey) {
        detailBody += `<p style="margin-top:8px;color:#666">Use Home or Grades and Attendance to check in.</p>`;
      }
      if (isSchool) {
        const periods = (d.schedule || []).map((b) =>
          `<li>${escapeHtml(b.period)} · ${escapeHtml(b.name)} · ${SIS.formatTime12(b.start)}–${SIS.formatTime12(b.end)}</li>`
        ).join("");
        detailBody += `<p style="margin-top:10px;font-weight:600">Blocks</p><ul style="margin:6px 0 0 18px;line-height:1.5">${periods}</ul>`;
      }
    }

    body.innerHTML = `
      <div class="cal-nav">
        <button type="button" class="btn btn-secondary" id="calPrev">‹ Prev</button>
        <h2 class="cal-month-title">${monthNames[m]} ${y}</h2>
        <button type="button" class="btn btn-secondary" id="calNext">Next ›</button>
        <button type="button" class="btn btn-secondary" id="calToday">Today</button>
      </div>
      <div class="trad-cal">
        <div class="cal-head">
          <div>Sun</div><div>Mon</div><div>Tue</div><div>Wed</div><div>Thu</div><div>Fri</div><div>Sat</div>
        </div>
        ${weekRows}
      </div>
      <div class="legend" style="margin-top:12px">
        <div class="legend-item"><span class="trad-event ev-holiday" style="margin:0">Holiday</span></div>
        <div class="legend-item"><span class="trad-event ev-break" style="margin:0">Break</span></div>
        <div class="legend-item"><span class="trad-event ev-observe" style="margin:0">Observance</span></div>
        <div class="legend-item"><span class="trad-event ev-att-present" style="margin:0">Present</span></div>
        <div class="legend-item"><span class="trad-event ev-att-late" style="margin:0">Late</span></div>
        <div class="legend-item"><span class="trad-event ev-att-absent" style="margin:0">Absent</span></div>
      </div>
      <div class="cal-day-detail">
        <div class="cal-day-detail-head">${fmtDateLong(selectedDate)}</div>
        <div class="cal-day-detail-body">${detailBody}</div>
      </div>
    `;

    bindCalNav();
    body.querySelectorAll(".trad-day[data-date]").forEach((cell) => {
      cell.addEventListener("click", () => {
        calSelectedKey = cell.getAttribute("data-date");
        route();
      });
    });
  }

  function renderBreaksCalendar(body, d, monthNames) {
    const y = calCursor.y;
    const m = calCursor.m;
    const todayKey = SIS.todayKey();
    const weeks = SIS.monthWeeks(y, m);

    const weekRows = weeks.map((week) => {
      const spans = SIS.holidaySpansForWeek(week, d.holidays);
      const multiSpans = spans.filter((s) => s.endCol > s.startCol);
      const coveredCols = {};
      multiSpans.forEach((s) => {
        for (let c = s.startCol; c <= s.endCol; c++) coveredCols[c] = true;
      });

      const daysHtml = week.map((day, dayIdx) => {
        const key = SIS.todayKey(day);
        const inMonth = day.getMonth() === m;
        const isToday = key === todayKey;
        const dayHolidays = (d.holidays || []).filter((h) => key >= h.start && key <= h.end);
        const singleOnly = dayHolidays.find((h) => h.start === h.end);
        const underSpan = !!coveredCols[dayIdx];
        // Avoid colliding with multi-day break banners (e.g. Columbus Day under Fall Break)
        const showLabel = !!(singleOnly && inMonth && !underSpan);
        let cls = "cal-day";
        if (!inMonth) cls += " other-month";
        if (isToday) cls += " is-today";
        if (dayHolidays.length) cls += " is-holiday";
        if (day.getDay() === 0 || day.getDay() === 6) cls += " is-weekend";
        return `
          <div class="${cls}" data-date="${key}">
            <div class="cal-daynum">${day.getDate()}</div>
            ${showLabel ? `<div class="cal-day-label">${escapeHtml(singleOnly.name)}</div>` : ""}
          </div>`;
      }).join("");

      const spanHtml = multiSpans.map((s) => {
        const colStart = s.startCol + 1;
        const colEnd = s.endCol + 2;
        const kind = s.type === "break" ? "break" : "holiday";
        return `<div class="cal-span cal-span-${kind}" style="grid-column: ${colStart} / ${colEnd}">${escapeHtml(s.name)}</div>`;
      }).join("");

      return `
        <div class="cal-week">
          <div class="cal-week-days">${daysHtml}</div>
          <div class="cal-week-spans">${spanHtml}</div>
        </div>`;
    }).join("");

    const upcoming = (d.holidays || [])
      .filter((h) => h.end >= todayKey)
      .slice(0, 8)
      .map((h) => {
        const range = h.start === h.end ? h.start : `${h.start} → ${h.end}`;
        return `<tr><td>${escapeHtml(h.name)}</td><td>${range}</td><td>${h.type === "break" ? "Break" : h.type === "observance" ? "Observance" : "Holiday"}</td></tr>`;
      })
      .join("");

    body.innerHTML = `
      <div class="cal-nav">
        <button type="button" class="btn btn-secondary" id="calPrev">‹ Prev</button>
        <h2 class="cal-month-title">${monthNames[m].toUpperCase()} ${y}</h2>
        <button type="button" class="btn btn-secondary" id="calNext">Next ›</button>
        <button type="button" class="btn btn-secondary" id="calToday">Today</button>
      </div>
      <p style="margin-bottom:8px;color:#555">Attender calendar — multi-day breaks span the week (like a lunch menu).</p>
      <div class="school-cal">
        <div class="cal-head">
          <div>Sun</div><div>Mon</div><div>Tue</div><div>Wed</div><div>Thu</div><div>Fri</div><div>Sat</div>
        </div>
        ${weekRows}
      </div>
      <h3 style="margin:16px 0 8px;font-size:14px;color:var(--blue-header)">Upcoming Holidays &amp; Breaks</h3>
      <table class="data-table">
        <thead><tr><th>Name</th><th>Dates</th><th>Type</th></tr></thead>
        <tbody>${upcoming || "<tr><td colspan=3>No upcoming holidays on file.</td></tr>"}</tbody>
      </table>
    `;
    bindCalNav();
  }

  function renderWeekPeriods(el, d) {
    const days = SIS.weekDates();
    const todayKey = SIS.todayKey();
    const nowMins = SIS.minutesNow();

    const cols = days.map((day) => {
      const key = SIS.todayKey(day);
      const isToday = key === todayKey;
      const name = ["Mon", "Tue", "Wed", "Thu", "Fri"][day.getDay() - 1] || SIS.dayName(day).slice(0, 3);
      const hol = SIS.holidayOnDate(d, day);
      let insertedNow = false;
      let blocks;
      if (hol) {
        blocks = `<div class="week-block color-special"><div class="wb-title">${escapeHtml(hol.name)}</div><div class="wb-time">No Attender</div></div>`;
      } else {
        blocks = (d.schedule || []).map((b) => {
          let nowLine = "";
          if (isToday && !insertedNow && nowMins < SIS.parseTime(b.start)) {
            nowLine = '<div class="now-line" title="Now"></div>';
            insertedNow = true;
          }
          const html = `${nowLine}
            <div class="week-block ${colorClass(b.color)}">
              <div class="wb-title">${escapeHtml(b.period)} | ${escapeHtml(b.name)}</div>
              <div class="wb-time">${SIS.formatTime12(b.start)} – ${SIS.formatTime12(b.end)}</div>
            </div>`;
          if (isToday && !insertedNow && nowMins >= SIS.parseTime(b.start) && nowMins < SIS.parseTime(b.end)) {
            insertedNow = true;
            return html + '<div class="now-line" title="Now"></div>';
          }
          return html;
        }).join("");
      }
      const att = SIS.resolveAttendance(d, key);
      return `
        <div class="week-day">
          <div class="week-day-head ${isToday ? "today-head" : ""}">
            ${name} ${day.getMonth() + 1}/${day.getDate()}
            <span class="status-dot ${statusClass(att.status)}" style="margin-left:6px;font-size:9px">${statusLetter(att.status)}</span>
          </div>
          <div class="week-day-body">${blocks}</div>
        </div>`;
    }).join("");

    el.innerHTML = `
      <p style="margin-bottom:8px;color:#555">BLOCK schedule for this week. Holidays replace blocks on off days.</p>
      <div class="week-grid">${cols}</div>
    `;
  }

  /* ── Attendance ── */
  function renderAttendance(el) {
    const d = SIS.get();
    const now = new Date();
    const key = SIS.todayKey(now);
    const att = SIS.resolveAttendance(d, key);
    const work = SIS.isSchoolDay(now, d);
    const hol = SIS.holidayOnDate(d, now);
    const stats = SIS.attendanceStats(d);

    const already = att.status === "present" || att.status === "late";

    // Build last 2 weeks Mon–Fri grid (PowerSchool-ish) — include holidays as rows
    const rows = [];
    for (let i = 13; i >= 0; i--) {
      const day = new Date(now);
      day.setDate(now.getDate() - i);
      if (!SIS.isWorkDay(day, d.settings)) continue;
      const k = SIS.todayKey(day);
      const r = SIS.resolveAttendance(d, k);
      rows.push(`
        <tr>
          <td>${SIS.dayName(day)}</td>
          <td>${k}</td>
          <td><span class="att-cell ${statusClass(r.status)}">${statusLetter(r.status)}</span> ${statusLabel(r.status, r.label)}</td>
          <td>${r.checkedInAt ? new Date(r.checkedInAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "—"}</td>
          <td>${escapeHtml(r.reason || r.note || (r.holiday ? r.holiday.name : (r.auto ? "Auto-marked" : "")) || (r.status === "late" || r.status === "absent" ? "Reason needed" : ""))}</td>
        </tr>`);
    }

    // This week / last week M T W H F cells
    const thisWeek = SIS.weekDates(now);
    const lastWeekAnchor = new Date(now);
    lastWeekAnchor.setDate(now.getDate() - 7);
    const lastWeek = SIS.weekDates(lastWeekAnchor);

    function weekCells(days) {
      return days.map((day) => {
        const k = SIS.todayKey(day);
        const r = SIS.resolveAttendance(d, k);
        return `<td style="text-align:center"><span class="att-cell ${statusClass(r.status)}">${statusLetter(r.status)}</span></td>`;
      }).join("");
    }

    el.innerHTML = `
      <div class="stat-row">
        <div class="stat-box"><div class="num" style="color:var(--green-present)">${stats.present}</div><div class="lbl">Present</div></div>
        <div class="stat-box"><div class="num" style="color:var(--yellow-late)">${stats.late}</div><div class="lbl">Late</div></div>
        <div class="stat-box"><div class="num" style="color:var(--red-absent)">${stats.absent}</div><div class="lbl">Absences</div></div>
      </div>

      ${work && getViewMode() === "admin" ? `
      <div class="checkin-bar">
        <button class="btn btn-checkin" id="btnCheckIn2" ${already ? "disabled" : ""}>${already ? "Checked In" : "Check In"}</button>
        <div>
          <div class="checkin-status-big">
            <span class="status-dot ${statusClass(att.status || "none")}">${statusLetter(att.status || "")}</span>
            Today: ${statusLabel(att.status || "none", att.label)}
          </div>
          <div class="checkin-meta">Must check in by <strong>${SIS.formatTime12(d.settings.dayStart)}</strong> for Present (green). After that = Late (yellow). No check-in = Absent (red).</div>
        </div>
      </div>` : work ? `
      <div class="checkin-bar">
        <div>
          <div class="checkin-status-big">
            <span class="status-dot ${statusClass(att.status || "none")}">${statusLetter(att.status || "")}</span>
            Today: ${statusLabel(att.status || "none", att.label)}
          </div>
          <div class="checkin-meta">Check in from <strong>Today</strong>. Present before <strong>${SIS.formatTime12(d.settings.dayStart)}</strong>.</div>
        </div>
      </div>` : `<div class="weekend-banner ${hol ? "holiday-banner" : ""}"><strong>${hol ? escapeHtml(hol.name) : "Off day"}.</strong> Attendance not required.</div>`}

      <h3 style="margin:14px 0 8px;font-size:14px;color:var(--blue-header)">Attendance By Day</h3>
      <table class="data-table">
        <thead>
          <tr>
            <th rowspan="2">Exp</th>
            <th colspan="5">Last Week</th>
            <th colspan="5">This Week</th>
            <th rowspan="2">Focus</th>
            <th rowspan="2">Absences</th>
            <th rowspan="2">Late</th>
          </tr>
          <tr>
            <th>M</th><th>T</th><th>W</th><th>H</th><th>F</th>
            <th>M</th><th>T</th><th>W</th><th>H</th><th>F</th>
          </tr>
        </thead>
        <tbody>
          ${(d.schedule || []).map((b) => `
            <tr>
              <td>${escapeHtml(b.period)}</td>
              ${weekCells(lastWeek)}
              ${weekCells(thisWeek)}
              <td><strong>${escapeHtml(b.name)}</strong><br><span style="color:#666">${escapeHtml(b.location || "")} · ${SIS.formatTime12(b.start)}–${SIS.formatTime12(b.end)}</span></td>
              <td style="text-align:center">${stats.absent}</td>
              <td style="text-align:center">${stats.late}</td>
            </tr>`).join("")}
        </tbody>
      </table>

      <h3 style="margin:18px 0 8px;font-size:14px;color:var(--blue-header)">Recent History</h3>
      <table class="data-table">
        <thead>
          <tr><th>Day</th><th>Date</th><th>Status</th><th>Check-in Time</th><th>Note</th></tr>
        </thead>
        <tbody>${rows.join("") || "<tr><td colspan=5>No weekday history yet.</td></tr>"}</tbody>
      </table>
    `;

    const btn = document.getElementById("btnCheckIn2");
    if (btn) {
      btn.addEventListener("click", () => {
        try {
          SIS.checkIn();
          route();
        } catch (err) {
          alert(err.message);
        }
      });
    }
  }

  /* ── Late / Absent reasons (member answers) ── */
  function renderReasons(el) {
    const d = SIS.get();
    const lists = SIS.listAttendanceReasonItems(d);
    const editingKey = el.getAttribute("data-editing") || "";
    if (reasonTab !== "pending" && reasonTab !== "completed") reasonTab = "pending";

    function cardHtml(item, mode) {
      const isLate = item.status === "late";
      const question = isLate ? "Why were you late?" : "Why were you absent?";
      const options = SIS.reasonsForStatus(item.status);
      const isEditing = mode === "pending" || editingKey === item.date;
      const dateLabel = fmtDateLong(SIS.parseKey(item.date));
      const statusTxt = isLate ? "Late" : "Absent";

      if (!isEditing && mode === "completed") {
        return `
          <div class="reason-card reason-card-done" data-date="${escapeAttr(item.date)}">
            <div class="reason-card-head">
              <strong>${escapeHtml(dateLabel)}</strong>
              <span class="att-cell ${statusClass(item.status)}" style="margin-left:8px">${statusLetter(item.status)}</span>
              <span style="margin-left:6px">${statusTxt}</span>
            </div>
            <div class="reason-card-body">
              <div class="reason-answer"><strong>Your answer:</strong> ${escapeHtml(item.reason)}</div>
              <div class="form-actions">
                <button type="button" class="btn btn-secondary reason-edit-btn" data-date="${escapeAttr(item.date)}">Edit answer</button>
                <button type="button" class="btn btn-secondary reason-delete-btn" data-date="${escapeAttr(item.date)}">Delete</button>
              </div>
            </div>
          </div>`;
      }

      const otherOpen = item.reasonId === "other";
      const otherText =
        item.reasonId === "other"
          ? (item.reasonOther || (item.reason && item.reason !== "Other" ? item.reason : ""))
          : "";
      const choices = options.map((o) => {
        const checked = item.reasonId === o.id ? "checked" : "";
        return `
          <label class="reason-choice">
            <input type="radio" name="reason-${escapeAttr(item.date)}" value="${escapeAttr(o.id)}" ${checked} data-reason-other="${o.id === "other" ? "1" : "0"}" />
            <span>${escapeHtml(o.label)}</span>
          </label>`;
      }).join("");

      return `
        <div class="reason-card" data-date="${escapeAttr(item.date)}">
          <div class="reason-card-head">
            <strong>${escapeHtml(dateLabel)}</strong>
            <span class="att-cell ${statusClass(item.status)}" style="margin-left:8px">${statusLetter(item.status)}</span>
            <span style="margin-left:6px">${statusTxt}</span>
          </div>
          <div class="reason-card-body">
            <p class="reason-question">${question}</p>
            <div class="reason-choices">${choices}</div>
            <div class="reason-other-wrap ${otherOpen ? "" : "hidden"}" id="reasonOtherWrap-${escapeAttr(item.date)}">
              <label class="reason-other-label" for="reasonOther-${escapeAttr(item.date)}">Please explain</label>
              <input type="text" class="reason-other-input" id="reasonOther-${escapeAttr(item.date)}" maxlength="160" placeholder="Type your reason…" value="${escapeAttr(otherText)}" />
            </div>
            <div class="form-actions" style="margin-top:10px">
              <button type="button" class="btn btn-primary reason-save-btn" data-date="${escapeAttr(item.date)}">Save answer</button>
              ${mode === "completed" ? `<button type="button" class="btn btn-secondary reason-cancel-btn" data-date="${escapeAttr(item.date)}">Cancel</button>` : ""}
            </div>
            <div class="msg-err reason-msg" id="reasonMsg-${escapeAttr(item.date)}"></div>
          </div>
        </div>`;
    }

    const showingPending = reasonTab === "pending";
    const items = showingPending ? lists.pending : lists.completed;
    const mode = showingPending ? "pending" : "completed";
    const listHtml = items.length
      ? items.map((item) => cardHtml(item, mode)).join("")
      : `<p class="checkin-meta">${showingPending ? "No unanswered late or absent days." : "No completed answers yet."}</p>`;

    el.innerHTML = `
      <p class="portal-lead">Answer one multiple-choice question for each late or absent day. You can change an answer later.</p>
      <div class="cal-tabs reason-tabs">
        <button type="button" class="cal-tab ${showingPending ? "active" : ""}" data-reasontab="pending">Needs a response (${lists.pending.length})</button>
        <button type="button" class="cal-tab ${!showingPending ? "active" : ""}" data-reasontab="completed">Completed (${lists.completed.length})</button>
      </div>
      <div class="panel">
        <div class="panel-body reason-list">${listHtml}</div>
      </div>
    `;

    el.querySelectorAll("[data-reasontab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        reasonTab = btn.getAttribute("data-reasontab") === "completed" ? "completed" : "pending";
        el.removeAttribute("data-editing");
        renderReasons(el);
      });
    });

    el.querySelectorAll(".reason-card").forEach((card) => {
      const date = card.getAttribute("data-date");
      const wrap = document.getElementById("reasonOtherWrap-" + date);
      const otherInput = document.getElementById("reasonOther-" + date);
      card.querySelectorAll(`input[name="reason-${date}"]`).forEach((radio) => {
        radio.addEventListener("change", () => {
          const isOther = radio.value === "other" && radio.checked;
          if (wrap) wrap.classList.toggle("hidden", !isOther);
          if (isOther && otherInput) otherInput.focus();
        });
      });
    });

    el.querySelectorAll(".reason-save-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const date = btn.getAttribute("data-date");
        const picked = el.querySelector(`input[name="reason-${date}"]:checked`);
        const msg = document.getElementById("reasonMsg-" + date);
        const otherInput = document.getElementById("reasonOther-" + date);
        if (!picked) {
          if (msg) {
            msg.className = "msg-err reason-msg";
            msg.textContent = "Pick one reason.";
          }
          return;
        }
        try {
          const otherText = picked.value === "other" && otherInput ? otherInput.value : "";
          SIS.setAttendanceReason(date, picked.value, otherText);
          el.removeAttribute("data-editing");
          reasonTab = "completed";
          route();
        } catch (err) {
          if (msg) {
            msg.className = "msg-err reason-msg";
            msg.textContent = err.message || String(err);
          }
        }
      });
    });

    el.querySelectorAll(".reason-edit-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        el.setAttribute("data-editing", btn.getAttribute("data-date"));
        renderReasons(el);
      });
    });

    el.querySelectorAll(".reason-delete-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const date = btn.getAttribute("data-date");
        if (!confirm("Delete this answer? The day will move back to Needs a response.")) return;
        try {
          SIS.clearAttendanceReason(date);
          el.removeAttribute("data-editing");
          reasonTab = "pending";
          route();
        } catch (err) {
          alert(err.message || String(err));
        }
      });
    });

    el.querySelectorAll(".reason-cancel-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        el.removeAttribute("data-editing");
        renderReasons(el);
      });
    });
  }

  /* ── Demographic ── */
  function renderDemographic(el) {
    const p = SIS.get().profile;
    el.innerHTML = `
      <div class="panel-grid">
        <div class="panel">
          <div class="panel-title">Personal Information</div>
          <div class="panel-body">
            ${field("Member Name", p.name)}
            ${field("Member Number", p.studentNumber)}
            ${field("Date of Birth", p.dob || "—")}
            ${field("Grade Level", p.gradeLevel)}
          </div>
        </div>
        <div class="panel">
          <div class="panel-title">Identification</div>
          <div class="panel-body">
            ${field("Email", p.email)}
            ${field("Snap Code", p.snapCode)}
            ${field("Session name", p.schoolName)}
            ${field("Session", p.sessionLabel)}
          </div>
        </div>
        <div class="panel">
          <div class="panel-title">Mailing Address</div>
          <div class="panel-body">
            ${field("Line 1", p.address1 || "—")}
            ${field("City", p.city || "—")}
            ${field("State", p.state || "—")}
            ${field("Zip", p.zip || "—")}
          </div>
        </div>
        <div class="panel">
          <div class="panel-title">Enterprise</div>
          <div class="panel-body">
            ${field("Role", p.gradeLevel || "Member")}
            ${field("Campus", "Home")}
            ${field("Structure", "Weekdays  ·  Weekends free")}
          </div>
        </div>
      </div>
      <p style="margin-top:12px;color:#666">Edit profile details under <a href="#settings">Settings</a>.</p>
    `;
  }

  function field(label, value) {
    return `<div class="field-row"><div class="field-label">${label}:</div><div class="field-value">${escapeHtml(String(value))}</div></div>`;
  }

  /* ── Schedule (period table) ── */
  const PERIOD_COLORS = ["breakfast", "work", "gym", "lunch", "project", "dismiss", "special", "default"];

  const PERIOD_COLOR_HEX = {
    breakfast: "#f5e6a3",
    work: "#b39ddb",
    gym: "#9e9e9e",
    lunch: "#ffb74d",
    project: "#81d4fa",
    dismiss: "#81c784",
    special: "#ef9a9a",
    default: "#e0e0e0"
  };

  const PERIOD_COLOR_LABELS = {
    breakfast: "Breakfast",
    work: "Work",
    gym: "Gym",
    lunch: "Lunch",
    project: "Project",
    dismiss: "Dismiss",
    special: "Special",
    default: "Default"
  };

  function closeColorPickers(except) {
    document.querySelectorAll(".color-picker-pop").forEach((pop) => {
      if (except && pop === except) return;
      pop.classList.add("hidden");
      pop.setAttribute("aria-hidden", "true");
      const wrap = pop.closest(".color-swatch-wrap");
      const trigger = wrap && wrap.querySelector(".color-swatch");
      if (trigger) trigger.setAttribute("aria-expanded", "false");
    });
  }

  document.addEventListener("click", (e) => {
    if (e.target.closest && e.target.closest(".color-swatch-wrap")) return;
    closeColorPickers();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeColorPickers();
  });

  function renderSchedule(el) {
    const d = SIS.get();
    const cur = SIS.currentPeriod(d);
    const work = SIS.isSchoolDay(new Date(), d);
    const canEdit = getViewMode() === "admin";

    if (!canEdit) {
      const rows = (d.schedule || []).map((b) => {
        let cls = "";
        if (work && cur.block && cur.block.id === b.id && cur.state === "current") cls = "current-period";
        else if (work && cur.state === "done") cls = "done-period";
        else if (work && SIS.minutesNow() >= SIS.parseTime(b.end)) cls = "done-period";
        const hex = PERIOD_COLOR_HEX[b.color] || PERIOD_COLOR_HEX.default;
        return `
          <tr class="${cls}">
            <td>${escapeHtml(b.period)}</td>
            <td><strong>${escapeHtml(b.name)}</strong></td>
            <td>${escapeHtml(b.location || "—")}</td>
            <td>${SIS.formatTime12(b.start)}</td>
            <td>${SIS.formatTime12(b.end)}</td>
            <td><span class="sq-btn color-swatch" style="background:${hex};cursor:default;pointer-events:none" title="${escapeAttr(PERIOD_COLOR_LABELS[b.color] || b.color || "default")}" aria-hidden="true">●</span></td>
          </tr>`;
      }).join("");
      el.innerHTML = `
        <div class="toolbar">
          <label>View:</label>
          <select disabled><option>Regular Day Schedule</option></select>
          <span style="color:#666">Day window: ${SIS.formatTime12(d.settings.dayStart)} – ${SIS.formatTime12(d.settings.dayEnd)}</span>
        </div>
        <table class="data-table">
          <thead>
            <tr>
              <th>BLOCK</th>
              <th>Focus</th>
              <th>Location</th>
              <th>Start</th>
              <th>End</th>
              <th>Color</th>
            </tr>
          </thead>
          <tbody>${rows || "<tr><td colspan=6>No blocks on file.</td></tr>"}</tbody>
        </table>
        <p style="margin-top:10px;color:#666">View only — switch to Admin to edit the schedule. Highlighted row = current block.</p>
      `;
      startMinuteTick(() => route());
      return;
    }

    const rows = (d.schedule || []).map((b) => {
      let cls = "";
      if (work && cur.block && cur.block.id === b.id && cur.state === "current") cls = "current-period";
      else if (work && cur.state === "done") cls = "done-period";
      else if (work && SIS.minutesNow() >= SIS.parseTime(b.end)) cls = "done-period";
      const hex = PERIOD_COLOR_HEX[b.color] || PERIOD_COLOR_HEX.default;
      const current = b.color || "default";
      const options = PERIOD_COLORS.map((c) => {
        const selected = c === current ? " is-selected" : "";
        return `<button type="button" class="color-picker-swatch${selected}" data-color="${escapeAttr(c)}" title="${escapeAttr(PERIOD_COLOR_LABELS[c] || c)}" style="background:${PERIOD_COLOR_HEX[c]}" aria-label="${escapeAttr(PERIOD_COLOR_LABELS[c] || c)}"></button>`;
      }).join("");
      return `
        <tr class="${cls}" data-block-id="${escapeAttr(b.id)}">
          <td><input class="sched-input sched-period" type="text" value="${escapeAttr(b.period)}" aria-label="Block number" /></td>
          <td><input class="sched-input sched-name" type="text" value="${escapeAttr(b.name)}" aria-label="Focus" /></td>
          <td><input class="sched-input sched-loc" type="text" value="${escapeAttr(b.location || "")}" aria-label="Location" /></td>
          <td><input class="sched-input sched-start" type="time" value="${escapeAttr(b.start)}" aria-label="Start" /></td>
          <td><input class="sched-input sched-end" type="time" value="${escapeAttr(b.end)}" aria-label="End" /></td>
          <td>
            <div class="color-swatch-wrap">
              <button type="button" class="sq-btn color-swatch" data-period-id="${escapeAttr(b.id)}" aria-haspopup="true" aria-expanded="false" title="Pick color (${escapeAttr(PERIOD_COLOR_LABELS[current] || current)})" style="background:${hex}">
                ●
              </button>
              <div class="color-picker-pop hidden" role="dialog" aria-label="Pick block color" aria-hidden="true">
                <div class="color-picker-arrow" aria-hidden="true"></div>
                <div class="color-picker-grid">${options}</div>
              </div>
            </div>
          </td>
          <td>
            <button type="button" class="btn btn-secondary sched-remove" data-period-id="${escapeAttr(b.id)}" title="Remove block">✕</button>
          </td>
        </tr>`;
    }).join("");

    el.innerHTML = `
      <div class="toolbar">
        <label>View:</label>
        <select disabled><option>Regular Day Schedule</option></select>
        <span style="color:#666">Day window: ${SIS.formatTime12(d.settings.dayStart)} – ${SIS.formatTime12(d.settings.dayEnd)}</span>
      </div>
      <table class="data-table sched-edit-table">
        <thead>
          <tr>
            <th>BLOCK</th>
            <th>Focus</th>
            <th>Location</th>
            <th>Start</th>
            <th>End</th>
            <th>Color</th>
            <th></th>
          </tr>
        </thead>
        <tbody>${rows || `<tr><td colspan="7" style="color:#666">No blocks yet — add one below.</td></tr>`}</tbody>
      </table>
      <div class="form-actions" style="margin-top:12px">
        <button type="button" class="btn btn-primary" id="btnAddBlock">Add Block</button>
        <button type="button" class="btn btn-primary" id="btnSaveScheduleUi">Save Schedule</button>
        <button type="button" class="btn btn-secondary" id="btnResetScheduleUi">Reset Defaults</button>
      </div>
      <div id="msgSchedUi"></div>
      <p style="margin-top:10px;color:#666">Edit fields directly, pick colors from the square menu, then Save. Highlighted row = current block.</p>
    `;

    function readScheduleFromTable() {
      const list = [];
      el.querySelectorAll("tr[data-block-id]").forEach((tr, idx) => {
        const id = tr.getAttribute("data-block-id") || ("p" + (idx + 1));
        const colorBtn = tr.querySelector(".color-swatch");
        const existing = (SIS.get().schedule || []).find((x) => x.id === id);
        list.push({
          id,
          period: (tr.querySelector(".sched-period") || {}).value || String(idx + 1),
          name: (tr.querySelector(".sched-name") || {}).value || "Block",
          location: (tr.querySelector(".sched-loc") || {}).value || "",
          start: (tr.querySelector(".sched-start") || {}).value || "08:30",
          end: (tr.querySelector(".sched-end") || {}).value || "09:00",
          color: (existing && existing.color) || "default"
        });
        if (colorBtn && colorBtn.dataset.color) list[list.length - 1].color = colorBtn.dataset.color;
        else if (existing && existing.color) list[list.length - 1].color = existing.color;
      });
      return list;
    }

    el.querySelectorAll(".color-swatch").forEach((btn) => {
      const block = (d.schedule || []).find((p) => p.id === btn.getAttribute("data-period-id"));
      if (block) btn.dataset.color = block.color || "default";
    });

    el.querySelectorAll(".color-swatch-wrap").forEach((wrap) => {
      const btn = wrap.querySelector(".color-swatch");
      const pop = wrap.querySelector(".color-picker-pop");
      if (!btn || !pop) return;

      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const opening = pop.classList.contains("hidden");
        closeColorPickers(opening ? pop : null);
        if (opening) {
          pop.classList.remove("hidden");
          pop.setAttribute("aria-hidden", "false");
          btn.setAttribute("aria-expanded", "true");
        } else {
          pop.classList.add("hidden");
          pop.setAttribute("aria-hidden", "true");
          btn.setAttribute("aria-expanded", "false");
        }
      });

      pop.querySelectorAll("[data-color]").forEach((swatch) => {
        swatch.addEventListener("click", (e) => {
          e.stopPropagation();
          const color = swatch.getAttribute("data-color");
          btn.dataset.color = color;
          btn.style.background = PERIOD_COLOR_HEX[color] || PERIOD_COLOR_HEX.default;
          btn.title = "Pick color (" + (PERIOD_COLOR_LABELS[color] || color) + ")";
          pop.querySelectorAll(".color-picker-swatch").forEach((s) => {
            s.classList.toggle("is-selected", s.getAttribute("data-color") === color);
          });
          closeColorPickers();
        });
      });
    });

    el.querySelectorAll(".sched-remove").forEach((btn) => {
      btn.addEventListener("click", () => {
        const tr = btn.closest("tr");
        if (tr) tr.remove();
      });
    });

    document.getElementById("btnAddBlock").onclick = () => {
      const n = el.querySelectorAll("tr[data-block-id]").length + 1;
      const id = "p" + Date.now();
      const tbody = el.querySelector("tbody");
      const empty = tbody.querySelector("td[colspan]");
      if (empty) empty.parentElement.remove();
      const options = PERIOD_COLORS.map((c) =>
        `<button type="button" class="color-picker-swatch${c === "default" ? " is-selected" : ""}" data-color="${c}" title="${PERIOD_COLOR_LABELS[c]}" style="background:${PERIOD_COLOR_HEX[c]}"></button>`
      ).join("");
      const tr = document.createElement("tr");
      tr.setAttribute("data-block-id", id);
      tr.innerHTML = `
        <td><input class="sched-input sched-period" type="text" value="${n}" /></td>
        <td><input class="sched-input sched-name" type="text" value="New Block" /></td>
        <td><input class="sched-input sched-loc" type="text" value="Home" /></td>
        <td><input class="sched-input sched-start" type="time" value="08:30" /></td>
        <td><input class="sched-input sched-end" type="time" value="09:00" /></td>
        <td>
          <div class="color-swatch-wrap">
            <button type="button" class="sq-btn color-swatch" data-period-id="${id}" data-color="default" aria-haspopup="true" aria-expanded="false" style="background:${PERIOD_COLOR_HEX.default}">●</button>
            <div class="color-picker-pop hidden" role="dialog" aria-hidden="true">
              <div class="color-picker-arrow" aria-hidden="true"></div>
              <div class="color-picker-grid">${options}</div>
            </div>
          </div>
        </td>
        <td><button type="button" class="btn btn-secondary sched-remove" title="Remove block">✕</button></td>`;
      tbody.appendChild(tr);
      const wrap = tr.querySelector(".color-swatch-wrap");
      const btn = wrap.querySelector(".color-swatch");
      const pop = wrap.querySelector(".color-picker-pop");
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const opening = pop.classList.contains("hidden");
        closeColorPickers(opening ? pop : null);
        pop.classList.toggle("hidden", !opening);
      });
      pop.querySelectorAll("[data-color]").forEach((swatch) => {
        swatch.addEventListener("click", (e) => {
          e.stopPropagation();
          const color = swatch.getAttribute("data-color");
          btn.dataset.color = color;
          btn.style.background = PERIOD_COLOR_HEX[color] || PERIOD_COLOR_HEX.default;
          closeColorPickers();
        });
      });
      tr.querySelector(".sched-remove").addEventListener("click", () => tr.remove());
    };

    document.getElementById("btnSaveScheduleUi").onclick = () => {
      const schedule = readScheduleFromTable();
      if (!schedule.length) return flash("msgSchedUi", "Add at least one block.", true);
      SIS.update((data) => { data.schedule = schedule; });
      flash("msgSchedUi", "Schedule saved.");
      route();
    };

    document.getElementById("btnResetScheduleUi").onclick = () => {
      if (!confirm("Reset schedule to default blocks?")) return;
      SIS.update((data) => { data.schedule = JSON.parse(JSON.stringify(SIS.DEFAULT_SCHEDULE)); });
      route();
    };
  }

  /* ── Reports ── */
  function renderProgress(el) {
    const d = SIS.get();
    const stats = SIS.attendanceStats(d);
    const total = stats.present + stats.late + stats.absent || 1;
    el.innerHTML = `
      <div class="stat-row">
        <div class="stat-box"><div class="num">${stats.present}</div><div class="lbl">Present</div></div>
        <div class="stat-box"><div class="num">${stats.late}</div><div class="lbl">Late</div></div>
        <div class="stat-box"><div class="num">${stats.absent}</div><div class="lbl">Absent</div></div>
        <div class="stat-box"><div class="num">${Math.round((stats.present / total) * 100)}%</div><div class="lbl">On-time rate</div></div>
      </div>
      <div class="panel">
        <div class="panel-title">Summary</div>
        <div class="panel-body">
          <p>This report mirrors a progress report for attendance. Present = checked in by ${SIS.formatTime12(d.settings.dayStart)}. Late = checked in after. Absent = no check-in on a work day.</p>
        </div>
      </div>
    `;
  }

  function renderWeekReport(el) {
    const d = SIS.get();
    const days = SIS.weekDates();
    const rows = days.map((day) => {
      const k = SIS.todayKey(day);
      const r = SIS.resolveAttendance(d, k);
      return `<tr>
        <td>${SIS.dayName(day)}</td>
        <td>${k}</td>
        <td><span class="att-cell ${statusClass(r.status)}">${statusLetter(r.status)}</span> ${statusLabel(r.status, r.label)}</td>
      </tr>`;
    }).join("");
    el.innerHTML = `
      <table class="data-table">
        <thead><tr><th>Day</th><th>Date</th><th>Attendance</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    `;
  }

  /* ── Settings ── */
  function renderSettings(el) {
    const d = SIS.get();
    const p = d.profile;
    const s = d.settings;

    el.innerHTML = `
      <div class="panel" style="margin-bottom:14px">
        <div class="panel-title">Day Structure</div>
        <div class="panel-body">
          <div class="form-grid">
            <label>Day starts (Present before)</label>
            <input type="time" id="setDayStart" value="${s.dayStart}" />
            <label>Day end</label>
            <input type="time" id="setDayEnd" value="${s.dayEnd}" />
            <label>Organization banner</label>
            <input type="text" id="setBrand" value="${escapeAttr(s.brandOrg)}" />
          </div>
          <div class="form-actions">
            <button class="btn btn-primary" id="saveDay">Save Day Structure</button>
          </div>
          <div id="msgDay"></div>
        </div>
      </div>

      <div class="panel sim-panel" style="margin-bottom:14px">
        <div class="panel-title">Simulation</div>
        <div class="panel-body">
          <p style="margin-bottom:12px;color:#555;font-size:12px">
            Practice Attender without waiting for a real Attender day or a real weather alert. Simulations only affect <strong>today</strong> while they are on.
          </p>

          <div class="sim-option">
            <label class="sim-check">
              <input type="checkbox" id="setSimActiveDay" ${s.simulateActiveDay ? "checked" : ""} />
              <span>Simulate active Attender day</span>
            </label>
            <p class="sim-help">
              Forces today to act like an Attender day (check-in + live blocks), even on weekends, breaks, or holidays.
            </p>
          </div>

          <div class="sim-option">
            <label class="sim-check">
              <input type="checkbox" id="setSimWeatherCancel" ${s.simulateWeatherCancel ? "checked" : ""} />
              <span>Simulate weather day cancellation</span>
            </label>
            <p class="sim-help">
              Cancels today for attendance and shows the red alert banner (Attender closed for weather). Turn off to restore a normal day.
            </p>
          </div>

          <div class="sim-option">
            <label class="sim-check">
              <input type="checkbox" id="setTestTornado" ${s.testTornadoWatch ? "checked" : ""} />
              <span>Simulate Tornado Watch banner</span>
            </label>
            <p class="sim-help">
              Shows the red NWS-style Tornado Watch banner without a real alert. Live NWS watches still appear when this is off.
            </p>
          </div>

          <div class="sim-option">
            <label class="sim-check">
              <input type="checkbox" id="setSimBirthday" ${s.simulateBirthday ? "checked" : ""} />
              <span>Simulate birthday</span>
            </label>
            <p class="sim-help">
              Shows the birthday cake next to your name today (as if it were your birthday). Real birthday still uses Date of Birth in Member / Profile.
            </p>
          </div>

          <div class="form-actions">
            <button class="btn btn-primary" id="saveSim">Save Simulation Settings</button>
            <button class="btn btn-secondary" id="btnSimPreviewBanner">Preview Banner Now</button>
          </div>
          <div id="msgSim"></div>
        </div>
      </div>

      <div class="panel" style="margin-bottom:14px">
        <div class="panel-title">Member / Profile</div>
        <div class="panel-body">
          <div class="form-grid">
            <label>Name</label>
            <input type="text" id="setName" value="${escapeAttr(p.name)}" />
            <label>Member Number</label>
            <input type="text" id="setNum" value="${escapeAttr(p.studentNumber)}" />
            <label>Date of Birth</label>
            <input type="date" id="setDob" value="${escapeAttr(p.dob || "")}" />
            <label>Email</label>
            <input type="email" id="setEmail" value="${escapeAttr(p.email)}" />
            <label>Grade / Role</label>
            <input type="text" id="setGrade" value="${escapeAttr(p.gradeLevel)}" />
            <label>Session name</label>
            <input type="text" id="setSchool" value="${escapeAttr(p.schoolName)}" />
            <label>Session label</label>
            <input type="text" id="setSession" value="${escapeAttr(p.sessionLabel)}" />
            <label>Snap Code</label>
            <input type="text" id="setSnap" value="${escapeAttr(p.snapCode)}" />
            <label>Street address</label>
            <input type="text" id="setAddr" value="${escapeAttr(p.address1)}" placeholder="123 Main St" />
            <label>City</label>
            <input type="text" id="setCity" value="${escapeAttr(p.city || "")}" />
            <label>State</label>
            <input type="text" id="setState" value="${escapeAttr(p.state || "")}" placeholder="AL" maxlength="2" />
            <label>ZIP</label>
            <input type="text" id="setZip" value="${escapeAttr(p.zip || "")}" />
          </div>
          <div class="form-actions">
            <button class="btn btn-primary" id="saveProfile">Save Profile</button>
          </div>
          <div id="msgProfile"></div>
        </div>
      </div>

      <div class="panel" style="margin-bottom:14px">
        <div class="panel-title">Weather Alerts (NWS)</div>
        <div class="panel-body">
          <p style="margin-bottom:10px;color:#555;font-size:12px">
            Attender uses your profile address to look up active National Weather Service alerts.
            A red banner appears at the top when a <strong>Tornado Watch</strong> is active for that location.
            Use <strong>Simulation</strong> above to test banners and weather cancellations.
          </p>
          <div class="form-actions">
            <button class="btn btn-secondary" id="btnTestWxNow">Check NWS Now</button>
          </div>
          <div id="msgWeather"></div>
        </div>
      </div>

      <div class="panel" style="margin-bottom:14px">
        <div class="panel-title">Login Credentials</div>
        <div class="panel-body">
          <div class="form-grid">
            <label>Username</label>
            <input type="text" id="setUser" value="${escapeAttr(d.credentials.username)}" />
            <label>New password</label>
            <input type="password" id="setPass" placeholder="Leave blank to keep" />
          </div>
          <div class="form-actions">
            <button class="btn btn-primary" id="saveCreds">Save Credentials</button>
          </div>
          <div id="msgCreds"></div>
        </div>
      </div>

      <div class="panel" style="margin-bottom:14px">
        <div class="panel-title">Attender Calendar Holidays & Breaks (JSON)</div>
        <div class="panel-body">
          <p style="margin-bottom:8px;color:#555;font-size:12px">
            Multi-day breaks (Spring Break, Thanksgiving, Winter, Summer) span across the calendar like a lunch-menu week.
            Fields: id, name, start, end (YYYY-MM-DD), type (<code>holiday</code>, <code>break</code>, or <code>observance</code>), optional <code>closesSchool</code> (false = still an Attender day).
          </p>
          <textarea id="setHolidays" rows="12" style="width:100%;font-family:Consolas,monospace;font-size:11px;padding:8px;border:1px solid #aaa">${escapeHtml(JSON.stringify(d.holidays, null, 2))}</textarea>
          <div class="form-actions">
            <button class="btn btn-primary" id="saveHolidays">Save Holidays</button>
            <button class="btn btn-secondary" id="resetHolidays">Regenerate Common Attender Calendar</button>
          </div>
          <div id="msgHol"></div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-title">Danger Zone</div>
        <div class="panel-body">
          <button class="btn btn-secondary" id="clearAtt">Clear Attendance History</button>
          <button class="btn btn-secondary" id="factoryReset" style="margin-left:8px">Factory Reset All Data</button>
          <div id="msgDanger"></div>
        </div>
      </div>
    `;

    document.getElementById("saveDay").onclick = () => {
      SIS.update((data) => {
        data.settings.dayStart = document.getElementById("setDayStart").value;
        data.settings.dayEnd = document.getElementById("setDayEnd").value;
        data.settings.brandOrg = document.getElementById("setBrand").value.trim() || data.settings.brandOrg;
      });
      flash("msgDay", "Day structure saved.");
      refreshShell();
    };

    document.getElementById("saveSim").onclick = () => {
      const active = document.getElementById("setSimActiveDay").checked;
      const weatherCancel = document.getElementById("setSimWeatherCancel").checked;
      const tornado = document.getElementById("setTestTornado").checked;
      const birthday = document.getElementById("setSimBirthday").checked;
      SIS.update((data) => {
        data.settings.simulateActiveDay = active;
        data.settings.simulateWeatherCancel = weatherCancel;
        data.settings.testTornadoWatch = tornado;
        data.settings.simulateBirthday = birthday;
        delete data.settings.weatherLiveTheme;
        delete data.settings.simulateWeatherScene;
      });
      const bits = [];
      if (active) bits.push("active day ON");
      if (weatherCancel) bits.push("weather cancel ON");
      if (tornado) bits.push("tornado banner ON");
      if (birthday) bits.push("birthday ON");
      flash("msgSim", bits.length ? "Simulation saved — " + bits.join(", ") + "." : "Simulation saved.");
      applyAlertBanner(window.Weather ? Weather.getCached() : { showBanner: false });
      refreshWeather(true);
      refreshShell();
    };

    document.getElementById("btnSimPreviewBanner").onclick = () => {
      applyAlertBanner(window.Weather ? Weather.getCached() : { showBanner: false });
      const wx = window.Weather ? Weather.getCached() : {};
      if (wx.showBanner) flash("msgSim", "Banner is showing: " + (wx.headline || "alert"));
      else flash("msgSim", "No banner yet — turn on Weather cancel or Tornado Watch, then Save.", true);
    };

    document.getElementById("saveProfile").onclick = () => {
      SIS.update((data) => {
        data.profile.name = document.getElementById("setName").value.trim();
        data.profile.studentNumber = document.getElementById("setNum").value.trim();
        data.profile.dob = document.getElementById("setDob").value;
        data.profile.email = document.getElementById("setEmail").value.trim();
        data.profile.gradeLevel = document.getElementById("setGrade").value.trim();
        data.profile.schoolName = document.getElementById("setSchool").value.trim();
        data.profile.sessionLabel = document.getElementById("setSession").value.trim();
        data.profile.snapCode = document.getElementById("setSnap").value.trim();
        data.profile.address1 = document.getElementById("setAddr").value.trim();
        data.profile.city = document.getElementById("setCity").value.trim();
        data.profile.state = document.getElementById("setState").value.trim().toUpperCase();
        data.profile.zip = document.getElementById("setZip").value.trim();
        data.geo = null; // force re-geocode after address change
      });
      flash("msgProfile", "Profile saved. Weather will use the new address.");
      refreshShell();
    };

    document.getElementById("btnTestWxNow").onclick = async () => {
      flash("msgWeather", "Checking National Weather Service…");
      const wx = await refreshWeather(true);
      if (wx.error) flash("msgWeather", wx.error, true);
      else if (wx.test) flash("msgWeather", "Tornado Watch simulation is on — banner simulated.");
      else if (wx.weatherCancel) flash("msgWeather", "Weather cancellation simulation is on — banner simulated.");
      else if (wx.realWatch) flash("msgWeather", "Live Tornado Watch detected for your area.");
      else flash("msgWeather", "No tornado watch active" + (wx.place ? " near " + wx.place : "") + ".");
    };

    document.getElementById("saveCreds").onclick = () => {
      const u = document.getElementById("setUser").value.trim();
      const p = document.getElementById("setPass").value;
      if (!u) return flash("msgCreds", "Username required.", true);
      SIS.update((data) => {
        data.credentials.username = u;
        if (p) data.credentials.password = p;
        data.session.username = u;
      });
      flash("msgCreds", "Credentials saved.");
      refreshShell();
    };

    document.getElementById("saveHolidays").onclick = () => {
      try {
        const parsed = JSON.parse(document.getElementById("setHolidays").value);
        if (!Array.isArray(parsed)) throw new Error("Holidays must be an array");
        SIS.update((data) => { data.holidays = parsed; });
        flash("msgHol", "Attender calendar saved.");
      } catch (e) {
        flash("msgHol", "Invalid JSON: " + e.message, true);
      }
    };

    document.getElementById("resetHolidays").onclick = () => {
      if (!confirm("Replace holidays with the common US Attender calendar (this year ±1)?")) return;
      SIS.update((data) => { data.holidays = SIS.buildDefaultHolidays(); });
      route();
    };

    document.getElementById("clearAtt").onclick = () => {
      if (!confirm("Clear all attendance records?")) return;
      SIS.update((data) => { data.attendance = {}; });
      flash("msgDanger", "Attendance cleared.");
    };

    document.getElementById("factoryReset").onclick = () => {
      if (!confirm("Erase ALL data and restore defaults? This also clears SAVE DATA.")) return;
      localStorage.removeItem(SIS.KEY);
      fetch("/api/data", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data: {} })
      }).finally(() => {
        location.href = "index.html";
      });
    };
  }

  function flash(id, text, err) {
    const n = document.getElementById(id);
    if (!n) return;
    n.className = err ? "msg-err" : "msg-ok";
    n.textContent = text;
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function escapeAttr(s) {
    return escapeHtml(s).replace(/'/g, "&#39;");
  }

  function startMinuteTick(fn) {
    if (tickTimer) clearInterval(tickTimer);
    // update clock every second on home; full refresh aligned to minute
    let lastMin = new Date().getMinutes();
    tickTimer = setInterval(() => {
      const n = new Date();
      const clock = document.getElementById("liveClock");
      if (clock) clock.textContent = fmtClock(n);
      if (n.getMinutes() !== lastMin) {
        lastMin = n.getMinutes();
        fn();
      }
    }, 1000);
  }

  function getBellAudio() {
    const el = document.getElementById("classBell");
    if (!el) return null;
    if (!el.getAttribute("src")) el.setAttribute("src", "audio/class-bell.mp3");
    return el;
  }

  function unlockBellAudio() {
    if (bellUnlocked) return;
    const audio = getBellAudio();
    if (!audio) return;
    audio.play()
      .then(() => {
        audio.pause();
        audio.currentTime = 0;
        bellUnlocked = true;
      })
      .catch(() => {});
  }

  function playClassBell() {
    const audio = getBellAudio();
    if (!audio) return;
    audio.currentTime = 0;
    audio.play().catch(() => {});
  }

  function checkClassBell(now) {
    const n = now || new Date();
    if (n.getSeconds() > 1) return;

    const d = SIS.get();
    if (!SIS.isSchoolDay(n, d)) return;

    const hh = String(n.getHours()).padStart(2, "0");
    const mm = String(n.getMinutes()).padStart(2, "0");
    const timeStr = `${hh}:${mm}`;
    const todayKey = SIS.todayKey(n);
    const schedule = d.schedule || [];

    for (let i = 0; i < schedule.length; i++) {
      const block = schedule[i];
      if (block.start !== timeStr) continue;

      const bellKey = `${todayKey}:${block.id}:start`;
      if (bellKey === lastBellKey) return;
      lastBellKey = bellKey;
      playClassBell();
      return;
    }
  }

  function startBellWatcher() {
    if (bellTimer) clearInterval(bellTimer);
    bellTimer = setInterval(() => checkClassBell(), 1000);
    document.addEventListener("click", unlockBellAudio, { once: true });
    document.addEventListener("keydown", unlockBellAudio, { once: true });
  }

  /* ── Boot ── */
  function tickTopBarClock() {
    const el = document.getElementById("topBarClock");
    if (!el) return;
    const n = new Date();
    el.textContent = fmtClock(n);
    el.setAttribute("datetime", n.toISOString());
  }

  document.getElementById("modeAdmin").addEventListener("click", () => setViewMode("admin"));
  document.getElementById("modeMember").addEventListener("click", () => setViewMode("member"));

  document.getElementById("logoutLink").addEventListener("click", (e) => {
    e.preventDefault();
    SIS.update((d) => {
      d.session.loggedIn = false;
      d.session.username = "";
    });
    location.href = "index.html";
  });

  document.getElementById("helpLink").addEventListener("click", (e) => {
    e.preventDefault();
    alert(
      "Attender\n\n" +
      "MEMBER PORTAL\n" +
      "• Check in, live day schedule, and weather alerts on one page.\n\n" +
      "• Present before cutoff (green) · Late after (yellow) · Missed = Absent (red).\n" +
      "• Weekends & closing holidays/breaks are off.\n" +
      "• Tornado Watch from NWS shows a red banner (uses your address).\n" +
      "• Account Preferences → Simulation: active day, weather cancel, Tornado Watch, or birthday.\n" +
      "• Admin tools: demographics, reports, calendar holidays, schedule JSON."
    );
  });

  window.addEventListener("hashchange", route);

  function startApp() {
    if (!requireAuth()) return;
    refreshShell();
    tickTopBarClock();
    setInterval(tickTopBarClock, 1000);
    startBellWatcher();
    applyAlertBanner(window.Weather ? Weather.getCached() : { showBanner: false });
    refreshWeather(false);
    setInterval(() => refreshWeather(false), 5 * 60 * 1000);
    route();
  }

  SIS.hydrate().then(startApp).catch(startApp);
})();
