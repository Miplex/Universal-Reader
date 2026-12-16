import '../compat/runtime'
import { detectDocument, readDocument, type FlowFormat } from './engine'

self.onmessage = async ({data}:{data:{file:Blob;name:string;format?:FlowFormat;metaOnly?:boolean}}) => {
  try {
    if (!data.format) self.postMessage({result:await detectDocument(data.file,data.name)})
    else {
      const doc = await readDocument(data.file,data.format,data.metaOnly,
        data.metaOnly && data.file.size>=1024*1024 ? bytes=>self.postMessage({bytes}) : undefined)
      self.postMessage({result:data.metaOnly ? doc.meta : doc})
    }
  } catch (e) {
    self.postMessage({error:e instanceof Error ? e.message : 'invalid'})
  }
}
