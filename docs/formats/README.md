# Document formats

Use Original PDF for exact layout, complex tables and scans. Adaptive PDF is a best-effort interpretation of PDF text geometry, not a lossless conversion. OCR is local and intended for eligible English scans. Files are not sent to a server.

EPUB and FB2 are read as chapters, with local media where supported. Custom fonts, arbitrary CSS, active embedded media, remote links and DRM are not guaranteed. See the format engine notes and DEVELOPMENT_STATUS.md for exact limits. TXT, HTML, Markdown, DOCX and RTF are text-oriented display formats, not desktop publishing editors.

## DjVu/DJV (V1.1.0)

Доступны файлы с оригинальной DjVu-сигнатурой, с одной страницей или встроенным многостраничным контейнером. Формат определяется по байтам, а не только по расширению. Однофайловый индекс, требующий внешние страницы, не разрешается догружать по сети. Декодер работает локально в worker; адаптивный текст и распознавание не меняют исходный файл. Желательно выбирать оригинал для колонок, уравнений и страниц, у которых встроенный порядок текста неверен.
