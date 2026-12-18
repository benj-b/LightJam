export type UnsavedChoice = 'enregistrer' | 'ignorer' | 'annuler'

/** Resolves true when the caller may continue (closing, opening another file). */
export async function askUnsaved(
  dirty: boolean,
  prompt: () => Promise<UnsavedChoice>,
  save: () => Promise<boolean>
): Promise<boolean> {
  if (!dirty) return true
  const choice = await prompt()
  if (choice === 'annuler') return false
  if (choice === 'enregistrer') return save()
  return true
}
