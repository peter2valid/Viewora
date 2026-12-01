# Highlights: plan (draft, still planning)

Status: planning. No code written yet. Each phase ends with 360 px and 1280 px
screenshots, then stops for a go-ahead.

## Problem

- The spotlight hint is a generic red ring: it says "something's here", not what.
- On a phone, big objects (a parking bay, a road) don't fit. Dragging to see the
  rest closes the spotlight (`shared/spotlight/runSpotlight.ts`, `moved` →
  dismiss), so it "runs away". The outline is drawn once and never follows the view.
- Spotlight objects can only be made offline with the Python studio
  (`scripts/spotlight/`). Owners can't make or edit them in the web editor.
- The panel text gets cut off on phones.

## Building blocks (all installed at 5.14.1)

| Plugin | Feature | Used today | Role in Highlights |
|---|---|---|---|
| markers | `polygon` | land plots/zones (`landMarkers.ts`), editor trace (`renderTrace`) | object and area outlines, redrawn by PSV every frame so they follow the view |
| markers | `polyline` | land roads | paths ("follow to reception") |
| markers | `imageLayer` | floor cursor, nav discs | stickers: a picture standing or lying in the scene |
| markers | `element` / `html` | all hotspots | the label tag |
| markers | `videoLayer` + `chromaKey` | no | later: video on a surface (a screen, a machine running) |
| overlays | equirectangular overlay | no | Focus mode dim layer; later "what it will look like" renders, before/after |
| visible-range | `horizontalRange` / `verticalRange` | no | keep the camera on a highlight; owner-set viewing limits; partial panoramas |

Checked in the source:
- Overlays work with our tiled tours: with `equirectangular-tiles` the plugin
  uses the tiles adapter's inner adapter (`overlays-plugin/index.module.js:200`).
  Cube overlays would need a cubemap adapter; we don't need them.
- Visible-range is not cleared on a scene change. We must reset it on every
  scene change, walk transition and guided-visit move, or it clamps those
  camera moves too.
- Visible-range with autorotate on: autorotate reverses at each edge, so the
  camera pans back and forth across the range. That gives the wide-object
  sweep without writing our own.

## The feature: Highlights

One feature. A highlight is a shape plus how it shows.

| Shape | Drawn as | Examples |
|---|---|---|
| Object | outline (`polygon`) | MRI scanner, sofa, car |
| Area | outline (`polygon`) | parking bay, plot, garden |
| Path | line on the ground (`polyline`) | route to reception, a road |
| Sticker | picture in the scene (`imageLayer`) | "Park here" sign, logo |

Display options per highlight:
- **Outline**: the shape shows; tap it for the text.
- **Tag only**: a small labelled tag (dot + name). It replaces the red ring.
- **Focus**: everything else dims, the highlight stays bright (overlay), and the
  camera is held to the highlight plus a margin (visible-range). The visitor can
  drag along a road or across a big bay but not wander off.

## Viewer

- Outlines are live PSV polygons, so they follow the view.
- Dragging folds the panel into a small label instead of closing it. ✕, a tap
  outside, Esc or a scene change close it.
- Phones: the text goes in a bottom sheet so the object keeps the top of the
  screen and nothing gets cut off.
- Wide objects:
  - With Focus on: the view is held to the object (visible-range), and
    autorotate sweeps across it once, then stops.
  - Otherwise: an arrow at the screen edge points to the part that's off screen.
- Label tag instead of the red ring.
- "Ask about this": WhatsApp with the object's name filled in.
- Guided visit: Focus switches on when the visit reaches a highlight, off after.
- Focus dim layer: built in the browser from the outline (a canvas in
  equirectangular space, the shape cut out with a soft edge, then
  `addOverlay`). 2048×1024, or 1024×512 on low-end phones. Built only when
  Focus first opens. Edges are densified along great circles, and shapes
  crossing the ±180° seam are drawn twice.
- Reduced motion: no sweep, no fade. Transitions stay under 200 ms.

## Editor

- A **Highlight** tool in the scene toolbar: choose Object, Area, Path or
  Sticker, then draw.
  - Builds on the existing trace tool.
  - Points can be dragged, a mid-point handle adds a point, and there is undo.
  - Snapping to the first point closes the shape.
- **Side panel** for the selected highlight:
  - label tag text
  - title and description lines
  - voice
  - key facts (owner-typed rows, e.g. "Capacity | 6 cars")
  - "Ask about this" on/off
  - display: outline / tag / focus
  - "Use current view": where the camera lands and its zoom
- **Phone preview**: the canvas shrinks to 360 px wide, with a warning when a
  highlight is wider than the screen ("On phones this sweeps left to right").
- **List of highlights in this scene**: drag to set the guided-visit order;
  hide or delete. `Del` deletes, `Esc` cancels a drawing.
- Studio spotlights open and edit in the same panel. The studio stays as the
  automatic way to get an outline.
- **Scene viewing limits** (visible-range, a scene setting, not a highlight):
  - The owner drags left/right/up/down limits on the preview to hide part of a
    scene: a messy corner, a neighbour's property, the tripod.
  - Partial panoramas (a wide phone photo, not a full 360) get their limits from
    the image automatically (`usePanoData`), so there are no black edges.

## Data

- Highlights are ordinary `info` hotspots with `content.kind`
  (`object` | `area` | `path` | `sticker`), plus `points`, `display` and the
  text fields. This is the pattern land plots already use.
  - No new table and no migration.
- Viewing limits go in the scene's existing settings JSON. To check during
  phase 3: whether that needs a column. If it does, ask first (CLAUDE.md:
  existing tables).
- Existing spotlight JSON files keep working.

## Phases

1. **Viewer core**: live outlines, drag folds instead of closes, phone bottom
   sheet, label tag, panel text no longer cut off. Fixes existing spotlights.
2. **Focus mode**: overlay dim and visible-range hold, for highlights and the
   existing land roads, plots and zones. Includes the autorotate sweep.
3. **Editor**: the Highlight tool for objects and areas, side panel, phone
   preview, list. Scene viewing limits.
4. **Paths and stickers** in the editor and viewer, and "Ask about this".
5. **Later**: "what it will look like" renders on a plot (partial overlay),
   before/after and day/night (overlay fade, reusing AI photo edits), video
   screens (`videoLayer`), parts walkthrough ("Part 2 of 4").

## Verdicts (worth it?)

Build: live outlines and the drag fix, label tag, "Ask about this", editor
Highlight tool, Focus mode, paths, highlight deep links, highlight analytics.
Later, after a client asks: viewing limits, plot renders, before/after, parts walkthrough.
Skip for now: stickers, video layers, 3D models, the grid.

Better way: one Highlights model replacing three systems (spotlight JSON, land
kinds, info hotspots), so there is one renderer and one editor.
Later: tap-to-outline with MobileSAM on our own worker (free, no paid AI).

Missing from the first draft:
- deep links to a highlight
- analytics per highlight
- keyboard and screen-reader list
- Swahili strings
- hide in VR/stereo
- per-scene cap and lite mode
- embeds and partner API
- the same object seen from two scenes

## Assumptions

- Highlights are on every plan (not a paid feature) unless decided otherwise.
- The editor is mainly used on a computer; drawing still works on phones.
- Work goes on `main` with normal pushes (not quote-engine work).

## Open questions

- Paid or free: should Focus or "Ask about this" be plan-gated?
- Phase order: viewer core first (recommended) or editor first?
