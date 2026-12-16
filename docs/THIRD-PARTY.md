# Dependencies and assets

See `package-lock.json` for exact packages. This release does not grant a separate license to material imported by the reader. The small QA books, documents and covers are original fixtures. Downloaded test publications are not redistributed. Launcher assets and illustrations are original geometric artwork. Fonts embedded by a reader remain part of the reader's input file, and are not uploaded or added to the app distribution.

The PDF.js runtime is from Mozilla (Apache-2.0); the generated `dist/ur-pdf/` contains its license, bundled font notices and OCR notices. Tesseract.js (Apache-2.0) and its English language data are pinned and copied locally from npm; the package metadata for the English model is included alongside it. App icons in React use lucide-react; runtime packages declare their license in npm package metadata. A commercial downstream distribution should retain dependency notices and check platform signing and publishing requirements.

V1.1.0 adds the pinned MIT-licensed [djvu-rs](https://github.com/matyushkin/djvu-rs) decoder. WASM notices are shipped in the build. Russian, Turkish and Arabic language model metadata ships beside the additional local Tesseract data. Capacitor App is used for native Android Back. Test fixtures are described in `fixtures/`; published optional samples must be obtained separately.
