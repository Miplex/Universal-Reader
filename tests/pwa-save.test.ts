import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {saveFile} from '../src/platform/save'

const { mock } = vi.hoisted(() => ({
  mock: {begin:vi.fn(),write:vi.fn(),finish:vi.fn(),abort:vi.fn()}
}))
vi.mock('@capacitor/core', () => ({
  Capacitor: {getPlatform: () => 'android'}, registerPlugin: () => mock
}))

describe('Mobile export transport with a simulated SAF receiver', () => {
  beforeEach(() => {
    vi.stubGlobal('FileReader', class {
      result = ''
      onload?: () => void
      async readAsDataURL(data:Blob) {
        this.result = 'data:application/octet-stream;base64,' + Buffer.from(await data.arrayBuffer()).toString('base64')
        this.onload?.()
      }
    })
    mock.begin.mockResolvedValue({cancelled:false})
    for (const method of [mock.write,mock.finish,mock.abort]) method.mockResolvedValue(undefined)
  })
  afterEach(() => { vi.unstubAllGlobals(); vi.resetAllMocks() })

  it('sends independently encoded bounded chunks and finishes once all bytes were acknowledged', async () => {
    const bytes = Uint8Array.from({length: 900001}, (_,i) => i % 251)
    expect(await saveFile('library.uread', new Blob([bytes]))).toBe(true)
    expect(mock.begin).toHaveBeenCalledWith({name:'library.uread',size:bytes.length})
    const parts = mock.write.mock.calls.map(([part])=>part)
    expect(parts.map(({offset})=>offset)).toEqual([0,393216,786432])
    expect(Buffer.concat(parts.map(({data})=>Buffer.from(data,'base64'))).equals(bytes)).toBe(true)
    expect(mock.finish).toHaveBeenCalledTimes(1)
    expect(mock.abort).not.toHaveBeenCalled()
  })

  it('distinguishes a cancelled picker', async () => {
    mock.begin.mockResolvedValue({cancelled:true})
    expect(await saveFile('f.uread',new Blob(['x']))).toBe(false)
    expect(mock.write).not.toHaveBeenCalled()
    expect(mock.finish).not.toHaveBeenCalled()
  })

  it('aborts on a partial write and does not finish',async () => {
    mock.write.mockRejectedValue(new Error('disk full'))
    await expect(saveFile('f.uread',new Blob(['x']))).rejects.toThrow('disk full')
    expect(mock.abort).toHaveBeenCalledTimes(1)
    expect(mock.finish).not.toHaveBeenCalled()
  })

  it('rejects oversized backups, empty bodies and invalid suggested names before creating a file', async () => {
    await expect(saveFile('l.uread',{size:2**31+1} as Blob)).rejects.toThrow('tooLarge')
    await expect(saveFile('l.uread',new Blob())).rejects.toThrow('invalidBackup')
    for (const name of ['../l.uread','x.bin','a\\b.uread']) {
      await expect(saveFile(name,new Blob(['x']))).rejects.toThrow('invalidBackup')
    }
    expect(mock.begin).not.toHaveBeenCalled()
  })
})
