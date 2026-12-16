"""Optional large but well-formed documents. No network, no end-user content."""
import argparse
from pathlib import Path
from zipfile import ZipFile, ZIP_STORED
from reportlab.pdfgen import canvas

parser = argparse.ArgumentParser()
parser.add_argument("directory", type=Path)
args = parser.parse_args()
args.directory.mkdir(parents=True, exist_ok=True)
base = args.directory

text = "Field measurement near the river. The depth changes under spring tides. "
with (base / "journal.txt").open("xb") as out:
    for n in range(400):
        out.write(f"Chapter {n + 1}\n\n".encode())
        for p in range(100):
            out.write((f"Record {n + 1}-{p + 1}. " + 3 * text + "\n\n").encode())
    out.write(b"Harborseal marker.\n")

with ZipFile(base / "campaign.epub", "x") as book:
    with ZipFile(Path(__file__).resolve().parent / "island.epub") as original:
        for name in ["mimetype", "META-INF/container.xml"]:
            book.writestr(name, original.read(name), ZIP_STORED)
    items, refs, nav = [], [], []
    for i in range(1, 301):
        items.append(f'<item id="s{i}" href="s{i}.xhtml" media-type="application/xhtml+xml"/>')
        refs.append(f'<itemref idref="s{i}"/>')
        nav.append(f'<li><a href="s{i}.xhtml">Journal {i}</a></li>')
        paragraphs = "".join(f"<p>Observation {i}-{k}. {text * 3}</p>" for k in range(60))
        if i == 300:
            paragraphs += "<p>Stoneharbor marker.</p>"
        book.writestr(f"OEBPS/s{i}.xhtml", f"""<html xmlns="http://www.w3.org/1999/xhtml" lang="en">
        <head><title>Journal {i}</title></head><body><h1>Journal {i}</h1>{paragraphs}</body></html>""")
    book.writestr("OEBPS/nav.xhtml", f"""<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en">
        <head><title>Contents</title></head><body><nav epub:type="toc"><ol>{''.join(nav)}</ol></nav></body></html>""")
    book.writestr("OEBPS/book.opf", f"""<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
    <metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="uid">reader-campaign</dc:identifier><dc:language>en</dc:language>
    <dc:title>Reading campaign</dc:title><meta property="dcterms:modified">2026-01-01T00:00:00Z</meta></metadata>
    <manifest><item id="toc" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>{''.join(items)}</manifest>
    <spine>{''.join(refs)}</spine></package>""")

with (base / "pages.pdf").open("xb") as output:
    pdf = canvas.Canvas(output, invariant=1)
    pdf.setTitle("Harbor log")
    for i in range(1, 1001):
        pdf.setFont("Helvetica", 13)
        pdf.drawString(45, 770, f"Harbor observation {i} of 1000")
        for n in range(25):
            pdf.drawString(45, 740 - 24 * n, f"{n+1}. {text}")
        pdf.showPage()
    pdf.save()
for file in ["journal.txt","campaign.epub","pages.pdf"]:
    print(file, (base / file).stat().st_size)
