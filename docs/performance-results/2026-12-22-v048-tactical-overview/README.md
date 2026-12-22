# v0.48 tactical overview acceptance

Open the larger north-up tactical map using **Map** or **M** while the battlefield has keyboard focus. The existing sortie pause transition suspends simulation, physics, audio and input; resume using the existing **Resume flight**, M, Escape or pause control. The map overview is a temporary view of the existing authoritative map, waypoint and legend, with no new generator, combat, flight, resource or save identities.

## Implementation and bounded work

One `TacticalMap` instance and its original DOM section, canvas and legend are temporarily mounted into a native pause dialog. The original DOM slot and responsive minimap layout are restored on resume, deployment, restart, import and disposal. Input handling ignores repeated or modified shortcuts and text-field focus, uses the shared pause save/input/physics behavior, and restores battlefield focus on resume. The native dialog contains focus and presents the same current waypoint name/distance as the main HUD.

The map renderer uses logical CSS-pixel projection, capped device-pixel ratio of two, a maximum 560-pixel overview side and 64×64 terrain sampling. It resizes its visible and cached backing canvases together. A changed viewport invalidates the terrain cache immediately; unchanged effective viewports avoid rebuilding. Ordinary terrain invalidation retains the existing 500 ms throttle and the shared HUD update cadence. Overview markers have a modest readable scale increase. No second renderer, terrain residency policy or simulation changes are introduced.

Independent review found two responsive issues: restoring the logical minimap dimensions initially imposed fixed CSS width, and resizing from a taller viewport undercounted the fixed dialog chrome. Responsive minimap CSS now controls its display size, and the overview measures unclipped content height before selecting its square viewport. Both have focused regression coverage. Independent re-review approved the fixes. A final visual pass removes repetitive heading/copy, centers the map and requests one immediate redraw only after an effective viewport change, ensuring the resized canvas is populated even while flight is paused. The callback was independently reviewed.

## Browser acceptance

Real Chromium tests exercise Compact 1.20/1.10, Expanded 1.53/1.17 and Large 1.58/1.19 via their normal startup, keyboard/pointer, map and pause controls. They verify frozen tick, position, fuel and ammunition while open; held movement/fire does not leak through pause; the M shortcut ignores text inputs, ordinary settings pause and modified/repeated keydowns; resume returns focus; the map, legend and controls fit at 1280×720 and 1024×600 after resizing; the restored minimap remains contained and separate from the mission panel. They also verify waypoint agreement, save/reload and the original generator identity. The final polished candidate passed all three profile scenarios in 1.3 minutes. During live viewport emulation, an outdated automation bounding box initially reported overflow even though the visible dialog fit. The final regression uses live DOM client rectangles, confirms a nontransparent rendered canvas after resize, and checks the restored minimap. The final screenshots were inspected at both viewport sizes.

| Battlefield | 1280 × 720                             | 1024 × 600                                     |
| ----------- | -------------------------------------- | ---------------------------------------------- |
| Compact     | [Overview](compact-overview-1280.png)  | [Resized overview](compact-overview-1024.png)  |
| Expanded    | [Overview](expanded-overview-1280.png) | [Resized overview](expanded-overview-1024.png) |
| Large       | [Overview](large-overview-1280.png)    | [Resized overview](large-overview-1024.png)    |
