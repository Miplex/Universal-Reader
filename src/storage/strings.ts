import type { Lang } from '../core/model'
import {importErrorCode} from '../platform/importDiagnostics'

export const words = {
  home:['Your shelf','Моя полка','Rafım','رفّي'],
  library:['Library','Библиотека','Kitaplık','المكتبة'],
  collections:['Collections','Коллекции','Koleksiyonlar','المجموعات'],
  notes:['Highlights & notes','Выделения и заметки','Vurgular ve notlar','التظليل والملاحظات'],
  stats:['Reading statistics','Статистика чтения','Okuma istatistikleri','إحصاءات القراءة'],
  add:['Import books','Добавить книги','Kitap ekle','استيراد كتب'],
  empty:['Start with a book','Начните с книги','İlk kitabınızı ekleyin','ابدأ بكتاب'],
  local:['Your books stay on this device. Read offline and pick up where you left off.','Книги хранятся на этом устройстве. Читайте без интернета с места, где остановились.','Kitaplarınız cihazınızda kalır. Çevrimdışı okuyun ve kaldığınız yerden devam edin.','تبقى كتبك على هذا الجهاز. اقرأ دون اتصال وتابع من حيث توقفت.'],
  drop:['or drop files here','или перетащите файлы сюда','veya dosyaları buraya bırakın','أو أفلت الملفات هنا'],
  dropNow:['Drop to import','Отпустите для импорта','Eklemek için bırakın','أفلت للاستيراد'],
  readBytes:['Text read','Текст прочитан','Okunan metin','النص المقروء'],
  waiting:['Waiting','В очереди','Bekliyor','في الانتظار'],
  validating:['Validating','Проверка','Doğrulanıyor','جارٍ التحقق'],
  processing:['Processing','Обработка','İşleniyor','جارٍ المعالجة'],
  ready:['Ready','Готово','Hazır','جاهز'],
  cancelled:['Cancelled','Отменено','İptal edildi','أُلغي'],
  skipped:['Skipped','Пропущено','Atlandı','تم التخطي'],
  importFailed:['Failed','Ошибка','Başarısız','تعذّر الاستيراد'],
  finished:['Processed','Завершено','Tamamlanan','مكتمل'],
  clearFinished:['Dismiss finished tasks','Скрыть завершённые задачи','Tamamlananları gizle','إخفاء المهام المكتملة'],
  cancelAll:['Cancel all','Отменить всё','Tümünü iptal et','إلغاء الكل'],
  possibleDuplicate:['Possible duplicate','Возможный дубликат','Olası kopya','نسخة مكرّرة محتملة'],
  duplicateHint:['Same name and size as:','Совпадают имя и размер файла:','Adı ve boyutu aynı:','الاسم والحجم مطابقان للملف:'],
  skipFile:['Skip','Пропустить','Atla','تخطّ'],
  replaceFile:['Replace file','Заменить файл','Dosyayı değiştir','استبدال الملف'],
  keepBoth:['Keep both','Сохранить оба','İkisini de tut','الاحتفاظ بكليهما'],
  pages:['Pages','Страниц','Sayfa sayısı','عدد الصفحات'],
  importing:['Importing','Импорт','Ekleniyor','جارٍ الاستيراد'],
  imported:['Added','Добавлено','Eklendi','تمت الإضافة'],
  skip:['Not added','Не добавлено','Eklenmedi','لم تتم الإضافة'],
  accessDenied:['File access denied. Choose the file again.','Нет доступа к файлу. Выберите его ещё раз.','Dosyaya erişim reddedildi. Dosyayı yeniden seçin.','رُفض الوصول إلى الملف. حدّد الملف مرة أخرى.'],
  unreadable:['Unable to read the file.','Не удалось прочитать файл.','Dosya okunamadı.','تعذّرت قراءة الملف.'],
  storageUnavailable:['Local storage is unavailable.','Локальное хранилище недоступно.','Yerel depolama kullanılamıyor.','التخزين المحلي غير متاح.'],
  interrupted:['Import interrupted. Please try again.','Импорт прерван. Повторите попытку.','İçe aktarma kesintiye uğradı. Tekrar deneyin.','توقّف الاستيراد. يُرجى المحاولة مرة أخرى.'],
  pdfFailed:['PDF processing failed.','Не удалось обработать PDF.','PDF işlenemedi.','تعذّرت معالجة ملف PDF.'],
  diagnostics:['Import diagnostics','Диагностика импорта','İçe aktarma tanılaması','تشخيص الاستيراد'],
  diagnosticsInfo:['The log stays on this device. It includes device and software versions, file sizes and types, import steps and error codes. It excludes names, paths and document text.','Журнал хранится на устройстве. Он содержит модель устройства, версии ПО, размеры и типы файлов, этапы импорта и коды ошибок. В нём нет имён файлов, путей и текста документов.','Günlük bu cihazda kalır. Cihaz ve yazılım sürümlerini, dosya boyutlarını ve türlerini, içe aktarma adımlarını ve hata kodlarını içerir. Dosya adları, yolları ve belge metni kaydedilmez.','يبقى السجل على هذا الجهاز. ويتضمن طراز الجهاز وإصدارات البرامج وأحجام الملفات وأنواعها وخطوات الاستيراد ورموز الأخطاء. لا تُحفظ أسماء الملفات أو مساراتها أو نصوص المستندات.'],
  attempts:['Recent attempts','Последние попытки','Son denemeler','المحاولات الأخيرة'],
  exportLog:['Export log (JSON)','Сохранить журнал (JSON)','Günlüğü dışa aktar (JSON)','تصدير السجل (JSON)'],
  clearLog:['Clear log','Очистить журнал','Günlüğü temizle','مسح السجل'],
  logFailed:['Could not save the report. Choose another destination.','Не удалось сохранить отчёт. Выберите другое место.','Rapor kaydedilemedi. Başka bir konum seçin.','تعذّر حفظ التقرير. اختر موقعًا آخر.'],
  logSuccess:['Report saved','Отчёт сохранён','Rapor kaydedildi','تم حفظ التقرير'],
  logRequested:['Download requested','Загрузка запрошена','İndirme isteği gönderildi','تم طلب التنزيل'],
  invalid:['File could not be read','Не удалось прочитать файл','Dosya okunamadı','تعذّرت قراءة الملف'],
  unsupported:['Unsupported format','Формат не поддерживается','Biçim desteklenmiyor','تنسيق غير مدعوم'],
  protected:['Protected document','Защищённый документ','Korumalı belge','مستند محمي'],
  tooLarge:['File exceeds the size limit','Файл превышает допустимый размер','Dosya boyut sınırını aşıyor','يتجاوز الملف حد الحجم'],
  quota:['Not enough local storage. Export a backup before freeing space.','Недостаточно места. Сделайте резервную копию перед очисткой.','Yeterli alan yok. Yer açmadan önce yedek alın.','لا توجد سعة كافية. صدّر نسخة احتياطية قبل إخلاء المساحة.'],
  failed:['Could not access local data. Try again or check browser permissions.','Нет доступа к данным. Повторите попытку или проверьте разрешения браузера.','Yerel verilere erişilemiyor. Tekrar deneyin veya tarayıcı izinlerini kontrol edin.','تعذّر الوصول إلى البيانات المحلية. حاول مرة أخرى أو تحقّق من أذونات المتصفح.'],
  secure:['Backups require HTTPS or localhost.','Для копий нужен HTTPS или localhost.','Yedekler HTTPS veya localhost gerektirir.','تتطلب النسخ الاحتياطية HTTPS أو localhost.'],
  retry:['Retry','Повторить','Tekrar dene','أعد المحاولة'],
  continue:['Continue reading','Продолжить чтение','Okumaya devam et','متابعة القراءة'],
  recent:['Recently opened','Недавно открытые','Son açılanlar','فُتحت مؤخرًا'],
  all:['All books','Все книги','Tüm kitaplar','جميع الكتب'],
  favorites:['Favorites','Избранное','Favoriler','المفضلة'],
  shortHistory:['History','История','Geçmiş','السجل'],
  history:['Reading history','История чтения','Okuma geçmişi','سجل القراءة'],
  addFav:['Add to favorites','В избранное','Favorilere ekle','أضف إلى المفضلة'],
  removeFav:['Remove from favorites','Убрать из избранного','Favorilerden çıkar','أزل من المفضلة'],
  search:['Search by title or author','Поиск по названию или автору','Başlığa veya yazara göre ara','ابحث بالعنوان أو المؤلف'],
  searchNotes:['Search notes and quotes','Поиск заметок и цитат','Not veya alıntı ara','ابحث في الملاحظات والاقتباسات'],
  noMatches:['No matches','Совпадений нет','Eşleşme yok','لا توجد نتائج'],
  clear:['Clear','Очистить','Temizle','مسح'],
  sort:['Sort by','Сортировка','Sıralama','الترتيب حسب'],
  byAdded:['Newest added','Сначала новые','Son eklenen','الأحدث إضافة'],
  byOpened:['Last opened','Недавно открытые','Son açılan','آخر فتح'],
  byProgress:['Progress','Прогресс','İlerleme','التقدم'],
  title:['Title','Название','Başlık','العنوان'],
  author:['Author','Автор','Yazar','المؤلف'],
  format:['Format','Формат','Biçim','التنسيق'],
  formats:['All formats','Все форматы','Tüm biçimler','كل التنسيقات'],
  detail:['Book details','О книге','Kitap ayrıntıları','تفاصيل الكتاب'],
  publisher:['Publisher','Издатель','Yayıncı','الناشر'],
  language:['Language','Язык','Dil','اللغة'],
  date:['Published','Дата публикации','Yayın tarihi','تاريخ النشر'],
  description:['Description','Описание','Açıklama','الوصف'],
  file:['Source file','Исходный файл','Kaynak dosya','الملف الأصلي'],
  size:['File size','Размер','Dosya boyutu','حجم الملف'],
  added:['Added','Добавлено','Eklendi','تاريخ الإضافة'],
  grid:['Grid','Сетка','Izgara','شبكة'],
  list:['List','Список','Liste','قائمة'],
  open:['Read','Читать','Oku','اقرأ'],
  noFavorites:['Tap a heart to keep a book here.','Нажмите на сердечко, чтобы добавить книгу в избранное.','Kitabı burada görmek için kalbe dokunun.','اضغط على القلب لإضافة كتاب هنا.'],
  create:['New collection','Новая коллекция','Yeni koleksiyon','مجموعة جديدة'],
  collection:['Collection','Коллекция','Koleksiyon','مجموعة'],
  collectionName:['Collection name','Название коллекции','Koleksiyon adı','اسم المجموعة'],
  duplicate:['That collection already exists.','Коллекция уже существует.','Bu koleksiyon zaten var.','هذه المجموعة موجودة بالفعل.'],
  none:['No collection','Без коллекции','Koleksiyon yok','بدون مجموعة'],
  modify:['Edit collection','Изменить коллекцию','Koleksiyonu düzenle','تعديل المجموعة'],
  emptyCollection:['Choose a collection in book details.','Выберите коллекцию в разделе «О книге».','Kitap ayrıntılarından bir koleksiyon seçin.','اختر مجموعة من تفاصيل الكتاب.'],
  deleteCollection:['Delete collection? Books will stay in your library.','Удалить коллекцию? Книги останутся в библиотеке.','Koleksiyon silinsin mi? Kitaplar kitaplığınızda kalır.','هل تريد حذف المجموعة؟ ستبقى الكتب في المكتبة.'],
  save:['Save','Сохранить','Kaydet','حفظ'],
  remove:['Remove','Удалить','Kaldır','إزالة'],
  removeBook:['Remove from library','Удалить из библиотеки','Kitaplıktan kaldır','إزالة من المكتبة'],
  removeDetail:['The local copy, notes and reading history for this book will be removed. The original file stays where it is.','Локальная копия, заметки и история чтения этой книги будут удалены. Исходный файл останется на месте.','Bu kitabın yerel kopyası, notları ve okuma geçmişi kaldırılır. Kaynak dosyaya dokunulmaz.','ستُحذف النسخة المحلية وملاحظات هذا الكتاب وسجل قراءته. لن يتغير الملف الأصلي.'],
  cancel:['Cancel','Отмена','İptal','إلغاء'],
  close:['Close','Закрыть','Kapat','إغلاق'],
  more:['Show more','Показать ещё','Daha fazla göster','عرض المزيد'],
  chosen:['Selected','Выбрано','Seçili','محدد'],
  note:['Notes','Заметки','Notlar','ملاحظات'],
  highlight:['Highlights','Выделения','Vurgular','تظليل'],
  bookmark:['Bookmarks','Закладки','Yer imleri','إشارات مرجعية'],
  noNotes:['Your saved passages and bookmarks will appear here.','Здесь появятся ваши закладки и отрывки из книг.','Kaydettiğiniz alıntılar ve yer imleri burada görünür.','ستظهر هنا المقاطع المحفوظة والإشارات المرجعية.'],
  allNotes:['All','Все','Tümü','الكل'],
  page:['Page','Страница','Sayfa','الصفحة'],
  section:['Section','Раздел','Bölüm','القسم'],
  noHistory:['Open a book to start your reading history.','Откройте книгу, чтобы начать историю чтения.','Okuma geçmişiniz için bir kitap açın.','افتح كتابًا لبدء سجل القراءة.'],
  books:['Books','Книги','Kitaplar','الكتب'],
  started:['Books opened','Открыто книг','Açılan kitaplar','كتب مفتوحة'],
  visits:['Opens','Открытий','Açılışlar','مرات الفتح'],
  days:['Days read','Дней чтения','Okunan günler','أيام القراءة'],
  week:['Opens in the last 7 days','Открытия за 7 дней','Son 7 gündeki açılışlar','مرات الفتح خلال ٧ أيام'],
  backup:['Backup & restore','Резервная копия','Yedekleme ve geri yükleme','نسخ احتياطي واستعادة'],
  backupText:['Books, collections, notes, progress, history and settings are saved in a .uread file. It is not encrypted. Store it privately.','Книги, коллекции, заметки, прогресс, история и настройки сохранятся в файле .uread. Он не зашифрован. Храните его в безопасном месте.','Kitaplar, koleksiyonlar, notlar, ilerleme, geçmiş ve ayarlar bir .uread dosyasına kaydedilir. Şifrelenmez. Özel bir yerde saklayın.','تُحفظ الكتب والمجموعات والملاحظات والتقدم والسجل والإعدادات في ملف ‎.uread غير مشفر. احفظه في مكان خاص.'],
  export:['Export backup','Создать копию','Yedeği dışa aktar','تصدير نسخة'],
  restore:['Restore backup','Восстановить из копии','Yedekten geri yükle','استعادة نسخة'],
  checking:['Checking backup…','Проверка копии…','Yedek kontrol ediliyor…','جارٍ التحقق من النسخة…'],
  saving:['Saving backup…','Сохранение копии…','Yedek kaydediliyor…','جارٍ حفظ النسخة…'],
  restoring:['Restoring…','Восстановление…','Geri yükleniyor…','جارٍ الاستعادة…'],
  replace:['Replace current library','Заменить текущую библиотеку','Mevcut kitaplığı değiştir','استبدال المكتبة الحالية'],
  warning:['Restoring replaces this device’s library and settings. It does not merge them. Save a separate backup first.','Копия заменит текущую библиотеку и настройки на этом устройстве. Данные не объединяются. Сначала сохраните отдельную копию.','Bu işlem cihazdaki kitaplığın ve ayarların yerine geçer. Veriler birleştirilmez. Önce ayrı bir yedek alın.','تحل النسخة محل المكتبة والإعدادات على هذا الجهاز دون دمج. احفظ نسخة منفصلة أولاً.'],
  corrupt:['Backup is damaged or incompatible. Your library was not changed.','Копия повреждена или несовместима. Библиотека не изменена.','Yedek bozuk veya uyumsuz. Kitaplığınız değişmedi.','النسخة تالفة أو غير متوافقة. لم تتغير مكتبتك.'],
  saveFailed:['Backup could not be saved.','Не удалось сохранить копию.','Yedek kaydedilemedi.','تعذّر حفظ النسخة الاحتياطية.'],
  partial:['Library restored. Some preferences could not be saved.','Библиотека восстановлена. Часть настроек не сохранена.','Kitaplık geri yüklendi. Bazı ayarlar kaydedilemedi.','تمت استعادة المكتبة. لم تُحفظ بعض الإعدادات.'],
  restored:['Library restored','Библиотека восстановлена','Kitaplık geri yüklendi','تمت استعادة المكتبة'],
  storage:['Local storage','Локальное хранилище','Yerel depolama','التخزين المحلي'],
  storageInfo:['Clearing site data or removing this app can erase local books. Keep a backup outside the app.','Очистка данных сайта или удаление приложения может стереть локальные книги. Храните копию вне приложения.','Site verilerini temizlemek veya uygulamayı kaldırmak yerel kitapları silebilir. Dışarıda bir yedek tutun.','قد تُحذف الكتب المحلية عند مسح بيانات الموقع أو إزالة التطبيق. احتفظ بنسخة خارج التطبيق.'],
  persist:['Request persistent storage','Запросить постоянное хранение','Kalıcı depolama iste','طلب تخزين دائم'],
  protectedStorage:['Persistent storage granted','Постоянное хранение разрешено','Kalıcı depolamaya izin verildi','تم السماح بالتخزين الدائم'],
  denied:['Browser did not grant persistent storage.','Браузер не разрешил постоянное хранение.','Tarayıcı kalıcı depolamaya izin vermedi.','لم يمنح المتصفح إذن التخزين الدائم.']
} satisfies Record<string,[string,string,string,string]>
export type Word = keyof typeof words
export type L = (k:Word)=>string
export function localize(lang:Lang):L {
  const i = ['en','ru','tr','ar'].indexOf(lang)
  return key=>words[key][i]
}
export function date(value:number,lang:Lang,time=false) {
  return new Intl.DateTimeFormat(lang,{dateStyle:'medium',timeStyle:time?'short':undefined}).format(value)
}
export function bytes(value:number,lang:Lang) {
  const power = Math.min(3,Math.floor(Math.log(Math.max(1,value))/Math.log(1024)))
  return new Intl.NumberFormat(lang,{style:'unit',unit:['byte','kilobyte','megabyte','gigabyte'][power],unitDisplay:'short',maximumFractionDigits:1}).format(value/1024**power)
}
export function count(value:number,lang:Lang) {
  return new Intl.NumberFormat(lang,{maximumFractionDigits:0}).format(value)
}
export function pct(value:number,lang:Lang) {
  return new Intl.NumberFormat(lang,{style:'percent',maximumFractionDigits:0}).format(value/100)
}
export function explain(e:unknown,fallback:Word='failed'):Word {
  const key = e instanceof Error ? e.message : ''
  const error = importErrorCode(e)
  if (error !== 'failed') return error
  switch(key) {
    case 'protected': case 'invalid': case 'unsupported': case 'tooLarge': case 'corrupt': case 'secure': case 'duplicate': return key
    default: return fallback
  }
}
