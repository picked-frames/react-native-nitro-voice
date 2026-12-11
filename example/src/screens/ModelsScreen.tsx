import React, { useEffect, useState } from 'react'
import { View } from 'react-native'
import { resolveSTTFiles, resolveTTSFiles } from 'react-native-nitro-voice'
import type { STTModelType, TTSModelType } from 'react-native-nitro-voice'
import { Screen } from '../components/Screen'
import { Diagnostics } from '../components/Diagnostics'
import { Badge, Button, Card, Dim, Divider, Faint, Heading, Label, ProgressBar, Row, Stat } from '../components/ui'
import { s, useAppTheme } from '../theme'
import { bytes } from '../lib/format'
import { log } from '../lib/log'
import {
  cancelDownload,
  deleteModel,
  downloadModel,
  refreshCatalog,
  scanInstalled,
  totalDiskUsage,
  useCatalog,
  useModelStates,
} from '../catalog/modelStore'
import type { CatalogModel, ModelKind } from '../catalog/types'

const KIND_ORDER: { kind: ModelKind; title: string; blurb: string }[] = [
  { kind: 'stt', title: 'Speech to text', blurb: 'Streaming and offline recognisers' },
  { kind: 'tts', title: 'Text to speech', blurb: 'Voices' },
  { kind: 'vad', title: 'Voice activity', blurb: 'Endpointing' },
  { kind: 'llm', title: 'Language model', blurb: 'For the assistant loop' },
]

export function ModelsScreen() {
  const catalog = useCatalog()
  const [disk, setDisk] = useState(0)
  const [busy, setBusy] = useState(false)

  const refreshDisk = () => {
    totalDiskUsage().then(setDisk).catch(() => {})
  }

  useEffect(() => {
    scanInstalled().then(refreshDisk)
  }, [])

  const onRefresh = async () => {
    setBusy(true)
    await refreshCatalog(process.env.EXPO_PUBLIC_R2_BASE_URL)
    await scanInstalled()
    refreshDisk()
    setBusy(false)
  }

  return (
    <Screen subtitle="Downloaded to app storage. Nothing is bundled.">
      <Card>
        <Row>
          <View style={{ flex: 1 }}>
            <Label>On disk</Label>
            <Heading>{bytes(disk)}</Heading>
          </View>
          <Button title="Refresh" variant="ghost" busy={busy} onPress={onRefresh} />
        </Row>
        <Faint>
          Catalog v{catalog.version} · {catalog.updated}
        </Faint>
      </Card>

      {KIND_ORDER.map(({ kind, title, blurb }) => {
        const models = catalog.models.filter((m) => m.kind === kind)
        if (models.length === 0) return null
        return (
          <View key={kind} style={{ gap: s.sm }}>
            <View style={{ paddingTop: s.sm, paddingHorizontal: s.lg }}>
              <Label>{title}</Label>
              <Faint>{blurb}</Faint>
            </View>
            {models.map((m) => (
              <ModelRow key={m.id} model={m} onChanged={refreshDisk} />
            ))}
          </View>
        )
      })}

      <Diagnostics scope="models" />
    </Screen>
  )
}

function ModelRow({ model, onChanged }: { model: CatalogModel; onChanged: () => void }) {
  const { c } = useAppTheme()
  const states = useModelStates()
  const st = states[model.id] ?? { status: 'absent' as const }
  const [resolved, setResolved] = useState<Record<string, string | undefined> | undefined>()

  // Showing what the resolver matched is the point of hosting bundles with their
  // original filenames. If this column looks wrong, resolution is wrong.
  useEffect(() => {
    if (st.status !== 'ready' || model.kind === 'vad' || model.kind === 'llm') return
    try {
      const files =
        model.kind === 'stt'
          ? resolveSTTFiles(st.path, model.type as STTModelType)
          : resolveTTSFiles(st.path, model.type as TTSModelType)
      setResolved(files as Record<string, string | undefined>)
    } catch (e) {
      log.warn('models', `resolve failed for ${model.id}: ${String(e)}`)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [st.status, model.id])

  return (
    <Card>
      <Row style={{ alignItems: 'flex-start', gap: s.sm }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Heading>{model.label}</Heading>
          <Row style={{ gap: s.xs, flexWrap: 'wrap' }}>
            {model.type ? <Badge text={String(model.type)} /> : null}
            {model.streaming ? <Badge text="streaming" /> : null}
            {model.languages?.length ? <Badge text={model.languages.join(' ')} /> : null}
          </Row>
          <Faint>
            {bytes(model.sizeBytes)} · {model.license}
          </Faint>
        </View>
        {st.status === 'ready' ? (
          <Button title="Delete" variant="danger" onPress={() => deleteModel(model).then(onChanged)} />
        ) : st.status === 'downloading' || st.status === 'extracting' ? (
          <Button title="Cancel" variant="ghost" onPress={() => cancelDownload(model.id)} />
        ) : (
          <Button title="Get" variant="primary" onPress={() => downloadModel(model).then(onChanged)} />
        )}
      </Row>

      {model.notes ? (
        <>
          <View style={{ height: s.sm }} />
          <Faint>{model.notes}</Faint>
        </>
      ) : null}

      {st.status === 'downloading' ? (
        <View style={{ marginTop: s.md, gap: s.xs }}>
          <ProgressBar progress={st.progress} />
          <Faint>
            {bytes(st.receivedBytes)} of {bytes(model.sizeBytes)}
          </Faint>
        </View>
      ) : null}

      {st.status === 'extracting' ? (
        <View style={{ marginTop: s.md, gap: s.xs }}>
          <ProgressBar progress={1} tone={c.warn} />
          <Faint>Extracting…</Faint>
        </View>
      ) : null}

      {st.status === 'failed' ? (
        <View style={{ marginTop: s.md }}>
          <Dim>{st.error}</Dim>
        </View>
      ) : null}

      {st.status === 'ready' && resolved ? (
        <View style={{ marginTop: s.md, gap: 2 }}>
          <Divider />
          <View style={{ height: s.xs }} />
          <Label>Resolved files</Label>
          {Object.entries(resolved).map(([role, name]) =>
            name ? (
              <Stat key={role} label={role} value={name} />
            ) : (
              <Stat key={role} label={role} value="not found" tone={c.warn} />
            )
          )}
        </View>
      ) : null}
    </Card>
  )
}
