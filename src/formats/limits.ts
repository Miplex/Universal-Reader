export const MiB = 1_048_576
export const limit = {
  source: 64 * MiB,
  markup: 16 * MiB,
  archive: 128 * MiB,
  entries: 8192,
  image: 5 * MiB,
  images: 32 * MiB,
  output: 128 * MiB,
  sections: 8192,
  css: 256 * 1024
}

export type FormatError = 'unsupported' | 'invalid' | 'tooLarge' | 'protected'
export function fail(message: FormatError): never { throw new Error(message) }

export function check(value: unknown, message: FormatError = 'invalid'): asserts value {
  if (!value) fail(message)
}
export function normalizeError(err: unknown): never {
  if (err instanceof Error && ['unsupported', 'invalid', 'tooLarge', 'protected'].includes(err.message)) throw err
  fail('invalid')
}
