# Reading performance: observed, not target-device estimates

Single cloud headless Chromium 160.0.8195.19 runs. Times include automation tasks and are not device benchmarks. Measurements are not averaged unless stated.

- Synthetic TXT, **20,971,584 bytes**: importing to IndexedDB and showing the card took 4.9 s, opening visible text from the library took 1.0 s. At 390 px the document had 1,048 sections; the DOM contained 139 paragraphs of the current section, and document width was 390 px. No page errors. The parser ran in a worker; this doesn't prove a fixed memory ceiling for all formats.
- Mixed-size synthetic PDF, **520 pages, 800,951 bytes**, 390×844 at DPR 2: eight distant navigation commands kept **2–4 drawn canvases** mounted, reloaded on the last chosen page, and found a unique phrase on page 490 in 1.29 s on that run. Actual offset is relative to page geometry; estimated height of preceding unvisited pages can change the numerical scrollTop.
- The first offline install caches the engines, fonts and local English OCR model. They are not downloaded again for each book.
- No physical Android, iOS, low-end machine or Safari run; no battery, long-duration memory or FPS claims.

Screenshots in `screens/` show the actual app with the project QA fixtures (desktop library; 390×844 EPUB).
