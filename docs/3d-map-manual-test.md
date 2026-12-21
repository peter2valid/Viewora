# 3D floor map: manual test script for staff

Needs `NUXT_PUBLIC_MAP3D=1` on the app and `FEATURE_MAP3D=1` on the API, and the
`map_models` migration run. Use a test tour with at least four 360° views.
Try it on a laptop and on a real Android phone over mobile data.

## Editor (tour editor, "3D Map" tab)

1. Open the tab on a tour with no model. You see a drop area that says which files work.
2. Drop a `.jpg` floor plan. It says to use the Floor Plan tab instead. Nothing uploads.
3. Drop a `.usdz` or `.fbx`. It explains how to export a `.glb` instead.
4. Rename any file to `fake.glb` and drop it. It says it isn't a real GLB.
5. Drop a real `.glb`. A preview appears, standing on the ground and centred.
   - If the model is in millimetres or centimetres, "Units" is already set right.
   - Use "Stand upright", "Turn" and "Size" and check the preview follows.
6. Press "Save model". The progress bar moves; "Cancel" stops the upload.
7. After saving, "Version 1" is live. "All changes saved" shows at the top of the side panel.
8. Click a view under "Not on the map yet", then click the model. A marker appears.
   - The next unplaced view is picked for you; Esc stops placing.
9. Drag a marker to a new spot. Ctrl+Z puts it back; Ctrl+Y moves it again.
10. Select a marker. Rename it, change its type, duplicate it, hide it, delete it.
    - "Undo" on the toast brings a deleted marker back.
11. Floors tab: "Split into 2". Hide the upper floor; the model and its markers hide.
12. Views tab: move the camera, save a view, "Make opening".
13. Turn off Wi-Fi, move a marker. It says it will save when you're back online.
    - Close the tab and reopen: it offers to restore the unsaved change.
14. Try to leave the page with unsaved changes. The browser asks first.
15. Model tab: "Replace model" with a second `.glb`. Markers keep their places.
    - "Version 1" can be switched back with "Use".
16. "Preview" shows exactly what visitors will see. Hidden markers are not shown.

## Public tour

1. Open the tour. The first 360° view appears first. The 3D map does not download yet
   (check DevTools Network: no `.glb` until you press "3D map").
2. Press "3D map". It loads with a progress bar. The marker for where you stand says "You are here".
3. Tap another marker. That 360° view opens and the map closes.
4. "Find me on map" flies to your marker. "Fit map" shows the whole building.
5. Floor chips show and hide floors.
6. Keyboard only: Tab to a marker, Enter opens it. Esc closes the map.
7. "Rooms list" lists every place on the map as plain buttons.
8. Phone: rotate portrait to landscape with the map open. Nothing breaks or scrolls sideways.
9. In Chrome DevTools, block the `.glb` request. You see "Your 360° tour still works"
   and "Try again". Unblock and press it.
10. On a tour with only a 2D floor plan: no "3D map" button, the floor plan works as before.
11. On a very old phone or with Data Saver on: a large model asks before it downloads.

## What to report

Device and browser, the step number, what you expected, what happened, and a screenshot.
