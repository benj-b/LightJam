/** Name shown for the open project: the file's base name, « Sans titre » before the first save. */
export function fileLabel(filePath: string | null): string {
  if (!filePath) return 'Sans titre'
  const parts = filePath.split(/[\\/]/)
  return parts[parts.length - 1] || 'Sans titre'
}

/** Window title: « LightJam — <file> », with « • » while there are unsaved changes. */
export function windowTitle(filePath: string | null, dirty: boolean): string {
  return `LightJam — ${fileLabel(filePath)}${dirty ? ' •' : ''}`
}
