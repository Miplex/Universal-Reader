import { beforeAll, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { zipSync } from 'fflate'
import { detect, openFlow, inspectFlow } from '../src/formats'
import { pathFrom } from '../src/formats/zip'
import { fontBook, text } from './formats-book'
import type { FlowDoc } from '../src/core/model'

const fixture = (name:string) => new File([readFileSync('fixtures/' + name)],name)
const file = (data:Uint8Array|string, name:string) => new File([typeof data === 'string' ? data : data.slice().buffer],name)
const epub = (extra:Record<string,Uint8Array>) => file(fontBook(extra),'book.epub')

describe('detection and adapters use content, not just file suffixes', () => {
  it.each([
    ['harbor.txt','txt'], ['island.epub','epub'], ['bay.fb2','fb2'], ['bay.fb2.zip','fb2zip'],
    ['memo.docx','docx'], ['ledger.rtf','rtf'], ['museum.html','html'], ['weather.mobi','mobi'], ['lab-notes.pdf','pdf']
  ])('recognizes %s despite loss of extension', async (source,expected) => {
    expect(await detect(new Blob([fixture(source)]))).toBe(expected)
  })
  it('rejects arbitrary binary payloads and mislabeled non-archives', async () => {
    await expect(detect(file(new Uint8Array([0,3,14,0,90,0,0,0]),'notes.txt'))).rejects.toThrow('unsupported')
    await expect(detect(file('Plain text','notes.epub'))).rejects.toThrow('invalid')
    await expect(detect(file(zipSync({'foo':text('plain')}),'notes.docx'))).rejects.toThrow('unsupported')
    await expect(openFlow(file('  \n   ','empty.txt'),'txt')).rejects.toThrow('invalid')
  })
  it('preserves markdown structure and excludes active markup', async () => {
    const md = fixture('desk.md')
    expect(await detect(md)).toBe('md')
    const doc = await openFlow(md,'md')
    expect(doc.meta.title).toBe('Coastal ledger')
    expect(doc.sections[1].html).toContain('<table>')
    expect(doc.sections[1].html).toContain('<blockquote>')
    const other = await openFlow(file('**Bold**<script>not document text</script>','a.md'),'md')
    expect(other.sections[0].text.trim()).toBe('Bold')
  })
  it('keeps Turkish, RTL and internal destinations', async () => {
    const doc = await openFlow(fixture('museum.html'),'html')
    expect(doc.meta).toMatchObject({title:'Akşam ışığı',language:'tr'})
    const {html} = doc.sections[0]
    expect(html).toContain('dir="rtl"')
    const href = html.match(/href="#([^"]+)"/)?.[1]
    expect(href).toMatch(/^ur-s0--/)
    expect(html).toContain('id="' + href + '"')
  })
  it('converts DOCX paragraphs, tables and styles, without following relationships', async () => {
    const {sections,meta} = await openFlow(fixture('memo.docx'),'docx')
    expect(meta.title).toBe('Research memo')
    expect(sections[0].html).toContain('<strong>sea salt.</strong>')
    expect(sections[0].html).toMatch(/<table>[\s\S]*Station A/)
  })
  it('retains RTF escapes, skips fonts and preserves emphasis', async () => {
    const {sections:[{html,text}]} = await openFlow(fixture('ledger.rtf'),'rtf')
    expect(html).toContain('<strong>Cabin notes</strong>')
    expect(text).toContain('9° C. Север.')
    expect(text).not.toContain('Times')
  })
  it('reads uncompressed legacy MOBI and refuses protected or KF8-only files', async () => {
    const input = fixture('weather.mobi')
    const doc = await openFlow(input,'mobi')
    expect(doc.meta.title).toBe('Weather diary')
    expect(doc.sections[0].text).toContain('blue strait')
    const bytes = new Uint8Array(await input.arrayBuffer()), view = new DataView(bytes.buffer)
    const record = view.getUint32(78)
    view.setUint16(record+12,1)
    await expect(openFlow(file(bytes,'locked.mobi'),'mobi')).rejects.toThrow('protected')
    view.setUint16(record+12,0)
    view.setUint32(record+36,8)
    await expect(openFlow(file(bytes,'kf8.mobi'),'mobi')).rejects.toThrow('unsupported')
  })
})

describe('text streaming', () => {
  it('recognizes CP1251 and UTF-16LE', async () => {
    const a = await openFlow(fixture('cedars-cp1251.txt'),'txt')
    const b = await openFlow(fixture('lake-utf16le.txt'),'txt')
    expect(a.sections[0].text).toContain('Сибирские кедры')
    expect(b.sections[0].text).toContain('следы лисы')
  })
  it('keeps Arabic numerals, combining marks and mixed text', async () => {
    const {sections:[s]} = await openFlow(fixture('harbor.txt'),'txt')
    expect(s.dir).toBe('rtl')
    expect(s.text).toContain('الساعة ١٢:٣٠')
    expect(s.text).toContain('عِنْدَ الْبَحْرِ')
    expect(s.text).toContain('İstanbul · سلام · Набережная.')
  })
  it('survives a UTF-8 split and CRLF boundaries without a full-file read', async () => {
    const source = 'Chapter One\r\n' + 'A'.repeat(65485) + '🛶بَلَدِي\r\nChapter Two\r\ntail'
    const bytes = text(source)
    const input = new Blob([bytes])
    input.arrayBuffer = async () => { throw Error('unexpected whole-book buffer') }
    input.stream = () => new ReadableStream({start(c) { for(let i=0;i<bytes.length;i+=13) c.enqueue(bytes.slice(i,i+13)); c.close() }})
    const doc = await openFlow(input,'txt')
    expect(doc.sections.at(-1)?.title).toBe('Chapter Two')
    expect(doc.sections.map(s=>s.text).join('').replace(/\r|\n/g,'')).toBe(source.replace(/\r|\n/g,''))
    expect(doc.sections.every(s => s.text.length <= 20000)).toBe(true)
  })
  it('does not execute text containing markup', async () => {
    const {sections:[s]} = await openFlow(file('a <img src=x> & b','chapter.txt'),'txt')
    expect(s.html).toContain('a &lt;img src=x&gt; &amp; b')
  })
})

describe('structured books', () => {
  let book:FlowDoc
  beforeAll(async () => { book = await openFlow(fixture('island.epub'),'epub') })
  it('extracts the OPF, cover and ordered spine', async () => {
    expect(await inspectFlow(fixture('island.epub'),'epub')).toEqual(book.meta)
    expect(book.meta).toMatchObject({title:'Island mornings',publisher:'Shore Editions',author:'Reader Lab',language:'en'})
    expect(book.meta.cover).toMatch(/^data:image\/png;base64,/)
    expect(book.sections.map(s=>s.title)).toEqual(['East shore','West shore'])
  })
  it('restores a local stylesheet, raster image, and cross-chapter footnote round-trip', () => {
    const [east,west] = book.sections
    expect(east.html).toContain('font-style:italic')
    expect(east.html).toContain('src="data:image/png;base64,')
    for (const [from,to] of [[east,west],[west,east]]) {
      const dest = from.html.match(/href="#([^"]+)"/)?.[1]
      expect(dest?.split('--')[0]).toBe(to.id)
      expect(to.html).toContain('id="' + dest + '"')
    }
  })
  it('keeps embedded font bytes isolated from all CSS names and paths', async () => {
    const doc = await openFlow(epub({}),'epub')
    expect(doc.fonts).toHaveLength(1)
    expect(doc.fonts?.[0]).toMatchObject({alias:'URBook1',style:'normal',weight:'normal'})
    expect(doc.sections[0].html).toContain('URBook1')
    expect(doc.sections[0].html).not.toMatch(/Specimen|url\(/)
  })
  it('gracefully falls back on invalid or unavailable fonts', async () => {
    const doc = await openFlow(epub({'library/font.ttf':text('not a font')}),'epub')
    expect(doc.fonts).toBeUndefined()
    expect(doc.sections[0].html).not.toContain('URBook')
  })
  it('has equivalent structured output for plain and zipped FB2', async () => {
    const plain = await openFlow(fixture('bay.fb2'),'fb2')
    expect(await openFlow(fixture('bay.fb2.zip'),'fb2zip')).toEqual(plain)
    expect(plain.meta).toMatchObject({title:'Море ночью',author:'Лада Северова'})
    expect(plain.meta.cover).toMatch(/^data:image\/png;base64,/)
    expect(plain.sections.map(s=>s.title)).toEqual(['Залив','Порт'])
    expect(plain.sections[0].html).toContain('<em>скалы</em>')
  })
})

describe('local parsing boundaries', () => {
  it('resolves only package paths and prevents escape', () => {
    expect(pathFrom('a/b/file.xhtml','../img%20a.png')).toBe('a/img a.png')
    for (const s of ['//outside','https://host/file','%2E%2E/escape','foo\\bar','data:text/plain,x']) expect(pathFrom('root.xhtml',s)).toBeUndefined()
  })
  it('rejects invalid CRC, duplicate-like paths and archives exceeding the expansion budget', async () => {
    const bytes = zipSync({'test.fb2':text('<FictionBook>Example</FictionBook>')},{level:0})
    bytes[41] ^= 1
    await expect(detect(file(bytes,'a.fb2.zip'))).rejects.toThrow('invalid')
    await expect(detect(file(zipSync({'../file.fb2':text('x')}),'a.fb2.zip'))).rejects.toThrow('invalid')
    await expect(detect(file(zipSync({'test.fb2':new Uint8Array(2*1024*1024)}),'a.fb2.zip'))).rejects.toThrow('tooLarge')
  })
  it('rejects DRM and deep markup', async () => {
    await expect(openFlow(epub({'META-INF/rights.xml':text('<rights/>')}),'epub')).rejects.toThrow('protected')
    await expect(openFlow(file('<div>'.repeat(200)+'x','a.html'),'html')).rejects.toThrow('tooLarge')
  })
  it('avoids source scripts, event handlers, navigation, global CSS and non-raster resources', async () => {
    const html = '<html><head><style>p{position:fixed;font-style:italic;background:url(https://example.invalid/remote)}</style></head><body>'
      + '<script>danger()</script><p onclick="danger()">Readable text</p><a href="https://example.invalid">plain</a>'
      + '<img src="data:image/svg+xml,notraster"><iframe src="https://example.invalid"></iframe><form>safe</form></body></html>'
    const {sections:[s]} = await openFlow(file(html,'a.html'),'html')
    expect(s.html).toContain('font-style:italic')
    expect(s.html).toContain('Readable text')
    expect(s.html).not.toMatch(/danger|onclick|script|iframe|style>|fixed|href|src|form>|svg|url\(|https:/)
  })
})
