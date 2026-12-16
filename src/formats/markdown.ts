import { marked } from 'marked'
import { readHtml } from './html'
import { check, MiB } from './limits'

export function readMarkdown(text: string) {
  // Markdown permits raw HTML. Its output always crosses the same rebuild
  // boundary as externally imported HTML, including links, images and styles.
  check(text.length <= 4 * MiB, 'tooLarge')
  return readHtml(marked.parse(text, {gfm: true, async: false}))
}
