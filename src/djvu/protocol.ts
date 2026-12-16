import type {Meta} from '../core/model'
import type {Dimensions, Layer} from './layout'

export type Header = {meta:Meta; first:Dimensions; pageCount:number}
export type Pixels = {width:number; height:number; bytes:Uint8ClampedArray<ArrayBuffer>}
export type Commands = {
  open:{args:{file:Blob; preview:boolean}; result:Header}
  info:{args:{index:number};result:Dimensions}
  image:{args:{index:number; edge:number}; result:Pixels}
  layer:{args:{index:number; withZones:boolean}; result:Layer}
  fingerprint:{args:Record<string,never>; result:string}
}
type Op = keyof Commands
export type RequestMessage = {[K in Op]:{op:K; args:Commands[K]['args']}}[Op]
export type ResponseMessage = {result:Commands[Op]['result']} | {error:string}
