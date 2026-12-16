import {pdfText} from '../pdf/strings'

const en={
  controls:'DjVu controls',rotate:'Rotate clockwise',thumbs:'Thumbnails',
  loading:'Loading page…',toggle:'Switch to',
}
const locale:Record<string,typeof en>={
  en,
  ru:{
    controls:'Управление DjVu',rotate:'Повернуть по часовой стрелке',thumbs:'Миниатюры',
    loading:'Загрузка страницы…',toggle:'Переключить на',
  },
  tr:{
    controls:'DjVu denetimleri',rotate:'Saat yönünde döndür',thumbs:'Küçük resimler',
    loading:'Sayfa yükleniyor…',toggle:'Geçiş yap',
  },
  ar:{
    controls:'أدوات ملف DjVu',rotate:'تدوير باتجاه عقارب الساعة',thumbs:'الصفحات المصغّرة',
    loading:'جارٍ تحميل الصفحة…',toggle:'الانتقال إلى',
  },
}

export function viewText(lang?:string){
  return {...pdfText(lang),...(locale[(lang||'en').split('-')[0].toLowerCase()]??en)}
}
