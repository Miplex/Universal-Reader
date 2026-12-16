"""Reproduce local reader fixtures. No files downloaded. See README.md."""
import base64
import io
import struct
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile, ZipInfo

from PIL import Image, ImageDraw, ImageFont
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

HERE = Path(__file__).resolve().parent


def emit(name, text, encoding="utf-8"):
    (HERE / name).write_bytes(text.encode(encoding))


def archive(filename, entries):
    with ZipFile(HERE / filename, "w") as z:
        for name, body in entries:
            entry = ZipInfo(name, (2026, 1, 1, 0, 0, 0))
            z.writestr(entry, body, compress_type=ZIP_STORED if name == "mimetype" else ZIP_DEFLATED)


def simple_texts():
    arabic = "عِنْدَ الْبَحْرِ\n\nالساعة ١٢:٣٠، وهواءُ الصباح دافئ. أين القارب؟\n\nنقرأ اليوم فصلًا من كتاب Reader 2 عن السواحل.\n\nİstanbul · سلام · Набережная."
    emit("harbor.txt", arabic)
    emit("lake-utf16le.txt", "\ufeffДневник наблюдений\r\n\r\nВо вторник озеро покрылось тонким льдом.\r\n\r\nНа берегу нашлись следы лисы.", "utf-16le")
    emit("cedars-cp1251.txt", "Сибирские кедры\n\nНад деревьями светило летнее солнце. Лёгкий ветер доносил запах хвои.\n\nВся долина казалась зелёным морем.", "cp1251")
    emit("desk.md", "# Coastal ledger\n\n**Low tide** is at six. *Bring boots.*\n\n## Names\n\n- Orkney\n- Møn\n\n| Port | Time |\n|---|---|\n| South | 06:00 |\n\n> Keep dry.\n\n`temperature = 12`\n")
    emit("museum.html", """<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>Akşam ışığı</title></head>
<body><article><h1>Müze günlüğü</h1><p>Gece yolculuğu sona erdi.</p><blockquote>Hasat günü.</blockquote>
<a href="#daily">İşaretler</a><p dir="rtl">نُقُوشٌ قَدِيمَةٌ</p><h2 id="daily">İşaretler</h2><p>Yazılar sergiye açıldı.</p></article></body></html>""")
    emit("ledger.rtf", r"""{\rtf1\ansi\ansicpg1252\deff0{\fonttbl{\f0\froman Times;}}\f0\fs22\b Cabin notes\b0\par
We reached the lighthouse on Tuesday.\par
\i Wind\i0 : north. Temp: 9\'b0 C. \u1057?\u1077?\u1074?\u1077?\u1088?.\par}""")
    archive("memo.docx", [
        ("[Content_Types].xml", """<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>"""),
        ("_rels/.rels", """<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>"""),
        ("word/document.xml", """<?xml version="1.0" encoding="UTF-8"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Research memo</w:t></w:r></w:p>
<w:p><w:r><w:t xml:space="preserve">The sample contained </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>sea salt.</w:t></w:r></w:p>
<w:tbl><w:tblGrid><w:gridCol w:w="1450"/><w:gridCol w:w="1450"/></w:tblGrid><w:tr><w:tc><w:p><w:r><w:t>Station A</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>5%</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
<w:sectPr/></w:body></w:document>"""),
    ])


def local_art():
    image = Image.new("RGB", (480, 256), "#ffe8bd")
    pen = ImageDraw.Draw(image)
    pen.ellipse((236, 24, 344, 132), fill="#ed8a52")
    pen.polygon([(0, 144), (156, 44), (312, 177), (480, 114), (480, 256), (0, 256)], fill="#2c6057")
    pen.rectangle((0, 172, 480, 256), fill="#3a7784")
    for row in range(4):
        pen.line((76 + 40 * row, 188 + 16 * row, 300 + 40 * row, 188 + 16 * row), fill="#bddacc", width=2)
    out = io.BytesIO()
    image.save(out, format="PNG")
    return out.getvalue()


def epubs(art):
    def page(title, html):
        return f"""<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en" xml:lang="en">
<head><title>{title}</title><link rel="stylesheet" type="text/css" href="../paper.css"/></head>
<body>{html}</body></html>"""
    book = [
        ("mimetype", "application/epub+zip"),
        ("META-INF/container.xml", """<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles><rootfile full-path="OEBPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>"""),
        ("OEBPS/book.opf", """<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="uid">urn:uuid:d4ac2874-0413-4c02-927a-1e441468ffd9</dc:identifier>
<dc:title>Island mornings</dc:title><dc:language>en</dc:language><dc:creator>Reader Lab</dc:creator><dc:publisher>Shore Editions</dc:publisher><dc:date>2026-01-01</dc:date><dc:description>A short coastal journal.</dc:description><meta property="dcterms:modified">2026-01-01T00:00:00Z</meta>
</metadata>
<manifest>
<item id="map" href="img/island.png" media-type="image/png" properties="cover-image"/>
<item id="paper" href="paper.css" media-type="text/css"/>
<item id="toc" href="text/navigation.xhtml" media-type="application/xhtml+xml" properties="nav"/>
<item id="one" href="text/east.xhtml" media-type="application/xhtml+xml"/>
<item id="two" href="text/west.xhtml" media-type="application/xhtml+xml"/>
</manifest><spine><itemref idref="one"/><itemref idref="two"/></spine></package>"""),
        ("OEBPS/img/island.png", art),
        ("OEBPS/paper.css", "strong { font-weight: bold; } .observation { font-style: italic; }"),
        ("OEBPS/text/navigation.xhtml", page("Contents", """<nav epub:type="toc"><ol><li><a href="east.xhtml">East shore</a></li><li><a href="west.xhtml">West shore</a></li></ol></nav>""")),
        ("OEBPS/text/east.xhtml", page("East shore", """<h1 id="loc">East shore</h1>
<p>The first lighthouse faces the rising sun.</p><figure><img src="../img/island.png" alt="Sunrise over the mountain"/></figure>
<p class="observation">The tide is coming in.</p><p>See <a href="west.xhtml#tide" epub:type="noteref">tide note</a>.</p>
<p lang="ar" dir="rtl">حكايةٌ صغيرةٌ عن البحر.</p>""")),
        ("OEBPS/text/west.xhtml", page("West shore", """<h1>West shore</h1>
<p>A single cormorant stands on the cliff.</p><aside epub:type="footnote" id="tide"><p>Tide table: <strong>06:30</strong>, then 18:45. <a href="east.xhtml#loc">Back east</a></p></aside>""")),
    ]
    archive("island.epub", book)
    fb = f"""<?xml version="1.0" encoding="UTF-8"?>
<FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0" xmlns:xlink="http://www.w3.org/1999/xlink">
<description><title-info><genre>nature</genre><author><first-name>Лада</first-name><last-name>Северова</last-name></author>
<book-title>Море ночью</book-title><coverpage><image xlink:href="#bay.png"/></coverpage><lang>ru</lang></title-info>
<document-info><author><nickname>Reader Lab</nickname></author><date>2026</date><id>coast</id><version>1.0</version></document-info></description>
<body><section><title><p>Залив</p></title><p>Луна села за <emphasis>скалы</emphasis>.</p><image xlink:href="#bay.png"/></section>
<section><title><p>Порт</p></title><p>Вдали мерцал <strong>маяк</strong>.</p></section></body>
<binary id="bay.png" content-type="image/png">{base64.b64encode(art).decode("ascii")}</binary></FictionBook>"""
    emit("bay.fb2", fb)
    archive("bay.fb2.zip", [("book/bay.fb2", fb)])


def palm():
    """Small MOBI 6 text-path fixture, not a complete publishing workflow."""
    title = b"Weather diary"
    html = b"<html><body><h1>Weather diary</h1><p>Clouds gathered over the blue strait.</p></body></html>"
    main = bytearray(248)
    struct.pack_into(">HHIHHHH", main, 0, 1, 0, len(html), 1, 4096, 0, 0)
    main[16:20] = b"MOBI"
    struct.pack_into(">IIIII", main, 20, 232, 2, 65001, 77, 6)
    for pos in range(40, 80, 4):
        struct.pack_into(">I", main, pos, 0xffffffff)
    struct.pack_into(">IIIIIII", main, 80, 2, 248, len(title), 9, 0, 0, 6)
    struct.pack_into(">I", main, 108, 0xffffffff)
    struct.pack_into(">I", main, 168, 0xffffffff)
    struct.pack_into(">HH", main, 192, 1, 1)
    main += title + b"\0" * 3
    pdb = bytearray(96)
    pdb[:len(title)] = title
    pdb[60:68] = b"BOOKMOBI"
    struct.pack_into(">I", pdb, 68, 3)
    struct.pack_into(">HIIII", pdb, 76, 2, len(pdb), 0, len(pdb) + len(main), 2)
    (HERE / "weather.mobi").write_bytes(pdb + main + html)


def pdf(art):
    c = canvas.Canvas(str(HERE / "lab-notes.pdf"), pagesize=(612, 792), invariant=1)
    c.setAuthor("Reader Lab")
    c.setTitle("Field guide")
    c.setFont("Helvetica-Bold", 24)
    c.drawCentredString(306, 716, "Field guide to the coast")
    c.setFont("Helvetica", 11)
    # Deliberately interleave drawing commands, while preserving visual columns.
    left = ["Morning began with a walk across", "the silent beach. We sampled the water", "and watched seabirds gather at low tide.", "The inlet covers nine acres.",
            "She counted thirty shells.", "Keep your distance from the nests.", "A second walk followed after breakfast.", "This is the end of the eastern trail."]
    right = ["Afternoon fog covered the lighthouse.", "A fishing boat sailed into the bay.", "Three boats stayed at anchor.", "The weather station predicts a storm.",
             "We finished the western trail.", "Remember to return the equipment", "before entering the next section.", "Nightfall arrived at eight."]
    for n, (one, two) in enumerate(zip(left, right)):
        c.drawString(54, 665 - 16 * n, one)
        c.drawString(336, 665 - 16 * n, two)
    c.drawImage(ImageReader(io.BytesIO(art)), 54, 210, width=504, height=268.8)
    c.showPage()
    image = Image.new("L", (1240, 1754), 255)
    pen = ImageDraw.Draw(image)
    font = ImageFont.truetype("DejaVuSans.ttf", 52)
    for n, line in enumerate(["SCANNED FIELD NOTES", "The red boat reached the bay.", "Three birds landed at sunrise.", "The wind was quiet."]):
        pen.text((90, 170 + 112 * n), line, fill=0, font=font)
    c.drawImage(ImageReader(image), 26, 0, width=560, height=792)
    c.showPage()
    c.setFont("Helvetica-Bold", 22)
    c.drawString(50, 714, "Tide records")
    c.setFont("Helvetica", 13)
    for n, row in enumerate([("Location", "Depth", "Surface"), ("Pier", "8 m", "Calm"), ("Cove", "4 m", "Choppy"), ("Harbor", "9 m", "Calm")]):
        for x, word in zip((50, 240, 400), row):
            c.drawString(x, 650 - 24 * n, word)
    c.drawString(50, 460, "1. Record low tide.")
    c.drawString(50, 432, "2. Compare the high tide.")
    c.save()


if __name__ == "__main__":
    simple_texts()
    drawing = local_art()
    epubs(drawing)
    pdf(drawing)
    palm()
