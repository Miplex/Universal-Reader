# Changelog

## 1.2.1
- In-reader text size: step buttons, slider, CSS px readout, reset and live sample.
- Per-document typography overrides and reusable profiles, separate from UI scale.
- Text layout holds the reading passage during typography changes without re-opening the document.
- Fixed-layout PDF and DjVu keep page zoom separate from Adaptive text settings.

## 1.2.0

- Независимая типографика интерфейса с масштабом 85–140%, живым предпросмотром, шаговыми кнопками, ползунком и сбросом.
- Общий контроллер навигации; горизонтальный свайп в одностраничном PDF и настройки жестов; границы страниц, защита прокрутки и выделения.
- Android: настраиваемые боковые кнопки, отдельное опциональное листание громкостью, локальная диагностика распознанной клавиши. Физическая проверка Darwin X остаётся открытой.
- Android Preview 1.2.0: отдельный идентификатор приложения, чтобы сохранить прежнюю библиотеку до проверки миграции.

## 1.1.1
- Android 11-compatible document input through the system Storage Access Framework, with the original file picker retained.
- Address pre-PDF import failures on older Chromium APIs, protect durable registration and defer optional PDF thumbnails on the conservative path.
- New private local import diagnostics and explicit errors; retain existing library schema and data.
- BOOX Preview uses a separate application ID; see migration instructions before uninstalling either older preview.

## 1.1.0
- Added the local DjVu/DJV engine, original and adaptive readers, and clearly opt-in multilingual OCR.
- File-first staged importing with resumable per-document processing and explicit duplicate decisions.
- Centralized browser and Capacitor Android Back navigation.
- Existing browser database kept in place; Android Preview uses a different package for a side-by-side test with 1.0.0. Verify a .uread restore before removing the old app.

## 1.0.0
- First standalone Universal Reader codebase.
