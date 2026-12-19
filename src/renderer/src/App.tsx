import { useCallback, useEffect, useRef, useState } from 'react'
import type { Song } from '@core/model/types'
import { suggestKitLevel, type KitLevel } from '@core/fixtures/kits'
import { createEmptyProject } from '@core/model/defaults'
import { newSongProjectFromRig } from '@core/project/reuseRig'
import { importSong, baseName, stripExtension, type AudioFile } from './audio/importSong'
import { analyzeInWorker } from './audio/analyzeInWorker'
import type { AnalysisResult } from '@core/analysis/analyzeSong'
import { projectStore, useProjectStore } from './store/projectStore'
import { uiStore, useUiStore } from './store/uiStore'
import { bindTabToProject } from './store/tabSync'
import { SongQuestions, type SongAnswers } from './ui/dialogs/SongQuestions'
import { KitProposal } from './ui/dialogs/KitProposal'
import { TopBar } from './ui/TopBar'
import { TAB_LABELS } from './ui/tabs/tabLabels'
import { AnalysisStatus } from './ui/AnalysisStatus'
import { useWindowDrop } from './ui/useWindowDrop'
import { confirmDiscardChanges, openProject, saveProject, saveProjectAs } from './ui/fileActions'
import { isEditableTarget, isModalOpen } from './ui/timeline/actions'
import { StageHost } from './ui/tabs/StageSlot'
import { SceneTab } from './ui/tabs/SceneTab'
import { StudioTab } from './ui/tabs/StudioTab'
import { ProgrammingTab } from './ui/tabs/ProgrammingTab'

interface Pending { analysis: AnalysisResult; audio: AudioFile }

const NEW_PROJECT_NAME = 'Sans titre'

function App(): React.JSX.Element {
  const tab = useUiStore((s) => s.activeTab)
  const venue = useProjectStore((s) => s.project.stage.venue)
  const [analyzing, setAnalyzing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [usedFallback, setUsedFallback] = useState(false)
  const [pending, setPending] = useState<Pending | null>(null)
  const [song, setSong] = useState<Song | null>(null)
  const busy = useRef(false)

  // The open tab follows the loaded project, and is recorded in it.
  useEffect(() => bindTabToProject(projectStore, uiStore), [])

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

  const handleImportClick = useCallback(async (): Promise<void> => {
    const picked = await window.api.pickAudio()
    if (picked) await runImport({ name: baseName(picked.name), bytes: picked.bytes })
  }, [runImport])

  /** Forgets the import in progress and the notices of the previous project. */
  const resetImportState = (): void => {
    setError(null)
    setUsedFallback(false)
    setPending(null)
    setSong(null)
  }

  const handleOpen = async (): Promise<void> => {
    if (busy.current) return
    const result = await openProject(setError)
    if (result.status === 'loaded') resetImportState()
    else if (result.status === 'error') setError(result.message)
  }

  const handleNew = async (): Promise<void> => {
    if (busy.current || !(await confirmDiscardChanges(setError))) return
    projectStore.getState().loadFrom(createEmptyProject(NEW_PROJECT_NAME), null, null)
    resetImportState()
  }

  const handleNewSongSameRig = async (): Promise<void> => {
    if (busy.current || !(await confirmDiscardChanges(setError))) return
    const current = projectStore.getState().project
    projectStore.getState().loadFrom(newSongProjectFromRig(current, NEW_PROJECT_NAME), null, null)
    resetImportState()
    await handleImportClick()
  }

  // File and history shortcuts (ignored while typing or while a modal is open).
  // The only handler for them: they work on every tab, with or without a song.
  const shortcuts = useRef({ handleNew, handleOpen })
  useEffect(() => {
    shortcuts.current = { handleNew, handleOpen }
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return
      if (isEditableTarget(e.target) || isModalOpen()) return
      const key = e.key.toLowerCase()
      const history = projectStore.getState()
      if (key === 'z') {
        e.preventDefault()
        if (e.shiftKey) history.redo()
        else history.undo()
      } else if (key === 'y' && !e.shiftKey) {
        e.preventDefault()
        history.redo()
      } else if (key === 's') {
        e.preventDefault()
        void (e.shiftKey ? saveProjectAs(setError) : saveProject(setError))
      } else if (key === 'o' && !e.shiftKey) {
        e.preventDefault()
        void shortcuts.current.handleOpen()
      } else if (key === 'n' && !e.shiftKey) {
        e.preventDefault()
        void shortcuts.current.handleNew()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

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

  return (
    <div className="app">
      <TopBar
        busy={analyzing}
        onNew={() => void handleNew()}
        onNewSongSameRig={() => void handleNewSongSameRig()}
        onOpen={() => void handleOpen()}
        onSave={() => void saveProject(setError)}
        onSaveAs={() => void saveProjectAs(setError)}
        onImport={() => void handleImportClick()}
      />
      {(analyzing || usedFallback || error) && (
        <div className="app-status">
          <AnalysisStatus analyzing={analyzing} usedFallback={usedFallback} error={error} />
          {!analyzing && (
            <button
              type="button"
              className="tb-btn"
              aria-label="Fermer le message"
              title="Fermer"
              onClick={() => {
                setError(null)
                setUsedFallback(false)
              }}
            >
              ×
            </button>
          )}
        </div>
      )}
      <main className="app-tab" role="tabpanel" aria-label={TAB_LABELS[tab]} data-tab={tab}>
        {tab === 'studio' ? (
          <StudioTab />
        ) : tab === 'programmation' ? (
          <ProgrammingTab />
        ) : (
          <SceneTab onImportSong={() => void handleImportClick()} />
        )}
      </main>
      {/* The single 3D view, moved into the active tab. */}
      <StageHost />
      {pending && !song && (
        <div className="app-modal">
          <SongQuestions
            suggestedMood={pending.analysis.suggestedMood}
            defaultTitle={stripExtension(pending.audio.name)}
            onDone={handleAnswers}
          />
        </div>
      )}
      {song && (
        <div className="app-modal">
          <KitProposal suggested={suggestKitLevel(venue)} onChoose={finishProgram} />
        </div>
      )}
    </div>
  )
}

export default App
