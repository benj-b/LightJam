/** Name shown for the open project: the file's base name, « Sans titre » before the first save. */
export function fileLabel(filePath: string | null): string {
  if (!filePath) return 'Sans titre'
  const parts = filePath.split(/[\\/]/)
  return parts[parts.length - 1] || 'Sans titre'
}

/** The folder a file is in, by its own name: tells apart two files of the same name. */
export function folderLabel(filePath: string): string {
  return filePath.split(/[\\/]/).at(-2) ?? ''
}

/** Window title: « LightJam — <file> », with « • » while there are unsaved changes. */
export function windowTitle(filePath: string | null, dirty: boolean): string {
  return `LightJam — ${fileLabel(filePath)}${dirty ? ' •' : ''}`
}
