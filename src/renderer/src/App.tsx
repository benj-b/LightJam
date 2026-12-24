import { useCallback, useEffect, useRef, useState } from 'react'
import type { Song } from '@core/model/types'
import { suggestKitLevel, type KitLevel } from '@core/fixtures/kits'
import { suggestedMainColor } from '@core/autoprog/genres'
import { createEmptyProject } from '@core/model/defaults'
import { newSongProjectFromRig } from '@core/project/reuseRig'
import { snapBeat } from '@core/time/beatGrid'
import {
  importSong,
  baseName,
  stripExtension,
  type AudioFile,
  type ImportedSong
} from './audio/importSong'
import { decodedMono, isAudioFileName, AUDIO_DECODE_ERROR } from './audio/decode'
import { analyzeInWorker } from './audio/analyzeInWorker'
import { tempoChoices } from '@core/analysis/tempo'
import { sameTrim } from '@core/analysis/trim'
import { projectStore, useProjectStore, type AudioData } from './store/projectStore'
import { blockedBy, duringFileWork, exportOver, uiStore, useUiStore } from './store/uiStore'
import { setlistStore } from './store/setlistStore'
import { bindTabToProject } from './store/tabSync'
import { bindWorkingCopy } from './store/workingCopy'
import { bindSystemClipboard, whenClipboardReady } from './store/systemClipboard'
import { addSongs, confirmDiscardSetlist, newSetlist, openSetlist, saveSetlist } from './setlist/setlistActions'
import { getSetlistRunner } from './setlist/setlistRunner'
import { SongQuestions, type SongAnswers } from './ui/dialogs/SongQuestions'
import { ResumeWork } from './ui/dialogs/ResumeWork'
import { KitProposal } from './ui/dialogs/KitProposal'
import { TopBar } from './ui/TopBar'
import { HelpPanel } from './ui/help/HelpPanel'
import { windowTitle } from './ui/windowTitle'
import { TAB_LABELS } from './ui/tabs/tabLabels'
import { AnalysisStatus } from './ui/AnalysisStatus'
import { useWindowDrop } from './ui/useWindowDrop'
import {
  confirmDiscardChanges,
  openAskedProject,
  openDroppedProject,
  openProject,
  openRecentProject,
  resumeWork,
  saveProject,
  saveProjectAs,
  type OpenResult
} from './ui/fileActions'
import { isEditableTarget, isModalOpen } from './ui/timeline/actions'
import { copySelection, duplicateSelection, pasteClipboard } from './ui/timeline/clipboard'
import { ConfirmDialog } from './ui/panels/fields'
import { StageHost } from './ui/tabs/StageSlot'
import { SceneTab } from './ui/tabs/SceneTab'
import { StudioTab } from './ui/tabs/StudioTab'
import { ProgrammingTab } from './ui/tabs/ProgrammingTab'
import { LiveTab } from './ui/tabs/LiveTab'
import { SetlistTab } from './ui/tabs/SetlistTab'
import { RenderTab } from './ui/tabs/RenderTab'

/** The answered song, waiting for the kit choice (stage without fixtures). */
interface PendingSong { song: Song; audio: AudioData }

const NEW_PROJECT_NAME = 'Sans titre'

function App(): React.JSX.Element {
  const tab = useUiStore((s) => s.activeTab)
  const venue = useProjectStore((s) => s.project.stage.venue)
  const [analyzing, setAnalyzing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const notice = useUiStore((s) => s.notice)
  const [usedFallback, setUsedFallback] = useState(false)
  const [pending, setPending] = useState<ImportedSong | null>(null)
  /** The import being answered: null once cancelled, even while its beats are followed again. */
  const answering = useRef<ImportedSong | null>(null)
  useEffect(() => {
    answering.current = pending
  }, [pending])
  const [song, setSong] = useState<PendingSong | null>(null)
  /** Resolves the « Remplacer le morceau actuel ? » question while it is shown. */
  const [replaceAsk, setReplaceAsk] = useState<((ok: boolean) => void) | null>(null)
  /** Work left unsaved by a LightJam that stopped, offered at the start. */
  const [leftWork, setLeftWork] = useState<Awaited<ReturnType<LightJamApi['findCopy']>>>(null)
  const busy = useRef(false)
  const [helpOpen, setHelpOpen] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'F1' || e.repeat || isModalOpen()) return
      e.preventDefault()
      setHelpOpen((o) => !o)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // The open tab follows the loaded project, and is recorded in it.
  useEffect(() => bindTabToProject(projectStore, uiStore), [])
  useEffect(() => bindSystemClipboard(uiStore, window.api, window), [])
  useEffect(() => bindWorkingCopy(projectStore, uiStore, window.api), [])
  const lookForWork = useCallback((): void => {
    window.api.findCopy().then(setLeftWork, () => setLeftWork(null))
  }, [])

  // Forward the dirty flag to the main process: the project's or the setlist's.
  useEffect(() => {
    const dirty = (): boolean => projectStore.getState().dirty || setlistStore.getState().dirty
    let sent = dirty()
    window.api.setDirty(sent)
    const send = (): void => {
      if (dirty() === sent) return
      sent = !sent
      window.api.setDirty(sent)
    }
    const offs = [projectStore.subscribe(send), setlistStore.subscribe(send)]
    return () => offs.forEach((off) => off())
  }, [])

  // The setlist waits: an imported song would take the place of one of its own.
  const importing = analyzing || pending !== null || song !== null
  useEffect(() => (importing ? uiStore.getState().beginFileWork() : undefined), [importing])

  // Forward the export flag to the main process (it keeps the computer awake, and closing the
  // window asks first).
  useEffect(() => {
    window.api.setExporting(uiStore.getState().exporting)
    return uiStore.subscribe((s, prev) => {
      if (s.exporting !== prev.exporting) window.api.setExporting(s.exporting)
    })
  }, [])

  // Window title: the file name, marked while dirty (Electron shows `document.title`).
  useEffect(() => {
    const show = (s: { filePath: string | null; dirty: boolean }): void => {
      document.title = windowTitle(s.filePath, s.dirty)
    }
    show(projectStore.getState())
    return projectStore.subscribe((s, prev) => {
      if (s.filePath !== prev.filePath || s.dirty !== prev.dirty) show(s)
    })
  }, [])

  // The main process intercepts the window close while the project or the setlist is dirty.
  const closing = useRef(false)
  useEffect(() => {
    return window.api.onCloseRequested(() => {
      if (closing.current) return
      closing.current = true
      // The open project comes back before it is asked about, or saved.
      if (uiStore.getState().setlist) getSetlistRunner().stop()
      // An export that is being cancelled gives it back too.
      void exportOver()
        .then(() => confirmDiscardChanges(setError))
        .then((ok) => ok && confirmDiscardSetlist(setError))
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

  /**
   * Before an import replaces the current song, asks once: the unsaved-changes prompt when
   * the project is dirty, else « Remplacer le morceau actuel ? ». True when the import may go on.
   */
  const confirmReplaceSong = useCallback(async (): Promise<boolean> => {
    const st = projectStore.getState()
    if (!st.project.song) return true
    if (st.dirty) return confirmDiscardChanges(setError)
    return new Promise<boolean>((resolve) => setReplaceAsk(() => resolve))
  }, [])

  /** Forgets the import in progress and the notices of the previous project. */
  const resetImportState = useCallback((): void => {
    setError(null)
    setUsedFallback(false)
    setPending(null)
    setSong(null)
  }, [])

  const showOpenResult = useCallback(
    (result: OpenResult): void => {
      if (result.status === 'loaded') resetImportState()
      else if (result.status === 'error') setError(result.message)
    },
    [resetImportState]
  )

  // A .show file the user double-clicked: at the start, then (Mac) while LightJam runs.
  useEffect(() => {
    void openAskedProject(setError).then(showOpenResult).finally(lookForWork)
    return window.api.onShowAsked(() => {
      if (busy.current || isModalOpen() || blockedBy(uiStore.getState()))
        setError("Termine d'abord ce qui est en cours, puis rouvre le fichier")
      else void openAskedProject(setError).then(showOpenResult)
    })
  }, [showOpenResult, lookForWork])

  const handleDrop = useCallback(
    async (files: File[]): Promise<void> => {
      if (busy.current || isModalOpen() || blockedBy(uiStore.getState())) return
      if (uiStore.getState().activeTab === 'setlist') {
        const shows = files.filter((f) => f.name.toLowerCase().endsWith('.show'))
        if (shows.length > 0) {
          const read = await Promise.all(
            shows.map((f) => window.api.openDroppedShow(f).catch(() => null))
          )
          if (read.includes(null)) setError('Impossible de lire un des fichiers')
          await addSongs(read.flatMap((f) => (f ? [f.path] : [])))
          return
        }
      }
      const [file] = files
      const name = baseName(file.name).toLowerCase()
      if (name.endsWith('.show')) {
        showOpenResult(await openDroppedProject(file, setError))
        return
      }
      if (!isAudioFileName(name)) {
        setError(AUDIO_DECODE_ERROR)
        return
      }
      if (!(await confirmReplaceSong())) return
      let bytes: Uint8Array
      try {
        bytes = new Uint8Array(await file.arrayBuffer())
      } catch {
        setError('Impossible de lire le fichier audio')
        return
      }
      await runImport({ name: baseName(file.name), bytes })
    },
    [runImport, confirmReplaceSong, showOpenResult]
  )
  useWindowDrop(
    useCallback((files: File[]) => void duringFileWork(() => handleDrop(files)), [handleDrop])
  )

  const pickAndImport = useCallback(async (): Promise<void> => {
    if (busy.current || !(await confirmReplaceSong())) return
    let picked: { name: string; bytes: Uint8Array } | null
    try {
      picked = await window.api.pickAudio()
    } catch {
      setError('Impossible de lire le fichier audio')
      return
    }
    if (picked) await runImport({ name: baseName(picked.name), bytes: picked.bytes })
  }, [runImport, confirmReplaceSong])
  const handleImportClick = useCallback(() => duringFileWork(pickAndImport), [pickAndImport])

  const handleOpen = async (): Promise<void> => {
    if (busy.current) return
    showOpenResult(await openProject(setError))
  }

  const handleOpenRecent = async (path: string): Promise<void> => {
    if (busy.current) return
    showOpenResult(await openRecentProject(path, setError))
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

  // File, history and timeline clipboard shortcuts (ignored while typing, while a modal is open and
  // during a video export).
  // The only handler for them: they work on every tab, with or without a song.
  const shortcuts = useRef({ handleNew, handleOpen })
  useEffect(() => {
    shortcuts.current = { handleNew, handleOpen }
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return
      if (isEditableTarget(e.target) || isModalOpen() || blockedBy(uiStore.getState())) return
      const key = e.key.toLowerCase()
      if (uiStore.getState().activeTab === 'setlist') {
        // The project is not what is being edited here: neither saved, nor undone.
        if (key === 's') void saveSetlist(e.shiftKey, setError)
        else if (key === 'o' && !e.shiftKey) void openSetlist(setError)
        else if (key === 'n' && !e.shiftKey) void newSetlist(setError)
        else return
        e.preventDefault()
        return
      }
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
        void duringFileWork(shortcuts.current.handleNew)
      } else if (key === 'c' && !e.shiftKey) {
        if (copySelection(projectStore, uiStore)) e.preventDefault()
      } else if (key === 'v' && !e.shiftKey) {
        // At the snapped playhead (the playhead itself without a song).
        const { playheadBeat, snap } = uiStore.getState()
        const grid = history.project.song?.grid
        const at = grid ? snapBeat(grid, playheadBeat, snap) : playheadBeat
        if (uiStore.getState().timelineClipboard) e.preventDefault()
        whenClipboardReady(() => pasteClipboard(projectStore, uiStore, at))
      } else if (key === 'd' && !e.shiftKey) {
        if (duplicateSelection(projectStore, uiStore)) e.preventDefault()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  /**
   * Commits an import as one undo step. Over an existing song it starts a new project with
   * the same rig, like « Nouveau morceau avec la même scène… » (no file path, new history).
   */
  const commitSong = ({ song: built, audio }: PendingSong, kit: KitLevel | null): void => {
    const current = projectStore.getState().project
    if (current.song) {
      projectStore.getState().loadFrom(newSongProjectFromRig(current, NEW_PROJECT_NAME), null, null)
    }
    projectStore.getState().batch(() => {
      const st = projectStore.getState()
      st.setSong(built, audio)
      if (kit) st.applyKit(kit)
      st.regenerateProgram()
    })
    setSong(null)
    setPending(null)
  }

  const handleAnswers = async (answers: SongAnswers): Promise<void> => {
    if (!pending) return
    const { name, bytes, trim } = pending.audio
    const recut = !sameTrim(answers.trim, trim ?? null)
    const audio = recut
      ? { name, bytes, ...(answers.trim ? { trim: answers.trim } : {}) }
      : pending.audio
    let analysis = recut
      ? undefined
      : [pending.analysis, pending.found].find((a) => a?.bpm === answers.bpm)
    if (!analysis) {
      // Without a tempo found there was none to choose: it is looked for again.
      const opts = pending.analysis.usedFallback ? undefined : { forcedBpm: answers.bpm }
      analysis = await analyzeInWorker(await decodedMono(audio), opts)
      if (answering.current !== pending) return
      setUsedFallback(analysis.usedFallback)
    }
    const [mood, ...moreMoods] = answers.moods
    const built: Song = {
      kind: answers.kind,
      title: answers.title,
      artist: answers.artist,
      mood,
      ...(moreMoods.length > 0 ? { moreMoods } : {}),
      audioFileName: audio.name,
      durationSec: analysis.durationSec,
      grid: analysis.grid,
      sections: analysis.sections,
      energyPerBeat: analysis.energyPerBeat,
      kicks: analysis.kicks,
      mode: analysis.mode,
      genre: answers.genre,
      mainColor: answers.mainColor ?? suggestedMainColor(answers.genre, mood),
      mainColorCustom: answers.mainColor !== null,
      programSeed: Math.floor(Math.random() * 2 ** 31),
      baseBpm: analysis.baseBpm
    }
    const answered: PendingSong = { song: built, audio }
    // Without fixtures the kit is proposed first: nothing is committed until it is chosen.
    if (projectStore.getState().project.fixtures.length === 0) setSong(answered)
    else commitSong(answered, null)
  }

  return (
    <div className="app">
      <TopBar
        busy={analyzing}
        helpOpen={helpOpen}
        onHelp={() => setHelpOpen((o) => !o)}
        onNew={() => void duringFileWork(handleNew)}
        onNewSongSameRig={() => void duringFileWork(handleNewSongSameRig)}
        onOpen={() => void handleOpen()}
        onOpenRecent={(path) => void handleOpenRecent(path)}
        onSave={() => void saveProject(setError)}
        onSaveAs={() => void saveProjectAs(setError)}
        onImport={() => void handleImportClick()}
      />
      {(analyzing || usedFallback || error || notice) && (
        <div className="app-status">
          <AnalysisStatus analyzing={analyzing} usedFallback={usedFallback} error={error} notice={notice} />
          {!analyzing && (
            <button
              type="button"
              className="tb-btn"
              aria-label="Fermer le message"
              title="Fermer"
              onClick={() => {
                setError(null)
                setUsedFallback(false)
                uiStore.getState().setNotice(null)
              }}
            >
              ×
            </button>
          )}
        </div>
      )}
      <div className="app-row">
        <main className="app-tab" role="tabpanel" aria-label={TAB_LABELS[tab]} data-tab={tab}>
          {tab === 'studio' ? (
            <StudioTab />
          ) : tab === 'programmation' ? (
            <ProgrammingTab />
          ) : tab === 'rendu' ? (
            <RenderTab />
          ) : tab === 'setlist' ? (
            <SetlistTab />
          ) : tab === 'live' ? (
            <LiveTab />
          ) : (
            <SceneTab onImportSong={() => void handleImportClick()} />
          )}
        </main>
        {helpOpen && <HelpPanel onClose={() => setHelpOpen(false)} />}
      </div>
      {/* The single 3D view, moved into the active tab. */}
      <StageHost />
      {pending && !song && (
        <div className="app-modal">
          <SongQuestions
            suggestedMood={pending.analysis.suggestedMood}
            defaultTitle={stripExtension(pending.audio.name)}
            audio={pending.audio}
            sound={pending.sound}
            bpm={pending.analysis.bpm}
            tempos={
              pending.analysis.usedFallback
                ? []
                : tempoChoices((pending.found ?? pending.analysis).bpm)
            }
            onDone={handleAnswers}
            onCancel={() => setPending(null)}
          />
        </div>
      )}
      {song && (
        <div className="app-modal">
          <KitProposal suggested={suggestKitLevel(venue)} onChoose={(kit) => commitSong(song, kit)} />
        </div>
      )}
      {leftWork && (
        <ResumeWork
          name={leftWork.name}
          savedAt={leftWork.savedAt}
          onResume={() => {
            setLeftWork(null)
            void resumeWork(leftWork.id).then(showOpenResult)
          }}
          onLater={() => setLeftWork(null)}
          onForget={() => {
            setLeftWork(null)
            void window.api.forgetCopy(leftWork.id).then(lookForWork, () => {})
          }}
        />
      )}
      {replaceAsk && (
        <ConfirmDialog
          message="Remplacer le morceau actuel ?"
          confirmLabel="Remplacer"
          onCancel={() => {
            setReplaceAsk(null)
            replaceAsk(false)
          }}
          onConfirm={() => {
            setReplaceAsk(null)
            replaceAsk(true)
          }}
        />
      )}
    </div>
  )
}

export default App
