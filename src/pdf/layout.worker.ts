import '../compat/runtime'
import {reflow,type PageInput} from './layout'
self.onmessage=({data}:{data:{id:number;page:PageInput}})=>{
  try {
    self.postMessage({id:data.id,section:reflow(data.page)})
  } catch {
    self.postMessage({id:data.id,error:true})
  }
}
