import type { Section } from '@core/model/types'
import { projectStore } from '../../store/projectStore'
import {
  othersToColor,
  sameColorLabel,
  SECTION_SWATCHES,
  sectionColor
} from '../timeline/sectionColors'
import { ColorField } from './fields'

/** Colour of a section in the timeline: that of the list, or a chosen one. */
export function SectionColor({
  section,
  sections
}: {
  section: Section
  sections: Section[]
}): React.JSX.Element {
  const st = projectStore.getState()
  const color = sectionColor(section, sections.indexOf(section))
  const others = othersToColor(sections, section)
  return (
    <>
      <ColorField
        label="Couleur dans la timeline"
        value={color}
        swatches={SECTION_SWATCHES}
        swatchesLabel="Couleurs proposées"
        onCommit={(rgb) => st.setSectionColor([section.id], rgb)}
      />
      {others.length > 0 && (
        <button
          type="button"
          className="pn-button"
          onClick={() =>
            st.setSectionColor(
              [section, ...others].map((s) => s.id),
              color
            )
          }
        >
          {sameColorLabel(section)}
        </button>
      )}
      {section.color && (
        <button
          type="button"
          className="pn-button"
          onClick={() => st.setSectionColor([section.id], null)}
        >
          Revenir à la couleur automatique
        </button>
      )}
      <p className="pn-hint">Pour te repérer : elle ne change pas l&apos;éclairage.</p>
    </>
  )
}
