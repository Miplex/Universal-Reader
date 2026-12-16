import {useState} from 'react'
import type {Lang} from '../core/model'
import {pageKeyLabel, usePageKeySettings} from '../platform/pageKeys'
import {resetReaderControls, swipeSensitivities, updateReaderControls, useReaderControls} from './reader-controls'

type Words = readonly [string,string,string,string]
const copy = {
  gestures: ['Gestures','Жесты','Hareketler','الإيماءات'],
  swipe: ['Swipe to turn pages','Листание свайпом','Kaydırarak sayfa çevir','قلب الصفحات بالسحب'],
  swipeHint: ['Swipe left for the next page and right for the previous page in single-page PDF view.',
    'В одностраничном PDF свайп влево открывает следующую страницу, вправо — предыдущую.',
    'PDF tek sayfa görünümünde sonraki sayfa için sola, önceki için sağa kaydırın.',
    'في عرض PDF بصفحة واحدة، اسحب لليسار للصفحة التالية ولليمين للصفحة السابقة.'],
  sensitivity: ['Swipe sensitivity','Чувствительность свайпа','Kaydırma hassasiyeti','حساسية السحب'],
  low: ['Low','Низкая','Düşük','منخفضة'], normal: ['Normal','Обычная','Normal','عادية'], high: ['High','Высокая','Yüksek','عالية'],
  haptics: ['Vibrate on supported devices','Вибрация на поддерживаемых устройствах','Desteklenen cihazlarda titreşim','الاهتزاز على الأجهزة المدعومة'],
  reset: ['Reset to default','Сбросить по умолчанию','Varsayılana sıfırla','استعادة الإعدادات الافتراضية'],
  storage: ['Could not save. This change lasts only for this session.','Не удалось сохранить. Изменение действует до закрытия приложения.',
    'Kaydedilemedi. Değişiklik yalnızca bu oturumda geçerli.','تعذّر الحفظ. يسري التغيير في هذه الجلسة فقط.'],
  physical: ['Physical Buttons','Физические кнопки','Fiziksel düğmeler','الأزرار الفعلية'],
  side: ['Use side page-turn buttons','Листание боковыми кнопками','Yandaki sayfa çevirme düğmelerini kullan','استخدام الأزرار الجانبية لقلب الصفحات'],
  volume: ['Use volume buttons to turn pages','Листание кнопками громкости','Ses düğmeleriyle sayfa çevir','قلب الصفحات بأزرار الصوت'],
  volumeHint: ['Volume Up goes back; Volume Down goes forward. Outside reading, the buttons still control volume.',
    'Громкость + листает назад, громкость − вперёд. Вне чтения кнопки по-прежнему меняют громкость.',
    'Ses açma önceki, ses kısma sonraki sayfayı açar. Okuma dışında düğmeler sesi ayarlar.',
    'رفع الصوت يفتح الصفحة السابقة وخفضه يفتح التالية. خارج القراءة تتحكم الأزرار بالصوت كالمعتاد.'],
  automatic: ['Automatic (standard page key)','Авто (стандартная клавиша страницы)','Otomatik (standart sayfa tuşu)','تلقائي (مفتاح الصفحة القياسي)'],
  prev: ['Configure previous page','Настроить предыдущую страницу','Önceki sayfa tuşunu ayarla','ضبط زر الصفحة السابقة'],
  next: ['Configure next page','Настроить следующую страницу','Sonraki sayfa tuşunu ayarla','ضبط زر الصفحة التالية'],
  waitPrev: ['Press the upper (or left) side button now.','Нажми верхнюю (или левую) боковую кнопку.','Şimdi üst (veya sol) yan düğmeye basın.','اضغط الزر الجانبي العلوي (أو الأيسر) الآن.'],
  waitNext: ['Press the lower (or right) side button now.','Нажми нижнюю (или правую) боковую кнопку.','Şimdi alt (veya sağ) yan düğmeye basın.','اضغط الزر الجانبي السفلي (أو الأيمن) الآن.'],
  cancel: ['Cancel','Отмена','İptal','إلغاء'],
  detected: ['Detected Android key','Распознана клавиша Android','Algılanan Android tuşu','تم التعرّف على مفتاح أندرويد'],
  unsupported: ['This key is reserved. Try a side page-turn button.','Эта клавиша зарезервирована. Попробуй боковую кнопку листания.',
    'Bu tuş ayrılmış. Yan sayfa çevirme düğmesini deneyin.','هذا المفتاح محجوز. جرّب أحد أزرار قلب الصفحات الجانبية.'],
  volumeError: ['Detected a volume key. Use the separate volume setting instead.',
    'Обнаружена кнопка громкости. Для неё есть отдельная настройка.',
    'Ses tuşu algılandı. Ayrı ses düğmesi ayarını kullanın.','تم اكتشاف زر صوت. استخدم إعداد أزرار الصوت المنفصل.'],
  timeout: ['No button was detected. Try again.','Кнопка не обнаружена. Попробуй ещё раз.',
    'Düğme algılanmadı. Tekrar deneyin.','لم يُكتشف أي زر. حاول مرة أخرى.'],
  unavailable: ['Physical button detection requires the Android app.','Распознавание физических кнопок доступно в приложении Android.',
    'Fiziksel düğme algılama için Android uygulaması gerekir.','يتطلب اكتشاف الأزرار الفعلية تطبيق أندرويد.'],
} as const satisfies Record<string,Words>
const locales: Lang[] = ['en','ru','tr','ar']

export function ReaderNavigationSettings({lang}: {lang: Lang}) {
  const t = (key: keyof typeof copy) => copy[key][locales.indexOf(lang)]
  const controls = useReaderControls()
  const keys = usePageKeySettings()
  const [swipeSaved, setSwipeSaved] = useState(true)
  const toggle = <K extends 'swipeEnabled'|'haptics'>(key: K, value: boolean) =>
    setSwipeSaved(updateReaderControls({[key]: value}))
  const label = (code: number | null) => code === null ? t('automatic') : pageKeyLabel(code)
  const error = keys.error === 'volume' ? 'volumeError' : keys.error
  return <>
    <section className="ap-block" aria-label={t('gestures')} data-testid="reader-gestures">
      <h3>{t('gestures')}</h3>
      <label className="ap-check">{t('swipe')}<input type="checkbox" checked={controls.swipeEnabled}
        onChange={e=>toggle('swipeEnabled',e.currentTarget.checked)}/></label>
      <small>{t('swipeHint')}</small>
      <label className="ap-choice"><span>{t('sensitivity')}</span><select
        value={controls.swipeSensitivity} disabled={!controls.swipeEnabled}
        onChange={e=>setSwipeSaved(updateReaderControls({swipeSensitivity:swipeSensitivities[e.currentTarget.selectedIndex]}))}>
        {swipeSensitivities.map(x=><option key={x} value={x}>{t(x)}</option>)}
      </select></label>
      <label className="ap-check">{t('haptics')}<input type="checkbox" checked={controls.haptics}
        disabled={!controls.swipeEnabled} onChange={e=>toggle('haptics',e.currentTarget.checked)}/></label>
      {!swipeSaved&&<small role="alert">{t('storage')}</small>}
      <div className="ap-actions"><button type="button" onClick={()=>setSwipeSaved(resetReaderControls())}>{t('reset')}</button></div>
    </section>
    {keys.native&&<section className="ap-block" aria-label={t('physical')} data-testid="reader-physical-buttons">
      <h3>{t('physical')}</h3>
      <label className="ap-check">{t('side')}<input type="checkbox" checked={keys.settings.sideButtons}
        onChange={e=>keys.update({sideButtons:e.currentTarget.checked})}/></label>
      <label className="ap-check">{t('volume')}<input type="checkbox" checked={keys.settings.volumeButtons}
        onChange={e=>keys.update({volumeButtons:e.currentTarget.checked})}/></label>
      <small>{t('volumeHint')}</small>
      <div className="ap-actions">
        <button type="button" disabled={keys.learning!==null} onClick={()=>keys.learn('previous')}>{t('prev')}</button>
        <span><bdi>{label(keys.settings.previousKey)}</bdi></span>
        <button type="button" disabled={keys.learning!==null} onClick={()=>keys.learn('next')}>{t('next')}</button>
        <span><bdi>{label(keys.settings.nextKey)}</bdi></span>
      </div>
      {keys.learning&&<div className="ap-actions"><span role="status">{t(keys.learning==='previous'?'waitPrev':'waitNext')}</span>
        <button type="button" onClick={keys.cancel}>{t('cancel')}</button></div>}
      {keys.detected&&<small role="status">{t('detected')}{': '}<bdi>{keys.detected.name} · {keys.detected.keyCode} · scan {keys.detected.scanCode}</bdi></small>}
      {error&&<small role="alert">{t(error)}</small>}
      <div className="ap-actions"><button type="button" onClick={keys.reset}>{t('reset')}</button></div>
    </section>}
  </>
}
