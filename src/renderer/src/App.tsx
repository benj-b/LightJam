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
import { Library, type LibraryTab } from './ui/panels/Library'
import { Inspector } from './ui/panels/Inspector'
import { PlanView } from './ui/panels/PlanView'
import { StepRail } from './ui/panels/StepRail'

interface Pending { analysis: AnalysisResult; audio: AudioFile }

const SIDE_COLUMN: React.CSSProperties = {
  width: 260,
  flex: 'none',
  minHeight: 0,
  display: 'flex',
  flexDirection: 'column',
  background: '#15161a',
  borderRight: '1px solid #2e323b'
}

const VIEW_TOGGLE: React.CSSProperties = {
  position: 'absolute',
  left: 8,
  bottom: 8,
  display: 'flex',
  gap: 2
}

const toggleButton = (active: boolean): React.CSSProperties => ({
  padding: '4px 10px',
  fontSize: 13,
  borderRadius: 4,
  border: '1px solid rgba(255,255,255,0.18)',
  background: active ? 'rgba(76,201,255,0.28)' : 'rgba(10,12,18,0.7)',
  color: '#e8ecf2',
  cursor: 'pointer'
})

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
  const [libraryTab, setLibraryTab] = useState<LibraryTab>('lieu')
  const [centre, setCentre] = useState<'3d' | 'plan'>('3d')
  const timelineRef = useRef<HTMLDivElement>(null)
  const showTimeline = (): void => {
    timelineRef.current?.scrollIntoView({ block: 'nearest' })
    timelineRef.current?.focus()
  }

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
      {/* Temporary layout until the tabs and top bar (Task 15). */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        <aside style={SIDE_COLUMN}>
          <StepRail
            onOpenLibrary={setLibraryTab}
            onImportSong={() => void handleImportClick()}
            onShowProgram={showTimeline}
          />
          <Library tab={libraryTab} onTabChange={setLibraryTab} />
        </aside>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <div style={{ flex: 55, minHeight: 0, position: 'relative', display: 'flex' }}>
            {centre === '3d' ? <StageView showCameraButtons /> : <PlanView />}
            <div role="group" aria-label="Vue" style={VIEW_TOGGLE}>
              <button
                type="button"
                aria-pressed={centre === '3d'}
                style={toggleButton(centre === '3d')}
                onClick={() => setCentre('3d')}
              >
                3D
              </button>
              <button
                type="button"
                aria-pressed={centre === 'plan'}
                style={toggleButton(centre === 'plan')}
                onClick={() => setCentre('plan')}
              >
                Plan
              </button>
            </div>
          </div>
          <div ref={timelineRef} tabIndex={-1} style={{ flex: 45, minHeight: 0, display: 'flex', outline: 'none' }}>
            <Timeline />
          </div>
        </div>
        <aside style={{ ...SIDE_COLUMN, width: 290, borderRight: 'none', borderLeft: '1px solid #2e323b' }}>
          <Inspector />
        </aside>
      </div>
    </div>
  )
}

export default App
