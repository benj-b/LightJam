# Setlists, livraison 2 : plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** transitions éclairées, musiciens qui marchent, concert exporté en une vidéo.
**Architecture:** un entracte pur (instants → lumière, poses) lu par la 3D ; le runner et l'export le pilotent chacun avec leur horloge.
**Tech Stack:** l'existant, aucune dépendance ajoutée.
**Spec:** `docs/superpowers/specs/2026-12-22-setlist-transitions-design.md`

## Global Constraints
- Appli hors ligne ; textes en français, apostrophes droites, virgule décimale.
- Aucun `.show` n'est écrit. Aucun morceau protégé dans les tests.
- Sans setlist en cours, la scène et l'export d'un morceau restent identiques.

## Review Focus
- Projet ouvert : rendu identique après un export terminé, annulé, en erreur, ou une fenêtre fermée.
- Transition d'une seconde, avec changement de scène et musiciens éloignés : ni saut visible ni départ retardé.
- Chargement plus long que la transition : la lumière tient, rien ne clignote.
- Morceau illisible au milieu ou à la fin, ou son illisible : image et son restent calés.
- Batteur ou musicien à son second instrument qui change de place.

### Task 1: Lumières entre deux morceaux
**Files:** `core/setlist/{setlist,interlude,sceneChange}.ts`, `setlist/{stageInterlude,setlistRunner}.ts`, `three/{FixtureModel,SceneLights,StageScene,Crowd,MemberFigure}.tsx`, `three/pyro/PyroLayer.tsx`, `core/anim/{dance,playing,crowdMoves}.ts`, `ui/tabs/SetlistTab.tsx`
**Interfaces:** `TransitionKind = 'noir'|'tamisee'|'couleur'|'public'` ; `Interlude {kind, color, darkFrom, changed, start, walks}` ; `interludeLight(i, now, out): {dark, wait, idle}` ; `mixWaiting(state, fixture, kind, color, k)` ; `sceneChanges(a, b): boolean` ; `setInterlude(i, clock)`, `currentInterlude()`, `interludeNow()`
- [ ] Tests : fichier, instants → lumière, mélange du kit, comparaison des scènes, runner (noir, éclairé, chargement long, fin)
- [ ] Code, tests verts, commit

### Task 2: Musiciens qui marchent
**Files:** `core/setlist/walk.ts`, `three/MemberFigure.tsx`, `setlist/setlistRunner.ts`, `ui/tabs/SetlistTab.tsx`
**Interfaces:** `matchMembers(before, after)` ; `planWalks(before, beforeBeat, after, from, until): {walks: Map<Id, Walk>, jumps: boolean}` ; `walkAt(walk, now, out): {x, y, z, yaw, step, walking}`
- [ ] Tests : reconnaissance, départ et arrivée exacts, contournement, vitesse, second instrument, trop court
- [ ] Code, tests verts, commit

### Task 3: Export du concert
**Files:** `export/{renderVideo,renderConcert,encoder}.ts`, `three/ExportStage.tsx`, `export/mountExportStage.tsx`, `ui/tabs/{RenderTab,videoExport,ConcertExport,SetlistTab}.tsx`
**Interfaces:** `AudioFeed {frames(): number, read(from, count): AudioBuffer}` ; `ExportStageApi.renderAt(t, clock?)`, `ExportStageApi.settled(project): Promise<void>` ; `renderConcert(opts, deps): Promise<ConcertResult>` avec `skipped: string[]`
- [ ] Tests : durée et calage image et son, silence, morceaux passés, annulation partout, projet rendu, caméra
- [ ] Code, tests verts, commit

### Task 4: Dans l'appli
**Files:** `tests/e2e/setlist.spec.ts`
- [ ] Les quatre transitions, un musicien qui marche, une vidéo relue (durée, images, son) ; captures regardées
- [ ] Suite complète, installeur
