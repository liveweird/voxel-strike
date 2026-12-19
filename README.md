# Voxel Strike

An isometric tactical helicopter game in a fully destructible voxel world. Fly seeded desert sorties, disable air defenses, rescue or retrieve a field objective, and extract while managing fuel, armor and ammunition. Explosions edit real voxels and unsupported structures can collapse.

## Development

Requirements are an existing Docker-compatible container runtime with Docker Compose and a desktop browser. The Node.js toolchain, dependencies, tests and builds run in containers.

```bash
docker compose up --build -d
```

Open [http://localhost:5173](http://localhost:5173) in your browser. The server binds to the local machine. The browser uses its graphics hardware for interactive rendering.

## Play a sortie

- **WASD** — camera-relative flight and automatic terrain clearance.
- **Pointer** — independent aiming against terrain and ground threats. **Left click** fires the cannon, **right click** launches a rocket.
- **Space** — descend into low hover. Hold **E** while hovering steadily to collect supplies, rescue or retrieve a field objective, and extract.
- **P / Esc** — pause or resume. **R** — restart.
- Gamepad left stick moves, right stick aims, right trigger fires the cannon, left trigger launches a rocket, left bumper requests low hover, and the west face button interacts.

Enter a seed and deploy to replay a generated layout, or choose the random seed button for a fresh operation. Follow the mission waypoint and tactical map. Complete the objectives before returning to extraction. Use the [flight training range](http://localhost:5173/flight.html) to practice movement and low hover, and the [performance range](http://localhost:5173/benchmark.html) for interactive destruction and benchmark profiles.

Run checks from the repository root:

```bash
docker compose run --rm game pnpm check
```

Other project commands:

```bash
docker compose run --rm game pnpm test
docker compose run --rm game pnpm typecheck
docker compose run --rm game pnpm build
docker compose run --rm game pnpm format
docker compose run --rm game pnpm lint
docker compose run --build --rm e2e
docker compose logs -f game
docker compose down
```

The Compose development service installs dependencies from the committed lockfile into project-specific volumes. After dependency changes, recreate the lockfile with the project container:

```bash
docker compose run --rm game pnpm install
```

## Planning and architecture

- [Project design and architecture](tasks/plan.md)
- [Development milestones](tasks/todo.md)
- [Performance prototype and reproducible benchmark](docs/performance-prototype.md)
- [Persistent backlog](BACKLOG.md)
- [Changelog](CHANGELOG.md)
- [Repository and release workflow](AGENTS.md)
- [Engineering quality and CI](docs/quality.md)
- [Rendering stack decision](docs/adr/0001-browser-rendering-stack.md)
- [Simulation and contract decision](docs/adr/0002-simulation-authority-and-contracts.md)
- [Public contract package](packages/contracts/README.md)
- [Flight design](docs/gameplay/flight.md)
- [Flight simulation package](packages/simulation/README.md)
- [Authoritative voxel package](packages/voxels/README.md)
- [Seeded sortie generator](packages/generation/README.md)
- [Voxel world design](docs/adr/0003-voxel-storage-and-revisions.md)

The performance prototype's test scene and workload are designed for repeatable comparison on the same hardware/browser configuration. The larger real-GPU validation remains listed in the backlog.
