# Flight, difficulty, input and audio calibration

Version 0.30 develops the flight and combat baseline from v0.29. The current generator 1.20/1.21 and rules 1.9 preserve flight, collision, ammunition, threat and difficulty parameters. Device preferences and synthesized audio presentation are local to the browser. The current calibration session uses [pinned scenarios](../../difficulty.md#desktop-calibration-session) to compare controls and encounters with identical seed and rule identities.

## Flight and combat

- The [current warehouse collision tests](../../flight-collisions.md#current-warehouse-calibration-v030) exercise ordinary cruise and low-hover clearance against the rebuilt voxel warehouse in both terrain densities. A close-wall flight-state fixture verifies swept contact, outward rebound and a contact speed above the existing damage threshold.
- The [controlled difficulty exposure](difficulty.md) measures guided SAM and machine-gun pressure in seed 67. Relaxed, Standard and Veteran retain clear differences in launch timing, hit damage and combined armor loss.

## Controller settings

The Controls disclosure in the sortie and training pause menus presents independent movement and aim deadzone settings (5–40%, default 18%) and live stick magnitudes. Calibrate each stick against its own measured resting movement and useful range. Device preferences are stored locally, separately from versioned sortie records. A disappearance of a controller used in flight pauses the simulation before additional flight ticks and exposes a visible disconnect status. Reconnection requires an explicit resume and a fresh release before held gameplay buttons can activate again. Keyboard/pointer play continues when an idle pad is unplugged. Moving the pointer off the flight canvas clears its aim selection.

The matched browser screenshots show the Controls disclosure at a compact 760 × 600 viewport, using keyboard focus and the standard software renderer. Both panels remain scrollable, with the sliders and Resume action reachable by keyboard.

- [Sortie Controls](sortie-controls.png)
- [Training Controls](training-controls.png)

## Audio

The Sound control offers an explicit start or retry gesture when browser audio is locked, and the pause settings expose a persisted preflight mute choice with the existing master volume control. MANPAD, ground SAM and air-to-air missile launches use distinct bounded synthesized cues through the existing spatial mix and voice limit.

The unit tests verify activation failure, retry and preference state. The container browser tests exercise keyboard and pointer activation, mute, pause, volume persistence, gamepad polling, disconnect and resume, and calibrated stick input. Physical stick behavior, listening preferences and ordinary-player difficulty judgments still require the intended desktop device and the player's feedback. The previous positive v0.24.1 flight-feel observation provides context for keeping the published flight settings.
