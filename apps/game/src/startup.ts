import './startup.css';
import { ModelLoadError } from './model-load-error';

type StartupEntry = 'sortie' | 'flight' | 'benchmark' | 'models';

const startupEntry = document.body.dataset.startupEntry as StartupEntry | undefined;

try {
  assertGraphicsSupport();
  await loadEntry(startupEntry);
  document.documentElement.dataset.startup = 'ready';
} catch (error: unknown) {
  showStartupFailure(error);
}

// Babylon can complete entry evaluation even when no WebGL context is available.
function assertGraphicsSupport(): void {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
  if (!context) throw new Error('WebGL is unavailable.');
  context.getExtension('WEBGL_lose_context')?.loseContext();
}

function loadEntry(entry: StartupEntry | undefined): Promise<unknown> {
  switch (entry) {
    case 'sortie':
      return import('./game/sortie-main');
    case 'flight':
      return import('./game/main');
    case 'models':
      return import('./model-viewer');
    case 'benchmark':
      return new URLSearchParams(location.search).get('workload') === 'generated'
        ? import('./generated-traversal-benchmark')
        : import('./main');
    default:
      return Promise.reject(new Error(`Unknown startup entry: ${String(entry)}`));
  }
}

function showStartupFailure(error: unknown): void {
  console.error('Voxel Strike failed to initialize.', error);
  document.documentElement.dataset.startup = 'failed';

  const gameSurface = document.querySelector<HTMLElement>('main');
  if (gameSurface) gameSurface.inert = true;

  const dialog = document.createElement('dialog');
  dialog.className = 'startup-failure';
  dialog.setAttribute('aria-labelledby', 'startup-failure-title');
  dialog.setAttribute('aria-describedby', 'startup-failure-message');
  dialog.innerHTML = `
    <div>
      <h1 id="startup-failure-title">Unable to start Voxel Strike</h1>
      <p id="startup-failure-message">The game engine could not initialize. Check that the local game server is running and browser graphics acceleration is available, then reload.</p>
      <button type="button">Reload</button>
    </div>
  `;
  if (error instanceof ModelLoadError) {
    dialog.querySelector('#startup-failure-message')!.textContent =
      `${error.message} Check that the game assets are available on the local server, then reload.`;
  }
  dialog.querySelector('button')?.addEventListener('click', () => location.reload());
  dialog.addEventListener('cancel', (event) => event.preventDefault());
  document.body.append(dialog);
  dialog.showModal();
  dialog.querySelector('button')?.focus();
}
