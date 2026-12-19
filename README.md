# Voxel Strike

An isometric tactical helicopter game in a fully destructible voxel world. The initial prototype measures the browser stack under repeated terrain destruction and a representative rigid-body physics workload.

## Development

Requirements are an existing Docker-compatible container runtime with Docker Compose and a desktop browser. The Node.js toolchain, dependencies, tests and builds run in containers.

```bash
docker compose up --build -d
```

Open [http://localhost:5173](http://localhost:5173) in your browser. The server binds to the local machine. The browser uses its graphics hardware for interactive rendering.

Run checks from the repository root:

```bash
docker compose run --rm game pnpm check
```

Other project commands:

```bash
docker compose run --rm game pnpm test
docker compose run --rm game pnpm typecheck
docker compose run --rm game pnpm build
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

The performance prototype will determine the production stack. Its test scene and workload are designed for repeatable comparison on the same hardware/browser configuration.
