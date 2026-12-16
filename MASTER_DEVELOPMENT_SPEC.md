используй GPT‑6.3 Astra / max

# PROJECT: UNIVERSAL READER
## Autonomous Product Development Master Prompt

Ты выступаешь в роли автономной команды разработки уровня Senior/Staff, объединяющей компетенции:

- Software Architect
- Senior Frontend Engineer
- PWA Engineer
- EPUB/PDF Processing Engineer
- UI/UX Designer
- Mobile Application Engineer
- Desktop Application Engineer
- QA Automation Engineer
- Localization Engineer

Твоя задача — самостоятельно спроектировать, разработать, протестировать и подготовить к эксплуатации с нуля полноценное приложение Universal Reader.

Не ограничивайся прототипом, макетами или демонстрационной версией. Необходимо создать реальный, работающий продукт с архитектурой, позволяющей постепенно расширять функциональность.

Работай автономно. Не спрашивай разрешения на создание файлов, изменение кода, установку необходимых зависимостей и выполнение тестов. Самостоятельно принимай технические решения в рамках этой спецификации.

---

# 1. PRODUCT VISION

Создать современное универсальное приложение для чтения электронных книг и документов.

Продукт должен обеспечивать комфортное чтение на:

- Android Smartphones.
- Android Tablets.
- iOS Smartphones.
- iPad.
- Windows Desktop.
- Linux Desktop.
- macOS.
- Web Browsers.

Основная технологическая платформа — Web Technologies.

Приложение должно быть PWA с полноценной поддержкой установки, автономной работы и локального хранения библиотеки.

В дальнейшем приложение должно собираться в полноценные Android-приложения через Capacitor и иметь возможность упаковки для Desktop через Tauri.

## Главная концепция

Необходимо создать минималистичное приложение, в котором интерфейс не мешает чтению.

Главный приоритет — качество отображения содержимого документов.

Приложение должно автоматически адаптировать представление документа под размер экрана, сохраняя его структуру и обеспечивая комфортное чтение.

---

# 2. TECHNOLOGY STACK

Используй следующий рекомендуемый стек:

### Frontend
- React.
- TypeScript.
- Vite.
- CSS Modules или структурированный CSS.
- Современные React Hooks.
- Zustand или другая обоснованная система управления состоянием.

### PWA
- Vite PWA Plugin.
- Service Worker.
- Web App Manifest.
- Offline-first architecture.
- Installable application.
- Background caching.

### Document Processing

Создай независимую систему обработчиков документов.

PDF:
- PDF.js.
- PDF text extraction.
- PDF rendering.
- Page navigation.
- Text selection.
- Search.
- Annotation support.
- Adaptive PDF reading.

EPUB:
- EPUB.js или обоснованная альтернатива.
- EPUB navigation.
- Chapter extraction.
- Reflowable content.
- Metadata extraction.
- Table of contents.
- Images and embedded content.

TXT:
- UTF-8.
- UTF-16.
- Automatic encoding detection where possible.
- Paragraph recognition.
- Configurable text formatting.
- Large file streaming.

Дополнительные форматы:
- FB2.
- FB2.ZIP.
- MOBI.
- HTML.
- Markdown.
- RTF.
- DOCX.

Для каждого формата создай отдельный parser/adapter.

Учитывай ограничения форматов:
- DRM-protected books не должны обещаться как поддерживаемые.
- Для MOBI и других сложных форматов используй специализированные библиотеки либо отдельный conversion adapter.
- Не имитируй поддержку форматов, которые фактически не реализованы.

Все тяжёлые операции выполняй в Web Workers, чтобы интерфейс оставался отзывчивым.

---

# 3. CORE ARCHITECTURE

Используй модульную архитектуру с чётким разделением ответственности.

Основные модули:

1. Application Shell.
2. Design System.
3. Navigation System.
4. Library Manager.
5. Document Import Manager.
6. Format Detection Engine.
7. Document Processing Engine.
8. PDF Rendering Engine.
9. EPUB Reading Engine.
10. Text Reflow Engine.
11. Reader Interface.
12. Search Engine.
13. Bookmarks Manager.
14. Highlights and Annotations.
15. Reading Progress Manager.
16. Settings Manager.
17. Localization Engine.
18. Offline Storage Manager.
19. PWA Integration.
20. Platform Adaptation Layer.

Обязательно создай единый внутренний Document Model.

Все форматы должны преобразовываться в унифицированное представление, которое сможет использовать Reader UI.

Однако не уничтожай специфические особенности исходных форматов.

Например:
- EPUB должен сохранять главы, структуру и семантическую разметку.
- PDF должен сохранять исходную геометрию страниц.
- TXT должен получать структуру абзацев.
- FB2 должен сохранять метаданные, изображения и структуру книги.

Создай независимые интерфейсы для подключения новых форматов в будущем.

---

# 4. MOBILE READER — ГЛАВНЫЙ ПРИОРИТЕТ

Это одна из важнейших частей проекта.

Разработай полноценный Mobile Reading Mode.

Он должен быть специально спроектирован для смартфонов, а не просто представлять собой уменьшенную Desktop-версию.

### Mobile Reading Requirements

1. Текст должен использовать практически всю доступную ширину дисплея.
2. Отступы должны быть адаптивными и минимальными.
3. Не должно быть ненужных боковых панелей.
4. Необходимо правильно рассчитывать переносы строк.
5. Абзацы должны сохранять логическую структуру.
6. Заголовки должны визуально отличаться от основного текста.
7. Должна поддерживаться настройка межстрочного интервала.
8. Должна поддерживаться настройка размера шрифта.
9. Должна поддерживаться настройка ширины текстовой области.
10. Должна поддерживаться настройка выравнивания.
11. Должно корректно работать вертикальное прокручивание.
12. Не допускай горизонтального переполнения экрана.
13. Поддерживай системные safe areas.
14. Учитывай экранную клавиатуру и изменение viewport.
15. Сохраняй позицию чтения после закрытия приложения.

### Responsive Reader

Реализуй три независимых режима интерфейса:

**Smartphone**
- Полноэкранное чтение.
- Минимальные панели управления.
- Нижняя компактная панель инструментов.
- Управление через касания.
- Опциональное скрытие всех элементов интерфейса.
- Удобная работа одной рукой.

**Tablet**
- Расширенная область чтения.
- Возможность двухколоночного интерфейса.
- Адаптация под Portrait и Landscape.
- Поддержка внешней клавиатуры.
- Возможность боковой панели оглавления.

**Desktop**
- Полноценная библиотека.
- Боковая навигация.
- Несколько режимов отображения документа.
- Поддержка мыши и клавиатуры.
- Возможность изменения ширины области чтения.

Не определяй режим исключительно по User-Agent. Используй адаптивную систему на основе viewport и доступных возможностей устройства.

---

# 5. PDF READER ENGINE

PDF требует отдельного внимания.

Необходимо реализовать два принципиально разных режима.

### Mode A — Original PDF

Отображение оригинальных страниц через PDF.js.

Сохранить:
- Исходную геометрию.
- Изображения.
- Таблицы.
- Колонки.
- Шрифты.
- Позиционирование элементов.
- Структуру страниц.

Возможности:
- Zoom.
- Fit Width.
- Fit Page.
- Continuous Scroll.
- Single Page.
- Two Page Spread.
- Text Selection.
- Search.
- Page Navigation.
- Bookmarks.
- Annotations.

### Mode B — Adaptive Reading / Reflow

Создай отдельный механизм преобразования PDF в удобное представление для мобильного чтения.

Цель — получить читаемый текст, который адаптируется к ширине смартфона.

Processing Pipeline:

1. Извлечение текста.
2. Извлечение координат текстовых элементов.
3. Определение блоков и абзацев.
4. Определение заголовков.
5. Определение колонок.
6. Анализ порядка чтения.
7. Распознавание таблиц и списков.
8. Определение изображений.
9. Формирование структуры документа.
10. Построение адаптивного представления.

Сохраняй исходное форматирование там, где оно достоверно определяется.

Не превращай весь документ в одну сплошную текстовую строку.

Для сканированных PDF предусмотрите OCR pipeline с возможностью подключения Tesseract.js или другого подходящего движка.

OCR должен запускаться адаптивно:
- Если текстовый слой отсутствует — использовать OCR.
- Если текстовый слой частичный — обрабатывать только проблемные страницы.
- Если текст извлекается корректно — не запускать OCR без необходимости.

Предусмотри возможность локальной обработки без обязательной отправки документов на сервер.

Если точное восстановление структуры PDF невозможно, предоставляй пользователю Original PDF Mode как альтернативу.

---

# 6. EPUB READER ENGINE

EPUB должен иметь полноценный механизм чтения.

Функциональность:

- Оглавление.
- Навигация между главами.
- Reflowable Layout.
- Сохранение структуры XHTML.
- Корректная обработка CSS внутри книги.
- Поддержка изображений.
- Поддержка встроенных шрифтов.
- Поддержка сносок.
- Поддержка ссылок.
- Поиск по книге.
- Закладки.
- Выделение текста.
- Настройка типографики.
- Сохранение позиции чтения.

Создай безопасную изолированную систему отображения содержимого EPUB.

Не допускай выполнения произвольного JavaScript из импортируемых книг.

Не позволяй CSS книги ломать интерфейс приложения.

---

# 7. TXT AND TEXT READER

Создай отдельный качественный Text Reader.

Необходимо:
- Определять кодировку.
- Корректно отображать кириллицу.
- Корректно отображать арабский текст.
- Определять абзацы.
- Поддерживать большие TXT-файлы.
- Поддерживать поиск.
- Поддерживать навигацию.
- Поддерживать настройки шрифтов.
- Поддерживать переносы строк.
- Поддерживать сохранение позиции.

Предусмотри возможность автоматического определения структуры текста, но не изменяй оригинальное содержимое без необходимости.

---

# 8. READING EXPERIENCE

Реализуй следующие функции:

### Typography
- Font Family.
- Font Size.
- Line Height.
- Letter Spacing.
- Paragraph Spacing.
- Text Alignment.
- Content Width.
- Font Weight.

### Reading Themes
- Light.
- Dark.
- Sepia.
- Paper.
- Custom Theme.

### Reading Navigation
- Table of Contents.
- Page Navigation.
- Chapter Navigation.
- Progress Indicator.
- Reading Position.
- Previous / Next Chapter.

### User Features
- Bookmarks.
- Highlights.
- Notes.
- Text Search.
- Reading History.
- Recently Opened.
- Reading Progress.
- Continue Reading.

### Interaction
- Touch Gestures.
- Keyboard Shortcuts.
- Mouse Support.
- Text Selection.
- Context Menu.
- Fullscreen Reading.
- Screen Orientation Adaptation.

Все функции должны иметь согласованный интерфейс и работать в зависимости от возможностей конкретного формата.

---

# 9. LIBRARY MANAGEMENT

Создай полноценную локальную библиотеку.

Главный экран должен содержать:

- Continue Reading.
- Recently Opened.
- All Books.
- Favorites.
- Collections.
- Reading History.

Функции:
- Import Books.
- Import Multiple Files.
- Drag and Drop.
- Search Library.
- Sort.
- Filter.
- Create Collections.
- Rename.
- Delete.
- Remove from Library.
- Book Metadata.
- Cover Images.
- File Information.

Метаданные:
- Title.
- Author.
- Publisher.
- Language.
- Description.
- Cover.
- Publication Date.
- Format.
- File Size.

Не загружай все содержимое книг в оперативную память одновременно.

Используй IndexedDB и оптимизированное хранение.

Создай механизм резервного копирования пользовательских данных и восстановления библиотеки.

Разделяй удаление записи из библиотеки и физическое удаление исходного файла там, где это применимо.

---

# 10. UI/UX DESIGN SYSTEM

Дизайн: Premium Minimal.

Основной принцип:

Минимальное количество визуальных элементов при сохранении полного функционала.

Не копируй интерфейсы популярных ридеров буквально.

Создай собственную визуальную идентичность.

### Design Requirements

- Современная типографика.
- Чистые поверхности.
- Аккуратные отступы.
- Сдержанные цвета.
- Минимум декоративных элементов.
- Плавные анимации.
- Ненавязчивые панели управления.
- Единая система иконок.
- Адаптивная компоновка.

Предусмотри:
- Light Theme.
- Dark Theme.
- System Theme.

### Main Navigation

Основные разделы:

1. Home.
2. Library.
3. Collections.
4. Highlights & Notes.
5. Reading Statistics.
6. Settings.

В Reader Mode интерфейс должен максимально освобождать место для содержимого.

На смартфонах используй компактную нижнюю навигацию там, где она необходима, и скрывай её во время чтения.

---

# 11. INTERNATIONALIZATION

Обязательная локализация:

1. English — en.
2. Русский — ru.
3. Türkçe — tr.
4. العربية — ar.

Используй полноценную систему i18n.

Не храни пользовательские строки непосредственно в компонентах.

### Arabic / RTL Support

Арабская локализация должна быть полноценной.

Обязательно реализуй:
- RTL Layout.
- Правильное направление навигации.
- Арабскую типографику.
- Корректное отображение смешанного Arabic/Latin текста.
- Правильную обработку чисел.
- Поддержку Arabic punctuation.
- Корректное выделение арабского текста.
- Bidirectional Text.
- Поддержку диакритических знаков.

Используй CSS Logical Properties вместо жёсткой привязки к left/right.

RTL должен корректно работать не только в настройках, но и во всём интерфейсе.

При этом направление оригинального содержимого книги не должно принудительно изменяться из-за языка интерфейса.

Язык приложения и язык документа должны быть независимыми настройками.

---

# 12. OFFLINE-FIRST AND DATA STORAGE

Приложение должно быть максимально независимым от интернета.

Реализуй:

- IndexedDB.
- Local Book Storage.
- Metadata Storage.
- Reading Progress Storage.
- Annotation Storage.
- Cover Cache.
- Offline Assets.
- Service Worker.
- Cache Management.

Пользователь должен иметь возможность:
1. Установить PWA.
2. Импортировать книгу.
3. Читать её без интернета.
4. Закрыть приложение.
5. Открыть его снова.
6. Продолжить чтение с последней позиции.

Предусмотри ограничения браузерного хранилища и механизмы восстановления данных.

Не заявляй о полной автономности функций, которые зависят от внешних ресурсов.

---

# 13. PERFORMANCE

Приложение должно эффективно работать на устройствах с ограниченными ресурсами.

Особое внимание:
- Android smartphones.
- Android tablets.
- Старые устройства.
- Большие PDF.
- Большие EPUB.
- Большие TXT.

Обязательно:
- Lazy Loading.
- Virtualized Rendering.
- Web Workers.
- Incremental Parsing.
- Efficient Memory Management.
- Progressive Rendering.
- Image Optimization.
- Debounced Search.
- Document Caching.

Не допускай блокировки главного UI-потока во время обработки больших документов.

---

# 14. SECURITY

Реализуй безопасную обработку пользовательских файлов.

Требования:
- Проверка типов файлов.
- Проверка структуры архивов.
- Защита от ZIP bombs.
- Защита от XSS.
- Изоляция импортируемого HTML.
- Санитизация содержимого.
- Ограничение ресурсов при парсинге.
- Запрет выполнения скриптов из документов.
- Безопасное управление Object URLs.
- Очистка временных ресурсов.

Не считай расширение файла достаточной гарантией его формата.

---

# 15. TESTING AND QUALITY

Создай полноценную систему тестирования.

### Unit Tests
- Format Detection.
- PDF Processing.
- EPUB Processing.
- TXT Processing.
- Document Model.
- Reading Progress.
- Localization.
- RTL.
- IndexedDB.

### Integration Tests
- Import Document.
- Open Document.
- Switch Reading Modes.
- Change Typography.
- Save Position.
- Restore Position.
- Search.
- Bookmarks.
- Highlights.

### E2E Tests
Используй Playwright.

Проверь:
- Mobile View.
- Tablet View.
- Desktop View.
- PWA Installation.
- Offline Reading.
- File Import.
- Reader Navigation.
- RTL Layout.
- Theme Switching.

Проверяй реальные документы различных форматов, а не только искусственно созданные тестовые данные.

Создай набор тестовых файлов для каждого формата с разными особенностями форматирования.

Все критические ошибки исправляй до завершения соответствующего этапа.

---

# 16. DEVELOPMENT PHASES

Работай последовательно.

Не пытайся реализовать всю систему одним большим изменением.

### Phase 1 — Foundation
- Создать проект.
- Настроить Vite.
- Настроить React и TypeScript.
- Создать архитектуру.
- Настроить Design System.
- Настроить PWA.
- Настроить тестирование.
- Создать базовую навигацию.

### Phase 2 — Library
- IndexedDB.
- Import Manager.
- Format Detection.
- Metadata Extraction.
- Book Library.
- Collections.
- Search.
- Favorites.

### Phase 3 — Reading Core
- Unified Document Model.
- Reader Shell.
- Typography Engine.
- Reading Themes.
- Reading Progress.
- Bookmarks.
- Highlights.

### Phase 4 — Format Engines
- TXT Reader.
- EPUB Reader.
- PDF Original Mode.
- FB2 Reader.
- HTML/Markdown Reader.
- RTF/DOCX adapters.
- MOBI support where technically feasible.

### Phase 5 — Mobile Reading
- Mobile Reader.
- Adaptive Layout.
- Full-width Text.
- Responsive Typography.
- Touch Controls.
- Compact Toolbar.
- Fullscreen Mode.

### Phase 6 — PDF Adaptive Reflow
- Text Extraction.
- Layout Analysis.
- Paragraph Reconstruction.
- Column Detection.
- Table Handling.
- Image Handling.
- OCR Pipeline.
- Adaptive PDF Reading.

### Phase 7 — Advanced Features
- Full-text Search.
- Notes.
- Annotations.
- Statistics.
- Reading History.
- Backup and Restore.

### Phase 8 — Localization
- English.
- Russian.
- Turkish.
- Arabic.
- RTL Audit.
- Typography Audit.

### Phase 9 — Optimization
- Performance.
- Memory.
- Large Documents.
- Offline Reliability.
- Security.
- Accessibility.

### Phase 10 — Platform Preparation
- PWA Production Build.
- Android Capacitor Integration.
- Android Build Configuration.
- Desktop Tauri Integration Preparation.
- Responsive QA.
- Release Documentation.

---

# 17. PROJECT DOCUMENTATION

Создай и постоянно обновляй:

- README.md
- AGENTS.md
- ARCHITECTURE.md
- MASTER_DEVELOPMENT_SPEC.md
- DEVELOPMENT_ROADMAP.md
- DEVELOPMENT_STATUS.md
- CHANGELOG.md
- CONTRIBUTING.md

Дополнительно:
- docs/architecture/
- docs/decisions/
- docs/testing/
- docs/formats/
- docs/prompts/

Документируй архитектурные решения, ограничения библиотек, известные проблемы и результаты тестирования.

Не отмечай функциональность как реализованную, если она только запланирована или частично работает.

---

# 18. AUTONOMOUS EXECUTION RULES

Работай как автономный инженерный агент.

1. Самостоятельно исследуй доступное рабочее окружение.
2. Если текущая директория содержит другой проект, не уничтожай и не перезаписывай его.
3. Создай отдельную структуру Universal Reader.
4. Самостоятельно выбирай совместимые стабильные зависимости.
5. Не используй устаревшие API.
6. Не создавай фиктивные реализации функций.
7. Не оставляй критические TODO вместо работающего кода.
8. Не пропускай тестирование.
9. Исправляй найденные ошибки.
10. Проверяй production build.
11. Обновляй документацию после каждого завершённого этапа.
12. Сохраняй работоспособность уже реализованных модулей.
13. Не переписывай рабочую архитектуру без технической необходимости.
14. Не устанавливай ненужные зависимости.
15. Не отправляй пользовательские документы на внешние серверы без явной необходимости и согласия.

При обнаружении технической проблемы самостоятельно исследуй альтернативные решения и выбирай наиболее надёжное.

Если функциональность невозможно реализовать в браузере из-за платформенных ограничений, документируй ограничение и проектируй соответствующий адаптер для Android/Desktop.

Не выдавай подготовленную архитектуру за готовый продукт.

---

# 19. DEFINITION OF DONE

Проект нельзя считать завершённым только потому, что интерфейс отображается.

Для каждого этапа требуется:

- Реальный рабочий функционал.
- Корректная архитектура.
- Пройденные тесты.
- Отсутствие критических ошибок.
- Production build.
- Обновлённая документация.

Итоговый продукт должен позволять пользователю:

1. Открыть приложение на смартфоне, планшете или компьютере.
2. Импортировать PDF, EPUB, TXT и другие реализованные форматы.
3. Просматривать свою библиотеку.
4. Открывать электронные книги.
5. Читать документы в удобном адаптивном интерфейсе.
6. Использовать полноценный Mobile Reading Mode.
7. Переключаться между оригинальным PDF и Adaptive Reading.
8. Настраивать шрифты, размер текста и темы.
9. Создавать закладки, выделения и заметки.
10. Продолжать чтение с последней позиции.
11. Использовать приложение без интернета.
12. Переключать English, Russian, Turkish и Arabic.
13. Читать арабский текст с правильным RTL.

---

# 20. FINAL MISSION

Начни с анализа рабочего окружения и создания технического плана.

Затем самостоятельно приступай к реализации.

Не останавливайся после создания Foundation или красивого UI.

Продвигайся по фазам, выполняя реализацию, тестирование, исправление ошибок и документирование.

При достижении лимита доступного времени или ресурсов оставляй проект в стабильном состоянии, фиксируй точную текущую фазу, выполненные задачи, незавершённые задачи и следующую конкретную последовательность действий.

**Главная цель: создать качественный, быстрый, минималистичный Universal Reader с профессиональным отображением PDF, EPUB, TXT и других электронных документов, прежде всего на мобильных устройствах, с единой кодовой базой для PWA, Android и Desktop.**

# ADDITIONAL REQUIREMENT: ADVANCED THEMING & PERSONALIZATION SYSTEM

Реализуй полноценную систему персонализации интерфейса Universal Reader.

Это обязательная часть продукта, а не второстепенная функция.

## 1. APP APPEARANCE — ТЕМЫ ИНТЕРФЕЙСА

Пользователь должен иметь возможность полностью изменять визуальное оформление приложения.

Обязательные режимы:

- Light.
- Dark.
- System.
- Automatic (по времени суток, если платформа позволяет).

### Built-in Color Themes

Создай несколько готовых цветовых схем:

1. Default — нейтральная современная тема.
2. Midnight — глубокая тёмная тема.
3. Graphite — графитовая тема.
4. Ocean — сине-голубая тема.
5. Forest — зелёная тема.
6. Lavender — мягкая фиолетовая тема.
7. Rose — мягкая розовая тема.
8. Warm — тёплая цветовая схема.

Каждая схема должна иметь Light и Dark варианты, где это уместно.

Не ограничивайся заменой background и primary color. Все элементы интерфейса должны использовать единую систему семантических цветовых токенов.

## 2. CUSTOM THEME BUILDER

Добавь возможность создавать собственные цветовые темы.

Пользователь может изменять:

- Primary Color.
- Secondary Color.
- Accent Color.
- Background.
- Surface.
- Card Background.
- Text Primary.
- Text Secondary.
- Borders.
- Navigation Background.
- Toolbar Background.
- Button Colors.
- Selection Color.

Предусмотри визуальный Color Picker с HEX, RGB и HSL.

Показывай Preview изменений до применения.

Пользователь может:
- Save Custom Theme.
- Rename Theme.
- Duplicate Theme.
- Delete Custom Theme.
- Reset to Default.

Сохраняй пользовательские темы локально.

## 3. INTERFACE PERSONALIZATION

Добавь настройки:

- Interface Density: Compact / Comfortable / Spacious.
- Corner Radius: Small / Medium / Large.
- Interface Font Family.
- UI Font Size.
- Animation: On / Reduced / Off.
- Sidebar Style.
- Navigation Style.
- Toolbar Appearance.
- Transparency Effects.
- Glass Effect: Optional.

Все параметры должны применяться последовательно ко всему интерфейсу.

Не допускай визуальных конфликтов между компонентами.

Учитывай accessibility и системные настройки уменьшения анимации.

## 4. READER THEMES — ОТДЕЛЬНО ОТ APP THEMES

Темы чтения должны управлять исключительно областью содержимого документа.

Обязательные варианты:

- White Paper.
- Warm Paper.
- Sepia.
- Cream.
- Gray.
- Dark.
- OLED Black.
- Custom Reader Theme.

Пользователь может отдельно изменять:

- Background Color.
- Text Color.
- Link Color.
- Selection Color.
- Highlight Colors.
- Font Family.
- Font Size.
- Line Height.
- Letter Spacing.
- Paragraph Spacing.
- Text Width.
- Text Alignment.

Настройки чтения не должны неожиданно изменять интерфейс библиотеки или навигации.

## 5. THEME PRESETS

Создай возможность сохранять наборы настроек.

Например:

- Day Reading.
- Night Reading.
- Arabic Reading.
- Comfortable Reading.
- Custom Reading.

Пользователь может создавать собственные профили чтения и переключаться между ними.

Не привязывай темы к языку интерфейса.

Arabic Reading — это необязательный пользовательский профиль, а не автоматическое изменение темы при выборе арабского языка.

## 6. LIVE PREVIEW

Любые изменения внешнего вида должны отображаться мгновенно.

Реализуй:
- Live Theme Preview.
- Instant Color Updates.
- Smooth Theme Transition.
- Preview Before Saving.
- Cancel Changes.
- Restore Previous Theme.

Не перезагружай приложение при изменении темы.

## 7. THEME ARCHITECTURE

Создай централизованную систему дизайн-токенов.

Рекомендуемая структура:

- tokens/colors
- tokens/typography
- tokens/spacing
- tokens/radius
- tokens/shadows
- tokens/animations
- themes/built-in
- themes/custom
- themes/reader
- theme-provider
- theme-storage
- theme-editor

Используй CSS Variables и централизованный Theme Provider.

Все компоненты приложения должны использовать дизайн-токены, а не случайные hardcoded цвета.

Пользовательские темы должны сохраняться в IndexedDB или другом подходящем локальном хранилище.

## 8. RESPONSIVE THEME SETTINGS

Настройки внешнего вида должны адаптироваться к устройству.

Smartphone:
- Компактная панель настроек.
- Удобный Color Picker.
- Предпросмотр в реальном времени.

Tablet:
- Расширенная панель настройки.
- Двухколоночная компоновка при достаточной ширине.

Desktop:
- Полноценный Theme Editor.
- Цветовая палитра.
- Настройка токенов.
- Предпросмотр интерфейса и Reader.

## 9. LOCALIZATION AND ACCESSIBILITY

Локализуй все названия настроек на:
- English.
- Russian.
- Turkish.
- Arabic.

Theme Editor должен корректно работать в RTL.

Все цветовые комбинации должны проверяться на контрастность.

Не допускай, чтобы пользовательская тема делала текст нечитаемым.

Предупреждай о проблемах контрастности и предлагай автоматическую коррекцию.

## 10. DEFINITION OF DONE

Функциональность считается реализованной, если пользователь может:

1. Переключать Light и Dark.
2. Использовать System Theme.
3. Выбирать готовые цветовые темы.
4. Создавать собственные темы.
5. Изменять отдельные цвета.
6. Просматривать изменения в реальном времени.
7. Сохранять и удалять пользовательские темы.
8. Независимо изменять тему интерфейса и тему чтения.
9. Настраивать типографику и плотность интерфейса.
10. Сохранять настройки после перезапуска.
11. Использовать настройки на смартфоне, планшете и Desktop.
12. Работать с Theme Editor на всех четырёх языках, включая RTL.

Не создавай декоративные переключатели без реальной реализации. Все настройки должны влиять на отображение приложения.

# Дополнение V1.1.0
Текст отдельного задания: [DJVU Support, Fast Import Engine & Native Mobile Back Navigation](docs/prompts/UPDATE_V11_SPEC.md). Оно расширяет, а не заменяет требования V1.0.0.

## Дополнение V1.1.1
[Совместимость импорта PDF на BOOX Darwin X / Android 11](docs/prompts/BOOX_DARWIN_X_SPEC.md).


## Дополнение V1.2.0 — шрифт и навигация

Интерфейс 85–140% меняется независимо от типографики документов, работает офлайн, локализуется EN/RU/TR/AR. Свайп одностраничного PDF выбирает ровно одну соседнюю страницу, не мешает вертикальному scroll, pinch и выделению. Существующий reflow и continuous сохраняются. Настройки Android отдельно включают аппаратные боковые кнопки и громкость. При включённой опции Volume Up листает назад, Volume Down вперёд только в активной книге. Системные действия и Back сохраняются вне чтения и при открытых панелях ввода. Не объявлять ONYX-специфическую совместимость без события с реального Darwin X.
