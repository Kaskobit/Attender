Attender
========

Personal Member Information System (PowerSchool-inspired)
for structuring your weekday with Attender — at home.

Folders
-------
START_HERE/   Double-click start.bat to launch Chrome at http://localhost:8000
STRUCTURE/    The website (HTML, CSS, JS, logo, audio)
SAVE DATA/    Your saved profile, check-ins, settings (auto-updated)

Vercel
------
Connect the GitHub repo in Vercel with the default settings.
The site serves from STRUCTURE/ and uses /api routes for data, geocode, and weather.
Add a Vercel Blob store named attender-save.json for cloud persistence across devices.
Without Blob, each browser keeps its own copy in localStorage.

Login
-----
Username: member
Password: attend

(Change under Account Preferences after login.)

Features
--------
- Check In: Present (green) before 8:30, Late (yellow) after, Absent (red) if missed
- Weekends & Attender holidays/breaks are off
- Member view: live day timeline + check-in
- Admin view: full tools, calendar, settings
- All changes save into SAVE DATA automatically
