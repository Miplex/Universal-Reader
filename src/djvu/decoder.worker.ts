import '../compat/runtime'
import {Decoder} from './decoder'
import type {RequestMessage, ResponseMessage} from './protocol'

const port = self as unknown as {
  onmessage:(event:MessageEvent<RequestMessage>)=>void
  postMessage:(message:ResponseMessage, transfer?:Transferable[])=>void
}
let decoder:Decoder | undefined

// The owner sends exactly one job at a time. Only controlled errors cross
// the boundary, never file paths, raw parser messages or document text logs.
port.onmessage = async ({data})=>{
  try {
    if(data.op==='open') {
      const {file,preview} = data.args
      decoder = new Decoder(file)
      port.postMessage({result:await decoder.open(preview)})
      return
    }
    if(!decoder) throw Error('DJVU_CLOSED')
    switch(data.op) {
      case 'image': {
        const result = await decoder.render(data.args.index,data.args.edge)
        port.postMessage({result},[result.bytes.buffer])
        break
      }
      case 'info': port.postMessage({result:await decoder.info(data.args.index)}); break
      case 'layer': port.postMessage({result:await decoder.layer(data.args.index,data.args.withZones)}); break
      case 'fingerprint': port.postMessage({result:await decoder.fingerprint()}); break
    }
  } catch(error) {
    const safe = error instanceof Error && /^(tooLarge|DJVU_[A-Z_]+)$/.test(error.message)
    port.postMessage({error:safe ? error.message : 'DJVU_INVALID'})
  }
}
