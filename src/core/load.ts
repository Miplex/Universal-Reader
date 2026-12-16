import type {Format,Meta} from './model'
import {isDjvuHeader} from './signatures'
import {traceImport} from '../platform/importDiagnostics'
const extensions:Record<string,Format>={
 '.pdf':'pdf','.djvu':'djvu','.djv':'djvu','.epub':'epub','.txt':'txt','.fb2':'fb2','.zip':'fb2zip',
 '.html':'html','.htm':'html','.xhtml':'html','.md':'md','.markdown':'md','.mdown':'md',
 '.rtf':'rtf','.docx':'docx','.mobi':'mobi',
}
/** A cheap label for the pending shelf card, not an acceptance or integrity check. */
export async function probableFormat(file:Blob&{name?:string}):Promise<Format>{
 let bytes:Uint8Array
 try{bytes=new Uint8Array(await file.slice(0,1024).arrayBuffer())}catch(e){
  if(e instanceof Error && ['NotAllowedError','SecurityError'].includes(e.name))throw new Error('accessDenied',{cause:e})
  throw new Error('unreadable',{cause:e})
 }
 if(isDjvuHeader(bytes))return 'djvu'
 const latin=String.fromCharCode(...bytes)
 if(/^(?:\xef\xbb\xbf)?\s*%PDF-\d\.\d/.test(latin))return 'pdf'
 if(latin.slice(60,68)==='BOOKMOBI')return 'mobi'
 if(/^\s*\{\\rtf\d/.test(latin))return 'rtf'
 if(/<(?:[\w-]+:)?fictionbook(?:\s|>)/i.test(latin))return 'fb2'
 const suffix=/\.[^.]+$/.exec(file.name?.toLowerCase()??'')?.[0]??''
 // A named PDF with no signature is not registered as a readable PDF.
 if(suffix==='.pdf'||file.type==='application/pdf')throw Error('invalid')
 return Object.prototype.hasOwnProperty.call(extensions,suffix)?extensions[suffix]:'txt'
}
export async function inspect(file:File,signal?:AbortSignal,onBytes?:(read:number)=>void,options?:{deferPdfCover?:boolean;operationId?:string}):Promise<{format:Format,meta:Meta}> {
 signal?.throwIfAborted()
 const formats=await import('../formats')
 const format=await formats.detect(file,signal)
 signal?.throwIfAborted()
 if(format==='pdf'||format==='djvu') {
   if(options?.operationId)traceImport(options.operationId,'opening',{size:file.size,mime:file.type})
   const doc=await(async()=>{
    if(format==='djvu')return (await import('../djvu')).openDjvu(file,undefined,signal)
    try{return await (await import('../pdf')).openPdf(file,{signal,metadataOnly:options?.deferPdfCover})}
    catch(e){
     if(signal?.aborted || (e instanceof Error&&['tooLarge','protected'].includes(e.message)))throw e
     if(options?.operationId)traceImport(options.operationId,'opening',{error:e,code:'pdfFailed'})
     throw new Error('pdfFailed',{cause:e})
    }
   })()
   const stop=()=>{void doc.destroy().catch(()=>{})}
   signal?.addEventListener('abort',stop,{once:true})
   try {
     signal?.throwIfAborted()
     if(format!=='pdf'||!options?.deferPdfCover){
       if(options?.operationId)traceImport(options.operationId,'cover',{})
       await doc.cover().catch(error=>{
        if(options?.operationId)traceImport(options.operationId,'cover',{error})
       })
     }
     signal?.throwIfAborted()
     return {format,meta:{...doc.meta,pageCount:doc.pageCount}}
   } finally { signal?.removeEventListener('abort',stop); await doc.destroy().catch(()=>{}) }
 }
 return {format,meta:await formats.inspectFlow(file,format,signal,onBytes)}
}
