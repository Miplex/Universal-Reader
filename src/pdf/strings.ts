const en = {
  zoomIn:'Zoom in', zoomOut:'Zoom out', page:'Page', layout:'Page layout', width:'Fit width',
  fit:'Fit page', single:'Single page', spread:'Two pages', continuous:'Continuous',
  failed:'Could not render this page.', retry:'Try again', controls:'PDF controls',
  noText:'No usable text layer. Switch to Original to see the page.',
  ocr:'Local OCR · English', scanning:'Recognizing text…',
  ocrFailure:'No readable text found. Try Original mode.',
}
const localized:Record<string, typeof en> = {
  en,
  ru: {
    zoomIn:'Увеличить', zoomOut:'Уменьшить',page:'Страница', layout:'Вид страниц', width:'По ширине',
    fit:'Вся страница', single:'Одна страница',spread:'Разворот',continuous:'Непрерывно',
    failed:'Не удалось отобразить страницу.',retry:'Повторить',controls:'Управление PDF',
    noText:'Текстовый слой недоступен. Откройте оригинал страницы.',
    ocr:'Распознать на устройстве · Английский',scanning:'Распознавание текста…',
    ocrFailure:'Текст не распознан. Откройте оригинал страницы.',
  },
  tr: {
    zoomIn:'Yakınlaştır',zoomOut:'Uzaklaştır',page:'Sayfa',layout:'Sayfa düzeni',width:'Genişliğe sığdır',
    fit:'Sayfaya sığdır',single:'Tek sayfa',spread:'İki sayfa',continuous:'Sürekli',
    failed:'Bu sayfa görüntülenemedi.',retry:'Yeniden dene',controls:'PDF denetimleri',
    noText:'Okunabilir metin katmanı yok. Özgün görünüme geçin.',
    ocr:'Cihazda OCR · İngilizce',scanning:'Metin tanınıyor…',
    ocrFailure:'Metin tanınamadı. Özgün görünümü deneyin.',
  },
  ar: {
    zoomIn:'تكبير',zoomOut:'تصغير',page:'صفحة',layout:'تخطيط الصفحات',width:'ملاءمة العرض',
    fit:'ملاءمة الصفحة',single:'صفحة واحدة',spread:'صفحتان',continuous:'تمرير مستمر',
    failed:'تعذّر عرض هذه الصفحة.',retry:'إعادة المحاولة',controls:'أدوات ملف PDF',
    noText:'لم يُعثر على نص قابل للقراءة. انتقل إلى العرض الأصلي.',
    ocr:'التعرّف المحلي على النص · الإنجليزية',scanning:'جارٍ التعرّف على النص…',
    ocrFailure:'تعذّر التعرّف على النص. جرّب العرض الأصلي.',
  },
}
export function pdfText(lang?:string) {
  return localized[(lang || 'en').split('-')[0].toLowerCase()] ?? en
}
