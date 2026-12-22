# LightJam sur Mac : plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** un installateur Mac testé, dans une release.
**Architecture:** les différences de système tiennent dans `ui/platform.ts` (interface) et `main/macMenu.ts` (menu) ; le reste du code ne connaît pas le Mac.
**Tech Stack:** l'existant ; electron-builder (`pkg`, universel, signature ad hoc), GitHub Actions.
**Spec:** `docs/superpowers/specs/2026-12-22-version-mac-design.md`

## Global Constraints
- La version Windows ne change pas. Textes en français, apostrophes droites.
- Rien n'est publié par le service de fabrication : il rend un fichier, la release se fait à la main.

## Review Focus
- ⌘Q et ⌘W avec des modifications non enregistrées, ou pendant un export.
- ⌘C, ⌘V, ⌘Z dans un champ de texte, puis dans la timeline : jamais les deux à la fois.
- Une setlist écrite sous Windows (sous-dossiers, accents) ouverte sur Mac, et l'inverse.
- Ctrl+clic partout où un clic sélectionne ou déplace.
- L'appli installée se lance vraiment, sur puce Apple et sur Intel.

### Task 1: Adapter l'appli
**Files:** `src/renderer/src/ui/platform.ts`, `src/main/{macMenu,setlistFiles,index}.ts`, `TopBar.tsx`, `Timeline.tsx`, `TempoLane.tsx`, `SectionsLane.tsx`, `MidiTest.tsx`, `midiMonitor.ts`
**Interfaces:** `isMac(): boolean` ; `keys(text: string): string` (« Ctrl+Maj+S » → « ⇧⌘S ») ; `systemName(): string` ; `rightClickOnMac(win): () => void` ; `macMenu(name): MenuItemConstructorOptions[]`
- [x] Tests : libellés, Ctrl+clic, menu, chemins des setlists
- [x] Code, tests verts, commit

### Task 2: Fabriquer et tester
**Files:** `electron-builder.yml`, `build/entitlements.mac.plist`, `.github/workflows/mac.yml`, `tests/e2e/*.spec.ts`, `tests/e2e/helpers.ts`
**Interfaces:** `launchApp(args?)` : lance `out/`, ou l'appli de `LIGHTJAM_APP`
- [ ] Installateur fabriqué, installé et testé sur les deux sortes de Mac ; captures regardées
- [ ] Release avec son mode d'emploi
