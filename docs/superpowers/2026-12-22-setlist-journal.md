# Journal des décisions — setlists, livraison 1

Branche `setlist-liste`, posée sur `camera-mes-plans`. Conception : `docs/superpowers/specs/2026-12-22-setlist-design.md` ; plan : `docs/superpowers/plans/2026-12-22-setlist.md`.

## Décisions prises (Ruling)

- Ruling: every song is compared with the first readable one, not the previous one — one odd song would otherwise flag two — cost if wrong: one line in the tab
- Ruling: moving a fixture is not flagged — the check is about type and DMX address — cost if wrong: one more RigDiff kind
- Ruling: Ctrl+S/O/N act on the setlist in its tab, project undo is off there — the project is not what one is editing — cost if wrong: one branch in App
- Ruling: UNC paths written in a setlist are only read when the user picked that share in the session — opening a foreign setlist must not contact a server — cost if wrong: "Retrouver…" once per session for a NAS
- Ruling: the songs take the place of the project without `loadFrom`, and the title bar keeps the open file's name — it is what will be saved — cost if wrong: one label
- Final: Ruling: the setlist refuses to start while a project file is being opened, saved or imported — the result would otherwise land on a song, then be lost — cost if wrong: a disabled button for as long as the file takes

## Corrigé après la relecture finale

Aucun point critique. Chaque point corrigé a son test RED→GREEN.

- Final: fixed a save finishing during the concert being forgotten (old file name back)
- Final: fixed an import or an opening chosen just before the start being lost
- Final: fixed a damaged song leaving the concert dark, and blocking the check of the next ones
- Final: fixed a damaged fixture crashing the app
- Final: fixed (minors) several files dropped at once, « Va commencer » after the last song, a setlist saved during the check staying « modifiée », « NaN:NaN », « Lancer d'ici » without a reason when it cannot start, Ctrl+S on an empty setlist

## Pas vérifié

- Final: not checked: real songs, longer to load; stutter when the list is checked while a concert starts
- Final: not checked: a real network share
- Final: not checked: several real files dropped from the Windows explorer
