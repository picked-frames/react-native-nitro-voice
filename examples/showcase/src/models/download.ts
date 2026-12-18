import { Directory, DownloadTask, File, Paths } from 'expo-file-system'
import { createStore } from '../store'
import { MODEL_LIST, TOTAL_BYTES, megabytes, type Model, type ModelFile } from './catalog'

type DownloadState = {
  status: 'missing' | 'downloading' | 'ready'
  /** Bytes on disk, including the part of the current file that has arrived. */
  received: number
  error?: string
}

const root = new Directory(Paths.document, 'models')
const folder = (model: Model) => new Directory(root, model.id)
const target = (model: Model, file: ModelFile) => new File(folder(model), file.name)

/** A model folder as the plain path the native engines expect. */
export const modelPath = (model: Model, file?: string) =>
  decodeURIComponent((file ? new File(folder(model), file) : folder(model)).uri)
    .replace(/^file:\/\//, '')
    .replace(/\/$/, '')

/** Only whole, verified files get their final name, so the size is proof enough. */
const has = (model: Model, file: ModelFile) => {
  const onDisk = target(model, file)
  return onDisk.exists && onDisk.size === file.bytes
}

const allFiles = MODEL_LIST.flatMap((model) => model.files.map((file) => ({ model, file })))
const bytesOnDisk = () => allFiles.reduce((n, { model, file }) => n + (has(model, file) ? file.bytes : 0), 0)

// Models the app no longer uses, such as the voice an earlier version had.
if (root.exists) {
  const ids = new Set(MODEL_LIST.map((model) => model.id))
  for (const entry of root.list()) {
    if (entry instanceof Directory && !ids.has(entry.name)) entry.delete()
  }
}

const initial = bytesOnDisk()
export const downloads = createStore<DownloadState>({
  status: initial === TOTAL_BYTES ? 'ready' : 'missing',
  received: initial,
})

/** Fetches whatever is missing. Files that already arrived are kept, so a retry carries on from there. */
export async function downloadModels(): Promise<void> {
  if (downloads.get().status === 'downloading') return
  let done = bytesOnDisk()
  downloads.set({ status: 'downloading', received: done, error: undefined })

  try {
    const needed = TOTAL_BYTES - done
    if (Paths.availableDiskSpace < needed * 1.1) {
      throw new Error(`Not enough storage. Free up ${megabytes(needed)} and try again.`)
    }
    for (const { model, file } of allFiles) {
      if (has(model, file)) continue
      const before = done
      await fetchFile(model, file, (bytes) => downloads.set({ received: before + bytes }))
      done += file.bytes
      downloads.set({ received: done })
    }
    downloads.set({ status: 'ready', received: TOTAL_BYTES })
  } catch (e) {
    downloads.set({ status: 'missing', received: bytesOnDisk(), error: explain(e) })
  }
}

async function fetchFile(model: Model, file: ModelFile, onBytes: (bytes: number) => void): Promise<void> {
  folder(model).create({ intermediates: true, idempotent: true })
  const part = new File(folder(model), `${file.name}.part`)
  if (part.exists) part.delete()

  // On iOS this keeps going while the app is in the background.
  const task = new DownloadTask(file.url, part, { onProgress: (p) => onBytes(p.bytesWritten) })
  await task.downloadAsync()

  if (part.size !== file.bytes || part.md5 !== file.md5) {
    part.delete()
    throw new Error(`${file.name} arrived damaged. Try again.`)
  }
  const destination = target(model, file)
  if (destination.exists) destination.delete()
  part.move(destination)
}

function explain(e: unknown): string {
  const message = e instanceof Error ? e.message : String(e)
  return /network|internet|offline|connection|timed? ?out|resolve host/i.test(message)
    ? 'The connection dropped. Finished files are kept, so you can carry on from here.'
    : message
}
