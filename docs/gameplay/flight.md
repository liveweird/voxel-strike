# Flight prototype

## Player experience

The helicopter accelerates into movement, retains lateral momentum while turning or braking, and settles naturally when the pilot releases the controls. The camera follows from a stable isometric angle. Weapon aim is independent of travel direction, allowing the pilot to strafe a target while flying sideways or backing away.

The default control scheme uses camera-relative movement on WASD and pointer aiming. A standard-layout gamepad uses the left stick for movement and right stick for aim. Start toggles pause once per press, and held action buttons must be released before resuming fire or interaction. Holding the hover control slows horizontal movement and requests a lower, safe altitude for contextual interactions. Releasing it restores normal clearance. The initial prototype provides a marked pickup site where this behavior can be tested.

Camera framing is a local presentation preference shared by the training and sortie entries. Close, Standard and Wide use 0.8×, 1× and 1.25× the entry's default vertical view height of 38 or 44 world units. Select a framing from the pause menu. The orthographic angle and camera-relative movement basis stay consistent, and pointer picking uses the active projection and CSS coordinates at every render resolution. Saved commands retain their actual aim points independently of the current framing preference.

The collapsed Controls disclosure in each pause dialog lists the bindings that apply to that entry. It can be expanded from the keyboard, including at the compact desktop layout where the bottom flight hint is hidden. Resume returns focus to the flight canvas.

## Simulation rules

Use the [public flight contracts](../../packages/contracts/README.md) at the input and state boundaries. Apply one input sample during each 60 Hz simulation tick. Positions use world units, velocities use world units per second, and accelerations use world units per second squared. Heading zero is +Z, with positive rotation toward +X.

- Normalize horizontal movement magnitude above one. The requested velocity approaches the target speed using bounded acceleration. Releasing movement approaches zero using bounded braking, and changing direction preserves the previous velocity until acceleration changes it.
- A non-zero aim vector updates the desired aim heading regardless of travel direction. The aircraft heading approaches aim with a bounded angular rate. A zero aim vector retains the last aim heading.
- Flight uses the authoritative terrain surface near the helicopter's footprint. Predict upcoming terrain and request sufficient clearance. Vertical speed and acceleration are bounded. If rising terrain would violate the clearance, constrain horizontal advancement until the aircraft has reached safe altitude. Initialize the spawn above the relevant surface.
- Clamp horizontal flight to a defined mission boundary, with a collision margin. Stop velocity components when hitting a boundary.
- Hover mode brakes movement and approaches reduced clearance, with a minimum safe clearance checked against the actual surface. Rescue interaction later requires a defined pickup zone, sufficient hover stability and mission eligibility.
- Rendering interpolates snapshots across simulation ticks. Visual pitch, roll, rotor motion and camera easing are presentation effects.

## Prototype acceptance

The simulation runs headlessly with deterministic input sequences. Tests cover normalized acceleration, speed bounds, directional momentum, independent aim, angular wraparound, braking, hover clearance and rising terrain. The first browser course must support movement, aiming, low hover, pause and restart through the normal controls.

Flight configuration is calibrated through playtesting. Keep it typed and centralized so motion values can be adjusted without changing the domain rules or serialized contracts.
