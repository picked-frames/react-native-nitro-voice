import RNFS from 'react-native-fs'
import { unzip } from 'react-native-zip-archive'
import { useSyncExternalStore } from 'react'
import { log } from '../lib/log'
import { defaultCatalog } from './defaultCatalog'
import type { Catalog, CatalogModel, ModelState } from './types'

export const MODELS_ROOT = `${RNFS.DocumentDirectoryPath}/nitro-voice-models`

let catalog: Catalog = defaultCatalog
let states: Record<string, ModelState> = {}
const listeners = new Set<() => void>()
const emit = () => {
  // Replace the object so useSyncExternalStore sees a new reference.
  states = { ...states }
  listeners.forEach((l) => l())
}

function setState(id: string, st: ModelState) {
  states[id] = st
  emit()
}

const dirFor = (m: CatalogModel) => `${MODELS_ROOT}/${m.id}`

// ─── Catalog ────────────────────────────────────────────────────────────────

/**
 * Refresh from the remote manifest so models can be added without an app
 * release. Falls back silently to the bundled catalog — the app must work with
 * no network.
 */
export async function refreshCatalog(baseUrl: string | undefined): Promise<void> {
  if (!baseUrl) return
  try {
    const res = await fetch(`${baseUrl}/catalog.json`, { cache: 'no-cache' } as RequestInit)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const remote = (await res.json()) as Catalog
    if (!remote?.models?.length) throw new Error('manifest had no models')
    // The bucket's catalog names files by path (/models/…), so it works from
    // any base: the bucket, or a local copy of it.
    const resolve = (url: string) => (/^https?:\/\//i.test(url) ? url : `${baseUrl}${url}`)
    catalog = {
      ...remote,
      models: remote.models.map((m) => ({
        ...m,
        download: { ...m.download, url: resolve(m.download.url) },
        extras: m.extras?.map((e) => ({ ...e, url: resolve(e.url) })),
      })),
    }
    log.info('catalog', `loaded ${remote.models.length} models (v${remote.version}, ${remote.updated})`)
    emit()
  } catch (e) {
    log.warn('catalog', `remote manifest unavailable, using bundled: ${String(e)}`)
  }
}

export const getCatalog = () => catalog
export const modelsOfKind = (kind: CatalogModel['kind']) => catalog.models.filter((m) => m.kind === kind)
export const modelById = (id: string | undefined) => (id ? catalog.models.find((m) => m.id === id) : undefined)

// ─── Disk scan ──────────────────────────────────────────────────────────────

async function dirSize(path: string): Promise<number> {
  let total = 0
  const stack = [path]
  while (stack.length) {
    const dir = stack.pop()!
    let items: RNFS.ReadDirItem[] = []
    try {
      items = await RNFS.readDir(dir)
    } catch {
      continue
    }
    for (const it of items) {
      if (it.isDirectory()) stack.push(it.path)
      else total += Number(it.size) || 0
    }
  }
  return total
}

/**
 * A model is "ready" if its directory exists and is non-empty. We deliberately
 * do not check for specific filenames — that's the library's job now, and
 * checking here would reintroduce the assumption we just removed.
 */
export async function scanInstalled(): Promise<void> {
  await RNFS.mkdir(MODELS_ROOT).catch(() => {})
  for (const m of catalog.models) {
    const dir = dirFor(m)
    try {
      if (!(await RNFS.exists(dir))) {
        setState(m.id, { status: 'absent' })
        continue
      }
      const entries = await RNFS.readDir(dir)
      if (entries.length === 0) {
        setState(m.id, { status: 'absent' })
        continue
      }
      setState(m.id, { status: 'ready', path: resolvedPath(m, dir), sizeBytes: await dirSize(dir) })
    } catch (e) {
      setState(m.id, { status: 'failed', error: String(e) })
    }
  }
}

/** VAD models are a single file; everything else is a directory. */
function resolvedPath(m: CatalogModel, dir: string): string {
  return m.download.form === 'file' ? `${dir}/${m.download.as}` : dir
}

export async function totalDiskUsage(): Promise<number> {
  return dirSize(MODELS_ROOT)
}

// ─── Download ───────────────────────────────────────────────────────────────

const jobs = new Map<string, number>()

export async function downloadModel(m: CatalogModel): Promise<void> {
  const dir = dirFor(m)
  const st = states[m.id]
  if (st?.status === 'downloading' || st?.status === 'extracting') return

  try {
    await RNFS.mkdir(dir)
    setState(m.id, { status: 'downloading', progress: 0, receivedBytes: 0 })
    log.info('models', `downloading ${m.id}`)

    if (m.download.form === 'file') {
      await downloadTo(m, m.download.url, `${dir}/${m.download.as}`)
    } else {
      const archive = `${dir}/.archive.zip`
      await downloadTo(m, m.download.url, archive)

      setState(m.id, { status: 'extracting' })
      log.info('models', `extracting ${m.id}`)
      await unzip(archive, dir)
      await RNFS.unlink(archive).catch(() => {})

      if (m.download.stripRoot) await unwrapSingleDirectory(dir)
    }

    // The main download is everything but the extras, so progress continues
    // from there rather than restarting at 0 for each one.
    let offset = m.sizeBytes - (m.extras ?? []).reduce((n, x) => n + x.sizeBytes, 0)
    for (const extra of m.extras ?? []) {
      log.info('models', `downloading ${m.id} extra ${extra.as}`)
      await downloadTo(m, extra.url, `${dir}/${extra.as}`, offset)
      offset += extra.sizeBytes
    }

    const sizeBytes = await dirSize(dir)
    setState(m.id, { status: 'ready', path: resolvedPath(m, dir), sizeBytes })
    log.info('models', `${m.id} ready (${sizeBytes} bytes)`)
  } catch (e) {
    log.error('models', `${m.id} failed: ${String(e)}`)
    setState(m.id, { status: 'failed', error: String(e) })
    await RNFS.unlink(dir).catch(() => {})
  } finally {
    jobs.delete(m.id)
  }
}

/** `offset` is the bytes already fetched for this model by earlier files. */
function downloadTo(m: CatalogModel, url: string, dest: string, offset = 0): Promise<void> {
  return new Promise((resolve, reject) => {
    const { jobId, promise } = RNFS.downloadFile({
      fromUrl: url,
      toFile: dest,
      background: true,
      discretionary: true,
      cacheable: false,
      progressInterval: 250,
      begin: () => {},
      progress: (p) => {
        const received = offset + p.bytesWritten
        const total = (m.extras?.length ? m.sizeBytes : p.contentLength || m.sizeBytes) || 1
        setState(m.id, {
          status: 'downloading',
          progress: Math.min(1, received / total),
          receivedBytes: received,
        })
      },
    })
    jobs.set(m.id, jobId)
    promise
      .then((r) => {
        if (r.statusCode && r.statusCode >= 400) {
          reject(new Error(`HTTP ${r.statusCode} for ${url}`))
        } else resolve()
      })
      .catch(reject)
  })
}

export function cancelDownload(id: string) {
  const jobId = jobs.get(id)
  if (jobId != null) {
    RNFS.stopDownload(jobId)
    jobs.delete(id)
    log.warn('models', `cancelled ${id}`)
  }
}

/**
 * Model-zoo archives wrap everything in one directory. Hoist its contents so the
 * model directory is what the library actually gets pointed at.
 */
async function unwrapSingleDirectory(dir: string): Promise<void> {
  const entries = await RNFS.readDir(dir)
  const dirs = entries.filter((e) => e.isDirectory())
  const files = entries.filter((e) => e.isFile())
  if (dirs.length !== 1 || files.length > 0) return

  const inner = dirs[0].path
  for (const item of await RNFS.readDir(inner)) {
    await RNFS.moveFile(item.path, `${dir}/${item.name}`)
  }
  await RNFS.unlink(inner).catch(() => {})
}

export async function deleteModel(m: CatalogModel): Promise<void> {
  cancelDownload(m.id)
  await RNFS.unlink(dirFor(m)).catch(() => {})
  setState(m.id, { status: 'absent' })
  log.info('models', `deleted ${m.id}`)
}

// ─── React binding ──────────────────────────────────────────────────────────

function subscribe(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function useModelStates(): Record<string, ModelState> {
  return useSyncExternalStore(subscribe, () => states)
}

export function useModelState(id: string | undefined): ModelState {
  const all = useModelStates()
  return (id ? all[id] : undefined) ?? { status: 'absent' }
}

/** The path to hand the library, or undefined if the model isn't installed. */
export function readyPath(id: string | undefined): string | undefined {
  const st = id ? states[id] : undefined
  return st?.status === 'ready' ? st.path : undefined
}

export function useCatalog(): Catalog {
  useSyncExternalStore(subscribe, () => states)
  return catalog
}
