import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  addBook, getBook, getFile, listBooks, getCover, listAnnotations, saveAnnotation, deleteAnnotation,
  updateBook, updateBookTypography, markOpened, listVisits, listCollections, saveCollection, removeCollection, removeBook,
  snapshot, replaceLibrary, readCover
} from '../src/storage'
import { exportBackup, stageBackup, restoreBackup } from '../src/storage/backup'
import { exportAppearance, importAppearance, validateBookTypography, sanitizeBookTypography } from '../src/appearance/model'

const empty = {books:[],files:[],covers:[],collections:[],annotations:[],visits:[]}
const metadata = {title:'Les mots • الكلمات', language:'ar', author:'علي', cover:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='}
const file = new File(['السَّلَامُ عَلَيْكُمْ','\n\n','Привет'],'كتاب.txt',{type:'text/plain'})
const progress = {section:5, ratio:.5, anchor:'section-b'}
async function seeded() {
  const book = await addBook(file,{format:'txt',meta:metadata})
  const collection = await saveCollection('مختارات')
  await updateBook(book.id,{favorite:true,collection,percent:49.5,progress})
  await saveAnnotation({id:'a-1',bookId:book.id,kind:'highlight',quote:'Привет',note:'Hello',locator:progress,created:123})
  await markOpened(book.id)
  return book.id
}
beforeEach(async()=>{
  const pref = new Map<string,string>()
  vi.stubGlobal('localStorage', {
    getItem:(k:string)=>pref.get(k) ?? null,
    setItem:(k:string,v:string)=>pref.set(k,v)
  })
  await replaceLibrary(empty)
})

describe('local library',()=>{
  it('loads metadata without hydrating files and covers',async()=>{
    const id = await seeded()
    const [summary] = await listBooks()
    expect(summary.meta.cover).toBeUndefined()
    expect(summary.hasCover).toBe(true)
    expect(summary).not.toHaveProperty('data')
    expect(await (await getFile(id))?.text()).toBe(await file.text())
    expect((await getCover(id))?.size).toBe(68)
    expect(readCover('data:image/svg+xml;base64,PHN2Zz4=')).toBeUndefined()
    expect(readCover('https://invalid.example/track')).toBeUndefined()
    expect(readCover(metadata.cover.replace('/png','/jpeg'))).toBeUndefined()
    const bomb = Buffer.from(metadata.cover.split(',')[1], 'base64')
    bomb.writeUInt32BE(10001,16)
    expect(readCover('data:image/png;base64,'+bomb.toString('base64'))).toBeUndefined()
  })
  it('preserves independent favorite and reader updates and files',async()=>{
    const id = await seeded()
    await Promise.all([updateBook(id,{favorite:false}),updateBook(id,{percent:55}),markOpened(id)])
    expect(await getBook(id)).toMatchObject({favorite:false,percent:55,progress})
    expect(await listVisits()).toHaveLength(2)
    await updateBook(id,{id:'evil-id',format:'pdf',size:999})
    expect(await getBook(id)).toMatchObject({id,format:'txt',size:file.size})
  })
  it('merges document typography independently of other books, progress and defaults',async()=>{
    const id=await seeded()
    const other=await addBook(file,{format:'txt',meta:{}})
    await Promise.all([updateBookTypography(id,{size:54}),updateBookTypography(id,{align:'center'}),updateBook(id,{percent:57})])
    expect(await getBook(id)).toMatchObject({typography:{size:54,align:'center'},percent:57,progress})
    expect((await getBook(other.id))?.typography).toBeUndefined()
    expect(exportAppearance().reader.size).toBe(20)
    await updateBookTypography(id,{size:null})
    expect((await getBook(id))?.typography).toEqual({align:'center'})
    await updateBookTypography(id,null)
    expect(await getBook(id)).not.toHaveProperty('typography')
    await removeBook(id)
    await updateBookTypography(id,{size:24})
    expect(await getBook(id)).toBeUndefined()
  })
  it('does not allow arbitrary keys, out-of-range data or stylesheet values',()=>{
    const forged={size:72,width:'url(test)',font:'sans;}',tracking:Infinity,uiSize:21,align:'start'}
    expect(validateBookTypography(forged)).toBe(false)
    expect(sanitizeBookTypography(forged)).toEqual({align:'start'})
    for(const good of [{size:12},{size:54,font:'naskh',tracking:-.5},{weight:500,leading:2.25}]){
      expect(validateBookTypography(good)).toBe(true)
    }
  })
  it('renames a collection, prevents duplicates, removes without deleting books',async()=>{
    const id = await seeded()
    const [c] = await listCollections()
    await saveCollection('Science',c.id)
    await expect(saveCollection('science')).rejects.toThrow('duplicate')
    expect((await listCollections())[0].name).toBe('Science')
    await removeCollection(c.id)
    expect((await getBook(id))?.collection).toBeUndefined()
    expect(await listBooks()).toHaveLength(1)
  })
  it('does not leak annotations across books and cascades local removal',async()=>{
    const id = await seeded()
    const other = await addBook(file,{format:'txt',meta:{}})
    expect(await listAnnotations(other.id)).toEqual([])
    const [a] = await listAnnotations(id)
    await deleteAnnotation(a.id)
    expect(await listAnnotations()).toHaveLength(0)
    await saveAnnotation(a)
    await removeBook(id)
    await updateBook(id,{percent:100})
    expect(await getBook(id)).toBeUndefined()
    expect(await getCover(id)).toBeUndefined()
    expect(await getFile(id)).toBeUndefined()
    expect(await listAnnotations()).toHaveLength(0)
    expect(await listVisits()).toHaveLength(0)
    expect(await listBooks()).toHaveLength(1)
    await expect(saveAnnotation(a)).rejects.toThrow()
    expect(await file.text()).toContain('Привет')
  })
})

describe('backup integrity and recoverability',()=>{
  it('round trips media, progress, collections, notes, history, locale and settings',async()=>{
    const id = await seeded()
    const appearance = structuredClone(exportAppearance())
    await updateBookTypography(id,{size:49,leading:2.2,weight:500,font:'naskh'})
    appearance.reader.size = 32
    expect(importAppearance(appearance)).toBe(true)
    localStorage.setItem('ur.language','ar')
    const backup = await exportBackup()
    const original = await snapshot()
    await replaceLibrary(empty)
    localStorage.setItem('ur.language','tr')
    expect(await restoreBackup(backup)).toBe(true)
    expect(await listAnnotations()).toEqual(original.annotations)
    expect(await listBooks()).toEqual(original.books)
    expect(await listCollections()).toEqual(original.collections)
    expect(await listVisits()).toEqual(original.visits)
    expect((await getCover(id))?.type).toBe('image/png')
    expect(await (await getFile(id))?.text()).toBe(await file.text())
    expect(localStorage.getItem('ur.language')).toBe('ar')
    expect(exportAppearance().reader.size).toBe(32)
    expect((await getBook(id))?.typography).toEqual({size:49,leading:2.2,weight:500,font:'naskh'})
  })
  it('detects corruption in later chunks and header and leaves existing data untouched',async()=>{
    await addBook(new File(['A'.repeat(2**21 + 17)],'long.txt'),{format:'txt',meta:{}})
    const bytes = new Uint8Array(await (await exportBackup()).arrayBuffer())
    const id = await seeded()
    for (const offset of [0,10,44,bytes.length-1]) {
      const copy = bytes.slice()
      copy[offset] ^= 1
      await expect(restoreBackup(new Blob([copy]))).rejects.toThrow()
      expect(await getBook(id)).toBeDefined()
    }
    await expect(stageBackup(new Blob([bytes.subarray(0,-1)]))).rejects.toThrow('corrupt')
    expect(await listBooks()).toHaveLength(2)
  })
  it('rolls back on transaction failure after clearing several stores',async()=>{
    const id = await seeded()
    const bad = await snapshot()
    bad.visits.push(bad.visits[0])
    bad.books = []
    await expect(replaceLibrary(bad)).rejects.toThrow()
    expect(await getBook(id)).toBeDefined()
    expect(await listVisits()).toHaveLength(1)
    expect(await (await getFile(id))?.text()).toEqual(await file.text())
  })
  it('rejects forged relationships and invalid settings even with a recomputed checksum',async()=>{
    const id=await seeded()
    await updateBookTypography(id,{size:34})
    const bytes = await (await exportBackup()).arrayBuffer()
    const end = 44 + new DataView(bytes).getUint32(8,true)
    const raw = new TextDecoder().decode(bytes.slice(44,end))
    for(const changed of [raw.replace('"bookId":"','"bookId":"a'),raw.replace('"version":1','"version":9'),raw.replace('"ratio":0.5','"ratio":999'),raw.replace('"size":20','"size":0'),raw.replace('"typography":{"size":34}','"typography":{"size":400}')]) {
      expect(changed).not.toBe(raw)
      const encoded = new TextEncoder().encode(changed)
      const header = bytes.slice(0,44)
      new DataView(header).setUint32(8,encoded.length,true)
      new Uint8Array(header,12).set(new Uint8Array(await crypto.subtle.digest('SHA-256',encoded)))
      await expect(stageBackup(new Blob([header,encoded,bytes.slice(end)]))).rejects.toThrow('corrupt')
    }
  })
  it('reports a separate preferences failure without losing restored books',async()=>{
    const id = await seeded()
    const backup = await exportBackup()
    await removeBook(id)
    vi.stubGlobal('localStorage',{setItem(){throw new Error('quota')}})
    expect(await restoreBackup(backup)).toBe(false)
    expect(await getBook(id)).toBeDefined()
  })
})
