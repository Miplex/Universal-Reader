export type Format='pdf'|'djvu'|'epub'|'txt'|'fb2'|'fb2zip'|'html'|'md'|'rtf'|'docx'|'mobi'
export type Section={id:string,title:string,html:string,text:string,dir?:'ltr'|'rtl'|'auto'}
export type Meta={title?:string,author?:string,publisher?:string,language?:string,description?:string,date?:string,cover?:string,pageCount?:number}
export type BookFont={alias:string;bytes:Uint8Array;weight:'normal'|'bold';style:'normal'|'italic'}
export type FlowDoc={meta:Meta,sections:Section[],fonts?:BookFont[]}
export type Locator={section:number,ratio:number,anchor?:string}
export type Lang='en'|'ru'|'tr'|'ar'
