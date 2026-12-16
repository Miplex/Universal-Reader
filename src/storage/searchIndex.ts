import type {Lang} from '../core/model'
import type {Book} from '.'

// A locale-specific, in-memory index for shelf queries only. Never duplicate
// the document body or force OCR. A fresh Book or locale invalidates its row.
export function shelfIndex(lang:Lang) {
  const rows=new WeakMap<Book,string[]>()
  const get=(book:Book)=>{
    let row=rows.get(book)
    if (!row) {
      row=[book.name,book.meta.title,book.meta.author,book.meta.publisher]
        .map(value=>value?.toLocaleLowerCase(lang)??'')
      rows.set(book,row)
    }
    return row
  }
  return {
    matches:(book:Book,query:string)=>get(book).some(field=>field.includes(query)),
    warm(books:Book[]) {
      // Queries are correct even if the first keystroke precedes indexing.
      let next=0
      let timer:ReturnType<typeof setTimeout>
      const step=()=>{
        const end=Math.min(next+32,books.length)
        while (next<end) get(books[next++])
        if (next<books.length) timer=setTimeout(step,8)
      }
      timer=setTimeout(step,20)
      return ()=>clearTimeout(timer)
    }
  }
}
