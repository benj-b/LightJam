import { useEffect, useRef, useState } from 'react'
import { blockedBy, uiStore } from '../../store/uiStore'
import { keys } from '../platform'
import { HELP, type HelpTopic } from './content'
import { helpParts, searchHelp } from './helpText'
import './help.css'

/** Beyond, the results have little to do with the question. */
const MAX_RESULTS = 8

/** « Aide »: beside the app and not over it, so that the steps stay in view while they are done. */
export function HelpPanel({ onClose }: { onClose(): void }): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [topicId, setTopicId] = useState<string | null>(null)
  const topic = HELP.flatMap((s) => s.topics).find((t) => t.id === topicId)
  const search = useRef<HTMLInputElement>(null)

  useEffect(() => {
    // During a show, Espace is the show's.
    if (blockedBy(uiStore.getState()) === null) search.current?.focus()
  }, [])

  return (
    <aside
      className="help"
      aria-label="Aide"
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        // For the help only: in the Live and Setlist tabs, Échap stops the show.
        e.stopPropagation()
        onClose()
      }}
    >
      <div className="help-head">
        <h2>Aide</h2>
        <button
          type="button"
          className="tb-btn"
          aria-label="Fermer l'aide"
          title="Fermer"
          onClick={onClose}
        >
          ×
        </button>
      </div>
      <input
        ref={search}
        type="search"
        className="help-search"
        aria-label="Chercher dans l'aide"
        placeholder="Chercher : silence, couleur, vidéo…"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setTopicId(null)
        }}
      />
      {topic ? (
        <Topic key={topic.id} topic={topic} onOpen={setTopicId} onBack={() => setTopicId(null)} />
      ) : (
        <Topics query={query} onOpen={setTopicId} />
      )}
    </aside>
  )
}

function Topics({ query, onOpen }: { query: string; onOpen(id: string): void }): React.JSX.Element {
  if (query.trim() !== '') {
    const found = searchHelp(HELP, query).slice(0, MAX_RESULTS)
    return (
      <div className="help-body">
        {found.length > 0 ? (
          <Links topics={found} onOpen={onOpen} />
        ) : (
          <p role="status">Rien trouvé. Essaie un seul mot, ou efface pour voir toute la liste.</p>
        )}
      </div>
    )
  }
  return (
    <div className="help-body">
      {HELP.map((s) => (
        <section key={s.title} aria-label={s.title}>
          <h3>{s.title}</h3>
          <Links topics={s.topics} onOpen={onOpen} />
        </section>
      ))}
    </div>
  )
}

function Links({
  topics,
  onOpen
}: {
  topics: HelpTopic[]
  onOpen(id: string): void
}): React.JSX.Element {
  return (
    <ul className="help-links">
      {topics.map((t) => (
        <li key={t.id}>
          <button type="button" onClick={() => onOpen(t.id)}>
            {t.title}
          </button>
        </li>
      ))}
    </ul>
  )
}

function Topic({
  topic,
  onOpen,
  onBack
}: {
  topic: HelpTopic
  onOpen(id: string): void
  onBack(): void
}): React.JSX.Element {
  const title = useRef<HTMLHeadingElement>(null)
  // The button that opened it is gone: go on from the title, which leaves Espace to the song.
  useEffect(() => title.current?.focus(), [])
  const all = HELP.flatMap((s) => s.topics)
  const see = (topic.see ?? []).flatMap((id) => all.find((t) => t.id === id) ?? [])
  return (
    <div className="help-body help-topic">
      <button type="button" className="tb-btn" onClick={onBack}>
        ← Retour
      </button>
      <h3 ref={title} tabIndex={-1}>
        {topic.title}
      </h3>
      {topic.intro && (
        <p>
          <Marked text={topic.intro} />
        </p>
      )}
      {topic.steps && (
        <ol>
          {topic.steps.map((s) => (
            <li key={s}>
              <Marked text={s} />
            </li>
          ))}
        </ol>
      )}
      {topic.points && (
        <ul className="help-points">
          {topic.points.map((p) => (
            <li key={p}>
              <Marked text={p} />
            </li>
          ))}
        </ul>
      )}
      {see.length > 0 && (
        <>
          <h4>Voir aussi</h4>
          <Links topics={see} onOpen={onOpen} />
        </>
      )}
    </div>
  )
}

function Marked({ text }: { text: string }): React.JSX.Element {
  return (
    <>
      {helpParts(text).map((p, i) =>
        p.kind === 'ui' ? (
          <b key={i}>{p.text}</b>
        ) : p.kind === 'key' ? (
          <kbd key={i}>{keys(p.text)}</kbd>
        ) : (
          p.text
        )
      )}
    </>
  )
}
