# 3D house model: research (2026-12-16)

Prototype: https://claude.ai/artifact/AxXBQCUzmXDiemyGeHJVc3 (private to the owner). It uses a sample house drawn in code to test the look and the controls.

## What was asked

The editor needs a 3D floor plan view. It should not look like an architect's line drawing. It should look real, like the reference renders: a cutaway house on its plot, turning on one spot. You pick a floor (ground, first, and so on) from a rail on the left, and there's a view of the whole house from outside. It must work on phones and desktops, and it must connect to Viewora's 360 tours. The owner should also be able to open a "branch" and start building: draw a room, add a floor. The owner has no drone, so they need instructions for capturing the outside.

## What others do

- **Matterport** builds its dollhouse from a 3D mesh captured with its own depth or LiDAR cameras. Floor plans are a paid add-on.
- **Kuula, CloudPano and most 360 hosts** have no dollhouse at all. They show photos and hotspots.
- **The reference images** are one-off renders that a 3D artist models by hand for each project. They look great, but they cost a lot and are static pictures, not something you can click.

**The gap:** a live, tappable, multi-floor 3D model built from ordinary 360 photos and a phone, that links straight into the tour. Nobody does that.

## Recommendation: our own model view in three.js

We already ship three 0.179.1 under Photo Sphere Viewer. The model view would be a separate, lazy-loaded view. It costs nothing on the tour page until someone opens it. It has three layers.

### A. Shape: rooms traced in the owner's own 360s

- **"Trace the room".** In each 360, tap the room's floor corners. This works the same way as the door trace we just built.
- **Floor corners.** The tripod height `h` is entered once per capture. A floor corner seen at pitch `p` (below the horizon) and yaw `y` then sits on the floor at distance `h / tan(-p)` in direction `y`. That gives the room in real metres, with no AI involved.
- **Ceiling height.** One tap on a ceiling corner gives it: `H = h + d · tan(p_ceiling)`.
- **Joining rooms.** Rooms snap together using what we already store: the scene pins on the floor plan, `north_offset`, and the traced doors. The same door, seen from both rooms, ties the two rooms together.
- **Fallback.** Draw the rooms over the uploaded plan image, scaled from one measured wall.
- **Auto-suggested corners, later.** The code for HorizonNet, LGT-Net, DOP-Net and PanoTPS-Net is open. Their good pretrained weights, though, are trained on ZInD or Matterport3D, which are licensed for non-commercial use only, so we can't ship them. The plan is to collect our own labelled rooms from "Trace the room" and train later, or to check Structured3D's terms first.

### B. Look: two finishes

- **Clean.** This is the look of the prototype and the references: wood, tile and painted walls, dark wall tops, soft sun shadows, and a garden plinth. Floor and wall finishes are sampled from the room's own photo, for example warm oak or grey tile. Furniture comes from a small built-in library, and showing it is optional.
- **Photo.** Each room's own 360 is projected onto its floor and walls from the spot where it was taken. This is the same idea as Matterport's dollhouse texture. It shows the real room, but furniture gets flattened onto the floor, so the default should be Clean, with Photo as a switch.

### C. Outside: no drone needed

- **Massing, which comes first.** Extrude the outer walls from the traced plan, add a generated roof (hipped or gabled, chosen by the owner), and place a straight-on photo of each facade on it.
- **Gaussian splat, for real realism.** The owner walks around the house filming with a phone (see the guide below).
  - [Brush](https://github.com/ArthurBrussee/brush) trains the splat. It is listed as Apache-2.0, needs no CUDA, and runs on any GPU through WebGPU.
  - [Spark](https://github.com/sparkjsdev/spark) displays it inside three.js. It is MIT-licensed, needs three r179 or later (ours is 0.179.1), and has level-of-detail streaming for phones.
  - Training needs a GPU. Our Railway CPU workers would take hours, so this needs a small GPU worker or the owner's own PC. Both licences must be confirmed from their LICENSE files before we ship.

### Building it ourselves, not embedding someone else's editor

[Pascal Editor](https://github.com/pascalorg/editor) is MIT-licensed. It models site, building, level, walls, slabs and zones, and has "stacked, exploded and solo" level views. It's the closest open-source match, but it's React, Next.js and WebGPU, and our app is Vue. We'd borrow its data model and ideas, not its code. openPlan3D and Blueprint3D Modern are simpler wall-drawing editors worth reading.

## The viewer (as prototyped)

- **One spot.** The camera orbits a fixed point. You can't pan away or tip it under the ground. Pinch or scroll zooms.
- **Floors.** A rail on the left (chips at the bottom on a phone) offers Whole house, then each floor. Floors above the one you pick lift away, and the view tilts higher so you see into the rooms.
- **Stack floors.** This pulls the levels apart, like the mall reference, so every floor shows at once. Tapping a level opens it.
- **Tap a room.** You get its real size, for example "7.0 × 5.0 m · 35.0 m²". A black dot marks where a 360 photo was taken, and Open 360 goes into that scene, facing where you tapped.
- **Draw a room ("branch").** Tap the corners. Lines snap straight to a 25 cm grid, and you close the room on the first corner. New rooms go into a draft version, and a toggle switches between "As built" and "With my changes". That lets an agent show a buyer a planned extension without touching the real plan.
- **Later.** A route line across floors (reusing the Sarit venue routing), measurements, swapping furniture, and printing.

## Capturing the outside without a drone

Use a phone, or a 360 camera on a pole.

1. **Light.** Pick a dry, bright but overcast day, or early morning or late afternoon. Harsh midday sun leaves hard shadows that get "baked in".
2. **Settings.** Film in 4K at 30 fps on the main 1× lens. Lock exposure and focus (Pro mode, or long-press to lock in the camera app). Don't zoom.
3. **Loop 1, chest height.** Stand 8–10 m from the house, facing it. Walk all the way round sideways, crab-style, keeping the house in the middle of the frame. Take about one step a second, and don't turn on the spot.
4. **Loop 2, high.** Hold the phone above your head on a painter's pole or a selfie stick (3–5 m), tilted down 30–45°. Walk the same loop. This is what shows the roof and the tops of the walls.
5. **Loop 3, close.** Walk again 4–5 m from the walls for detail: the entrance, windows and any veranda.
6. **Corners.** Go wide around corners so each corner is seen from several angles, and keep about 70–80% overlap between moments.
7. **Roof.** If you can't see it, film from an upstairs window or balcony of a neighbouring building, with permission. If the roof still isn't covered, the model uses the generated roof.
8. **Avoid.** Keep people and cars out of the shot. Expect mirror and glass reflections to look odd; that's normal. Each loop takes 1–3 minutes, so 4–8 minutes of video in all.
9. **For scale and facades.** Measure one outside wall with a tape, and take one straight-on photo of each side of the house.
10. **With a 360 camera.** Mount it on a pole at 2.5–3 m and walk loops 1 and 2. Export equirectangular video; we cut it into normal frames.

## Proposed phases

Each phase waits for a go-ahead.

1. **Model view, clean look.** Build "Trace the room", the floors and stack views, tap-a-room to open 360, and the phone layout. This needs a place to store rooms in metres, with wall heights and openings, per floor. That means a new column or table, which needs a migration and approval.
2. **Photo look.** Project each room's 360 onto its own walls and floor.
3. **Outside.** First massing, roof and facade photos; then splat upload and a training worker. The training worker needs a GPU decision.
4. **Drafts and furniture.** Saved "branches", a furniture library, and routes across floors.

## Risks

- **Phone GPUs.** Keep each model under about 150k triangles and use 1–2k textures. The prototype draws only when something changes.
- **Accuracy.** It depends on knowing the tripod height. A 5 cm error in a 1.5 m height is about 3% on room size, so the editor should offer one tape-measured wall to correct it.
- **Licences.** The layout model weights are non-commercial. The Brush and Spark licences must be checked against their LICENSE files.
- **Splat training cost.** It needs a GPU. On CPU it takes hours.

## Sources

- [Spark (sparkjsdev/spark)](https://github.com/sparkjsdev/spark), [Spark 2.0 notes](https://www.worldlabs.ai/blog/spark-2.0?hl=en-US)
- [Brush](https://github.com/ArthurBrussee/brush), [Brush on radiancefields.com](https://radiancefields.com/platforms/brush)
- [Pascal Editor](https://github.com/pascalorg/editor), [openPlan3D](https://github.com/laanlabs/openPlan3D), [Blueprint3D Modern](https://discourse.threejs.org/t/blueprint3d-modern-a-full-typescript-three-js-r181-rewrite-of-the-abandoned-blueprint3d-floor-planner/90610)
- [HorizonNet](https://www.github.com/sunset1995/HorizonNet), [PanoTPS-Net](https://arxiv.org/abs/2510.11992v1), [DOP-Net](https://arxiv.org/html/2312.16268v2)
- [ZInD licence (academic only)](https://de.github.com/zillow/zind), [Matterport3D academic licence](https://matterport.com/legal/matterport-end-user-license-agreement-academic-use-model-data)
- [Matterport vs Kuula 2026](https://www.thefuture3d.com/equipment/compare/matterport-vs-kuula/)
- Capture tips: [SketchUp splat best practices](https://help.sketchup.com/en/gaussian-splats-best-practices), [PlayCanvas: taking photos](https://developer.playcanvas.com/user-manual/gaussian-splatting/creating/taking-photos/), [Teleport drone guide](https://get.teleport.varjo.com/product-pages/drone-capture-guide)
