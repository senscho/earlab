# EarLab
Relative stereo pure-tone comparison, built with Web Audio API. No backend or dependencies.

## Use
Open the GitHub Pages URL in Safari, connect AirPods, and keep device volume low. Use the same noise-control and hearing settings each time. To install on an iPhone, tap Share → Add to Home Screen (enable Open as Web App if shown).

Modes: Adaptive Threshold Trace (fixed-frequency descending amplitude sweeps, tap at sound disappearance; interleave seed frequencies, predict subsequent level ranges, repeat/widen misses, plot confirmed points and current coordinates), L/R Compare, Frequency Sweep, Manual Threshold, Blind Adaptive (continuous randomized stimulus, tap left or right only when heard; independent adaptive staircases with 15% catch trials and raw timestamped tap CSV), and 2AFC. The app supports 125 Hz–16 kHz, local history, and CSV export. A service worker caches the app shell for offline use after the first successful online visit.

## Important
Levels are digital peak dBFS, not calibrated SPL or HL. The fixed maximum is −35 dBFS; default −65 dBFS. Actual acoustic level depends on hardware and device volume. Stop if uncomfortable. This is not a clinical test or diagnostic tool. Sudden hearing changes require prompt medical attention. Results stay within the browser's local storage; exporting CSV is a separate action. Home-screen and browser storage may be separate. Results from an earlier site origin will not automatically transfer.

## Deploy
GitHub Pages → Deploy from a branch → main → / (root).
No build is required. Keep relative asset URLs for project-site hosting. Bump the service worker cache name when updating the offline shell.
