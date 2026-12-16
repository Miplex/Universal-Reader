# Reader QA documents

The small sample documents in this folder were created for this project. They
contain no user data and require neither a server nor a network. To regenerate
them, run `python3 fixtures/generate.py` (tested with Python 3.12, ReportLab
4.4.10, Pillow 13.0.0 and the installed DejaVu Sans TTF). The generated files
are checked in; no Python dependency is needed to run the main test suite.

| File | What to verify |
| --- | --- |
| lab-notes.pdf | 3 pages: two visually distinct columns and a landscape, an English image-only page, then a table with numbered actions. The PDF text-stream order interleaves the two columns, unlike the intended reading order. |
| island.epub | EPUB 3 metadata, nav + 2 XHTML sections, relative PNG path, local note and backlink, mixed RTL paragraph. |
| harbor.txt | UTF-8, Arabic combining marks, Arabic-Indic digits, mixed Latin/Cyrillic text. |
| lake-utf16le.txt | Russian with a BOM and CRLF line endings. |
| cedars-cp1251.txt | Legacy Windows-1251 Russian. |
| desk.md | List, table, quote and inline code. |
| museum.html | Turkish HTML with internal anchor and Arabic quotation. |
| weather.mobi | Small synthetic MOBI 6 / uncompressed PalmDOC text path; a full compressed real book is tested separately. |
| ledger.rtf | Font table, emphasis, Windows-1252 hex and Cyrillic Unicode escapes. |
| memo.docx | Minimal Open XML document, mixed runs, table. |
| bay.fb2 / bay.fb2.zip | Russian title and author, embedded PNG, two sections, plain and archived. |

## Optional real documents

For integration tests on existing published documents, run the following
from the checkout. Use a separate data directory outside the app, not
`public/`. No downloaded publication is redistributed with this package.

```sh
python3 fixtures/fetch-real.py ../reader-real
UR_REAL_DIR=../reader-real npx playwright test tests/qa-real.e2e.ts
```

This script retrieves only these public documents, or checks the existing
local copies. The SHA-256 references in the script identify the tested
editions; Project Gutenberg may regenerate archives. In that case check the
new edition before passing `--accept-upstream-revision`. Do not treat a
different hash as a byte-identical reproduction. Use the source sites' terms
and applicable local law when downloading or redistributing.

- [Alice's Adventures in Wonderland, Lewis Carroll, EPUB and MOBI 6, Project Gutenberg #11](https://www.gutenberg.org/ebooks/11).
- [Frankenstein, Mary Wollstonecraft Shelley, TXT, Project Gutenberg #84](https://www.gutenberg.org/ebooks/84).
- [The NIST Definition of Cloud Computing, P. Mell & T. Grance, SP 800-145, PDF](https://nvlpubs.nist.gov/nistpubs/Legacy/SP/nistspecialpublication800-145.pdf).
