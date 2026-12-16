# Universal Reader V1.1.1 — совместимость импорта PDF с Android 11

**Статус на ONYX BOOX Darwin X: требуется ручная проверка.** Устройство и его отчёт WebView не были доступны. Ни версия WebView на конкретной читалке, ни точный этап её сбоя не подтверждены. Ниже отдельно описаны воспроизведённые дефекты V1.1.0 и направленные исправления. Исходный архив V1.1.0 сохранён без изменений: SHA-256 `5349bf166a10054253694079f1a260f694b4767be10418f7eb7ae45a553f1d79`.

## Аудит исходной цепочки

| Компонент | Что было в V1.1.0 |
|---|---|
| Android | Capacitor Android 8.7.1, Capacitor App 8.1.2; Gradle-проект minSdk 24, compileSdk и targetSdk 36; ресурс приложения загружается на локальном HTTPS-origin. Android 11 — API 30. Уровень API не определяет версию поставщика WebView. |
| Кнопка «Импорт» | Скрытый `input type=file multiple`. `BridgeWebChromeClient` вызывает `FileChooserParams.createIntent()` и передаёт WebView URI результата, включая ClipData. Приложение не гарантирует конкретный Intent Action, не читает выбранный URI через свой ContentResolver и не делает управляемой копии до появления JS File. |
| Хранилище | IndexedDB v1, шесть существующих хранилищ. PDF как Blob в транзакции с карточкой книги. Capacitor Filesystem и OPFS для импорта не используются; native SAF уже применялся отдельно для экспорта резервной копии. |
| PDF | PDF.js 6.5.438, legacy JavaScript и локальные assets/worker/renderer. Для больших документов используются диапазоны Blob, а не растеризация всего PDF. Движок загружается после регистрации. |
| Этапы | HTML picker → проверка Blob и сигнатуры → commit IndexedDB → фоновый вызов `ImportQueue.process` → PDF.js metadata/обложка. |

## Как дифференцировали причину

1. Сборка V1.1.0 в Chromium 160 импортировала обычный PDF, скан и смешанный многостраничный PDF. Это браузерный контроль, не обычный Android-телефон.
2. В реальных старых настольных Chromium на **тех же релизных байтах V1.1.0** удалось получить сбой по кнопке импорта. Операция, подтвердившаяся при остановке отладчика после фиксации Blob: `ImportQueue.process → signal.throwIfAborted()`. В этом Web API метода нет; `TypeError` возникает **до запуска PDF.js**. При временном добавлении метода видны следующие независимые барьеры: синтаксис статических блоков классов, Promise.withResolvers и сырая поставка worker, не прошедшая транспиляцию Vite.
3. В Chromium 160 спрогнозированный отказ Blob проверили отдельно через целевую симуляцию `DataCloneError` при записи в `IndexedDB files.add`. Исходная версия не создала карточку; это корректный откат, но без запасного способа сохранения. Это не признак того, что на BOOX произошёл именно DataCloneError.
4. Зависимость старого пути от выданного WebView URI выявлена при проверке кода. Нет доказательства, что именно провайдер BOOX отдаёт нечитаемый/укороченный поток. Поэтому новая версия сохраняет обе ветки выбора, записывает этап ошибки и корректно обрабатывает такой случай вместо привязки к названию устройства.

## Что меняет V1.1.1

- **Выбор на Android 11.** Обычная кнопка на API ≤30 выбирает SAF, если нативный мост доступен. На новых телефонах и Web/PWA/Desktop по умолчанию остаётся работающий HTML picker. На Android оба пути можно выбрать вручную. Данные с URI передаются через `ContentResolver`, без трактовки URI как пути. Читаются OpenableColumns и MIME, но проверка требует доступных байтов и правильной сигнатуры. Отмена, отсутствие доступа и нехватка места различаются.
- **Доступ и перенос.** Буферизованное чтение и приложение-владелец временной копии; веб-код получает только ограниченное содержимое, которым владеет приложение. Провайдеру не возвращаются документы и произвольные пути. Глобальные разрешения хранилища и постоянный доступ к исходным URI не нужны: книга живёт локально после commit. Обработка нескольких файлов не требует сериализовать весь PDF в Base64.
- **Сохранение.** IndexedDB остаётся единственной библиотекой. Если браузер отказывается хранить Blob, используются небольшие ArrayBuffer-сегменты с проверкой и финальной атомарной ссылкой. Квота, отказ прав и отмена не обходятся переключением протокола или повтором вслепую. Незаконченный импорт не создаёт карточку без файла; существующие карточки, закладки, заметки, прогресс и резервные копии не переводятся принудительно на другой способ.
- **Производительность.** Название и исходник фиксируются прежде разбора. Один тяжёлый процесс на Android; никакой генерации всех страниц, OCR или глобального текстового индекса при импорте. В консервативном сценарии PDF.js проверяет метаданные/страницы без растеризации обложки; миниатюра пробуется отдельно после открытия книги. Неудача обложки не блокирует чтение. Поддержка старого Chromium не убирает оригинальный PDF и adaptive reflow.
- **Диагностика.** Для каждой попытки фиксируются код, этап, тип выбора, класс URI (не сам URI), MIME, размер, длительность, backend, устройство и версии, если доступны. Ошибки нормализуются до безопасных кодов и известных координат стека; не записываются имя, путь, исходный текст или raw exception с данными провайдера. В библиотеке есть локальный экспорт JSON и очистка истории; автоматически ничего не отправляется.

Источники API: [Android ContentResolver](https://developer.android.com/reference/android/content/ContentResolver), [ACTION_OPEN_DOCUMENT](https://developer.android.com/reference/android/content/Intent#ACTION_OPEN_DOCUMENT), [Scoped Storage Android 11](https://developer.android.com/about/versions/11/privacy/storage), [Capacitor v8 Web API](https://capacitorjs.com/docs/v8/core-apis/web). Точное поведение проверялось по закреплённому исходнику Capacitor 8.7.1, а не по предположению о произвольном `content://`.

## Ручная проверка на устройстве

См. отдельный [чек-лист BOOX и обычного Android](docs/testing/BOOX-MANUAL-RU.md). Сначала установите отдельную Preview, не удаляя V1.1.0. Сохраните старую библиотеку через `.uread`; восстановление заменяет содержимое целевой библиотеки. Убедитесь, что новая версия открывает тот же PDF после полного закрытия приложения, а затем проверьте закладки/заметки. При повторении ошибки экспортируйте диагностику и сообщите способ выбора и номер попытки; отправлять сам PDF не требуется.

## Точные операции и ограничения

- Контроль: Linux headless Chromium **86.0.4240.0, 88.0.4298.0, 92.0.4512.0**. Ошибка `signal.throwIfAborted is not a function` в `src/storage/ImportQueue.ts` V1.1.0 после коммита Blob подтверждена. После этого в отдельном промежуточном опыте страница показывала текстовый слой, но растр был белым: `compileFontInfo` PDF.js ожидал `ArrayBuffer.transferToFixedLength`. Целевая совместимость исправляет и этот этап, а браузерный тест проверяет пиксели, не одно наличие текста.
- В автоматическом тесте на всех трёх старых движках и Chromium **160.0.8195.19** подтверждены статус «Готово», страницы, оригинальный растр, текстовый слой, adaptive reflow и перезапуск. В старом WebView не ослабляется CSP для поддержки WASM; это не заявление о всех форматах на любом старом WebView.
- Native SAF читает `openAssetFileDescriptor(uri, "r", cancellation)` и `createInputStream()` с буфером 64 КиБ. Лимит источника 256 МиБ, не более 128 уникальных выбранных URI на запрос. Если прямой same-origin proxy недоступен, только резервный маршрут передаёт ограниченные части по 192 КиБ; ни один ответ не содержит целого кодированного PDF. На стадии передачи WebView хранит Blob, поэтому большой файл всё равно требует достаточного места и памяти браузера.
- IDB fallback использует части по 512 КиБ, не зависит от OPFS. Части незавершённого импорта не видны в библиотеке; после ошибки/отмены они убираются сразу, оставшиеся после аварийного выхода очищаются после старения отметки. Откат на старый бинарник на том же origin после использования сегментов не предусмотрен: сохраните .uread и восстановите в поддерживаемой версии.
- На совместимом Android после ошибки до коммита повторно выберите файл: неудачные большие Blob не остаются в памяти очереди. После коммита есть «Повторить» без повторного выбора. Родные системные экраны и лимит памяти самого BOOX проверяет только ручной сценарий.

## Тесты и артефакты

- Пакеты устанавливаются воспроизводимо из lockfile. Чистая сборка Vite и проверка TypeScript прошли, полученные файлы с чистой установки побайтово совпали с поставкой. npm audit на момент запуска: 0 известных уязвимостей. Дополнительных runtime-зависимостей для SAF/IndexedDB не добавлено.
- 149 модульных тестов Vitest прошли на финальных исходниках. Дополнительно 2 браузерных сценария на каждой из четырёх версий Chromium (8/8 выполнений: реальный движок и контролируемая симуляция отсутствующих API, одно и то же приложение).
- Android JVM: 13/13. Robolectric 4.16.1 **Android 11 API 30**: 5/5 дополнительных проверок с моделируемым ContentProvider и маршрутом Capacitor (вместе 18/18). Семь инструментальных AndroidX-сценариев собраны, но не запускались. Это не физический телефон, BOOX или AVD.
- Проверка памяти отдельных операций: синтетический поток 256 МиБ нативно скопирован в desktop Java 21 с heap 16 МиБ, SHA совпал, максимальный запрос 64 КиБ; превышение на байт отклонено без остатка. Это ограничение Java heap теста, не замер полной памяти Android. В Chromium резервное сохранение PDF 33 578 374 байт с искусственным отказом Blob выполнило 65 операций ≤512 КиБ, чтение после перезапуска подтвердилось. PDF 4 096 страниц / 22,7 МБ открывался с двумя отрисованными страницами в тестовом viewport (не обработка всех страниц и не замер BOOX).
- Android Preview: `app.universalreader.reader.preview111`, `1.1.1-preview` (3), minSDK 24, target 36. Отдельная подпись для тестовой сборки, v2/zipalign/CRC проверены. Все 261 файла Web/PWA совпали побайтово с APK. Ни broad storage permission, ни временных файлов пользователя, ни ключей в поставке нет. Результат на обычном Android-смартфоне и на Darwin X: **аппаратное тестирование не выполнялось**.
- Тестовый ZIP содержит три коротких PDF и отдельный большой необязательный PDF, инструкции и контрольные суммы образцов. Не содержит пользовательских документов.

### Конфигурация работы

Шесть внутренних субагентов запущены с конфигурацией GPT‑6.3 Astra / max. Отдельные сессии Codex и Work не запускались. Серверная телеметрия модели ведущего процесса и расход лимитов недоступны.

### Финальный браузерный прогон

**66 прошли, 1 пропущен** на файлах поставляемой production-сборки (Chromium 160.0.8195.19). Пропущен опциональный старый сценарий, которому нужен дополнительный архив V1.0.0. Реальный переход с **V1.1.0** проверен отдельно в том же прогоне: прежний origin и новый профиль с `.uread`. Сохранились исходные байты PDF, EPUB, закладка, позиция, избранное, язык и тема. Проверены повторное открытие после отключения сети и перезапуска процесса Chromium, ошибки квоты, отказ Blob, отмена, retry, и имитация ответов Capacitor API 30 и 34.
Время до упаковки около 12 минут по часам, без суммирования параллельных работ.

### Файлы относительно V1.1.0

- A `android/app/src/androidTest/java/app/universalreader/reader/NativeImportTest.java`
- A `android/app/src/androidTest/java/app/universalreader/reader/NativeRouteTest.java`
- A `android/app/src/main/java/app/universalreader/reader/ImportStream.java`
- A `android/app/src/main/java/app/universalreader/reader/ReaderImportPlugin.java`
- A `android/app/src/test/java/app/universalreader/reader/ImportStreamTest.java`
- A `docs/prompts/BOOX_DARWIN_X_SPEC.md`
- A `docs/testing/BOOX-MANUAL-RU.md`
- A `src/compat/pdf-buffer.ts`
- A `src/compat/runtime.ts`
- A `src/compat/viewport.css`
- A `src/compat/webview.ts`
- A `src/platform/ImportDiagnosticsPanel.tsx`
- A `src/platform/importCopy.ts`
- A `src/platform/importDiagnostics.ts`
- A `src/platform/importPolicy.ts`
- A `src/platform/nativeImport.ts`
- A `src/storage/database.ts`
- A `src/storage/media.ts`
- A `tests/android/ImportHeapCheck.java`
- A `tests/boox-android11.init.gradle`
- A `tests/boox-android11/java/app/universalreader/reader/Api30ProviderTest.java`
- A `tests/boox-android11/resources/robolectric.properties`
- A `tests/boox-apk.py`
- A `tests/boox-diagnostics.e2e.ts`
- A `tests/boox-diagnostics.test.ts`
- A `tests/boox-journey.e2e.ts`
- A `tests/boox-policy.test.ts`
- A `tests/boox-storage.e2e.ts`
- A `tests/boox-storage.test.ts`
- A `tests/boox-webview.e2e.ts`
- A `tests/native-import.test.ts`
- M `ARCHITECTURE.md`
- M `CHANGELOG.md`
- M `DEVELOPMENT_ROADMAP.md`
- M `DEVELOPMENT_STATUS.md`
- M `MASTER_DEVELOPMENT_SPEC.md`
- M `README.md`
- M `android/app/build.gradle`
- M `android/app/src/debug/res/values/strings.xml`
- M `android/app/src/main/java/app/universalreader/reader/BackupStream.java`
- M `android/app/src/main/java/app/universalreader/reader/MainActivity.java`
- M `android/app/src/main/java/app/universalreader/reader/ReaderBackupPlugin.java`
- M `android/app/src/test/java/app/universalreader/reader/BackupStreamTest.java`
- M `docs/platform/README.md`
- M `package-lock.json`
- M `package.json`
- M `src-tauri/Cargo.toml`
- M `src-tauri/tauri.conf.json`
- M `src/core/load.ts`
- M `src/djvu/decoder.worker.ts`
- M `src/formats/worker.ts`
- M `src/main.tsx`
- M `src/pdf/PdfView.tsx`
- M `src/pdf/README.md`
- M `src/pdf/assets.mjs`
- M `src/pdf/index.ts`
- M `src/pdf/layout.worker.ts`
- M `src/pdf/pdf.css`
- M `src/platform/save.ts`
- M `src/storage/ImportQueue.ts`
- M `src/storage/ImportStatus.tsx`
- M `src/storage/Library.tsx`
- M `src/storage/index.ts`
- M `src/storage/strings.ts`
- M `src/ui/Reader.tsx`
- M `vite.config.ts`
