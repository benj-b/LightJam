import { useCallback, useEffect, useRef, useState } from 'react'
import type { Song } from '@core/model/types'
import { suggestKitLevel, type KitLevel } from '@core/fixtures/kits'
import { importSong, baseName, stripExtension, type AudioFile } from './audio/importSong'
import { analyzeInWorker } from './audio/analyzeInWorker'
import type { AnalysisResult } from '@core/analysis/analyzeSong'
import { projectStore, useProjectStore } from './store/projectStore'
import { SongQuestions, type SongAnswers } from './ui/dialogs/SongQuestions'
import { KitProposal } from './ui/dialogs/KitProposal'
import { FileBar } from './ui/FileBar'
import { AnalysisStatus } from './ui/AnalysisStatus'
import { useWindowDrop } from './ui/useWindowDrop'
import { confirmDiscardChanges, openProject, saveProject } from './ui/fileActions'
import { StageView } from './three/StageView'
import { Timeline } from './ui/timeline/Timeline'

interface Pending { analysis: AnalysisResult; audio: AudioFile }

function App(): React.JSX.Element {
  const hasSong = useProjectStore((s) => s.project.song !== null)
  const [analyzing, setAnalyzing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [usedFallback, setUsedFallback] = useState(false)
  const [pending, setPending] = useState<Pending | null>(null)
  const [song, setSong] = useState<Song | null>(null)
  const busy = useRef(false)

  // Forward the dirty flag to the main process.
  useEffect(() => {
    window.api.setDirty(projectStore.getState().dirty)
    return projectStore.subscribe((s, prev) => {
      if (s.dirty !== prev.dirty) window.api.setDirty(s.dirty)
    })
  }, [])

  // The main process intercepts the window close while the project is dirty.
  const closing = useRef(false)
  useEffect(() => {
    return window.api.onCloseRequested(() => {
      if (closing.current) return
      closing.current = true
      void confirmDiscardChanges(setError)
        .then((ok) => {
          if (ok) window.api.confirmClose()
        })
        .catch(() => setError('Échec de la fermeture'))
        .finally(() => {
          closing.current = false
        })
    })
  }, [])

  const runImport = useCallback(async (file: AudioFile): Promise<void> => {
    if (busy.current) return
    busy.current = true
    setError(null)
    setUsedFallback(false)
    setAnalyzing(true)
    try {
      const out = await importSong(file, analyzeInWorker)
      setUsedFallback(out.analysis.usedFallback)
      setPending(out)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setAnalyzing(false)
      busy.current = false
    }
  }, [])

  const handleDrop = useCallback(
    async (file: File): Promise<void> => {
      const name = baseName(file.name)
      if (!name.toLowerCase().endsWith('.wav')) {
        setError('Format audio non reconnu')
        return
      }
      await runImport({ name, bytes: new Uint8Array(await file.arrayBuffer()) })
    },
    [runImport]
  )
  useWindowDrop(useCallback((f: File) => void handleDrop(f), [handleDrop]))

  const handleImportClick = async (): Promise<void> => {
    const picked = await window.api.pickAudio()
    if (picked) await runImport({ name: baseName(picked.name), bytes: picked.bytes })
  }

  const handleOpen = async (): Promise<void> => {
    const result = await openProject(setError)
    if (result.status === 'loaded') {
      setError(null)
      setPending(null)
      setSong(null)
    } else if (result.status === 'error') {
      setError(result.message)
    }
  }

  const finishProgram = (kit: KitLevel | null): void => {
    const st = projectStore.getState()
    if (kit) st.applyKit(kit)
    st.regenerateProgram()
    setSong(null)
    setPending(null)
  }

  const handleAnswers = (answers: SongAnswers): void => {
    if (!pending) return
    const { analysis, audio } = pending
    const built: Song = {
      kind: answers.kind,
      title: answers.title,
      artist: answers.artist,
      mood: answers.mood,
      audioFileName: audio.name,
      durationSec: analysis.durationSec,
      grid: analysis.grid,
      sections: analysis.sections,
      energyPerBeat: analysis.energyPerBeat,
      kicks: analysis.kicks,
      mode: analysis.mode
    }
    const st = projectStore.getState()
    st.setSong(built, audio)
    if (st.project.fixtures.length === 0) setSong(built)
    else finishProgram(null)
  }

  const venue = useProjectStore((s) => s.project.stage.venue)

  return (
    <div style={{ width: '100vw', height: '100vh', display: 'flex', flexDirection: 'column' }}>
      <FileBar
        canSave={hasSong}
        onImport={() => void handleImportClick()}
        onOpen={() => void handleOpen()}
        onSave={() => void saveProject(setError)}
      />
      <AnalysisStatus analyzing={analyzing} usedFallback={usedFallback} error={error} />
      {pending && !song && (
        <SongQuestions
          suggestedMood={pending.analysis.suggestedMood}
          defaultTitle={stripExtension(pending.audio.name)}
          onDone={handleAnswers}
        />
      )}
      {song && <KitProposal suggested={suggestKitLevel(venue)} onChoose={finishProgram} />}
      <div style={{ flex: 55, minHeight: 0 }}>
        <StageView showCameraButtons />
      </div>
      <div style={{ flex: 45, minHeight: 0, display: 'flex' }}>
        <Timeline />
      </div>
    </div>
  )
}

export default App
