import type {Lang} from '../core/model'
import type {ImportError} from '../storage'
import type {NativeImportCode} from './nativeImport'
export const pickerCopy:Record<Lang,{more:string;saf:string;web:string;picker:string;copy:string;transfer:string;register:string;reselect:string}> = {
 en:{more:'Other ways to import',saf:'Import with Android Files',web:'Import with WebView picker',picker:'Waiting for Android Files',copy:'Reading selected file',transfer:'Transferring to the library',register:'Saving to the library',reselect:'Select the file again to retry.'},
 ru:{more:'Другие способы импорта',saf:'Импорт через «Файлы» Android',web:'Импорт через выбор файлов WebView',picker:'Ожидание выбора в «Файлах» Android',copy:'Чтение выбранного файла',transfer:'Передача в библиотеку',register:'Сохранение в библиотеку',reselect:'Выберите файл заново, чтобы повторить импорт.'},
 tr:{more:'Diğer içe aktarma yolları',saf:'Android Dosyalar ile içe aktar',web:'WebView seçicisi ile içe aktar',picker:'Android Dosyalar bekleniyor',copy:'Seçilen dosya okunuyor',transfer:'Kitaplığa aktarılıyor',register:'Kitaplığa kaydediliyor',reselect:'Yeniden denemek için dosyayı tekrar seçin.'},
 ar:{more:'طرق استيراد أخرى',saf:'استيراد عبر ملفات أندرويد',web:'استيراد عبر منتقي WebView',picker:'بانتظار اختيار ملف من أندرويد',copy:'جارٍ قراءة الملف المحدد',transfer:'جارٍ النقل إلى المكتبة',register:'جارٍ الحفظ في المكتبة',reselect:'اختر الملف مجددًا لإعادة المحاولة.'}
}
export function nativeError(code:NativeImportCode):ImportError{
 switch(code){
  case 'access':return 'accessDenied'
  case 'quota':return 'quota'
  case 'tooLarge':return 'tooLarge'
  case 'empty': case 'picker':return 'unreadable'
  case 'incomplete': case 'busy':return 'interrupted'
  case 'read': case 'transfer':return 'unreadable'
  default:return 'failed'
 }
}
