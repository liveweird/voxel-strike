import './model-viewer.css';
import type { FiringPreview } from './model-viewer-firing';
import {
  createModelViewer,
  VIEWER_MODELS,
  type ViewerModelId,
  type ViewerPaint,
  type ViewerView,
} from './model-viewer-scene';

const canvas = document.querySelector<HTMLCanvasElement>('#viewer-canvas')!;
const heading = document.querySelector<HTMLHeadingElement>('#viewer-model-name')!;
const feedback = document.querySelector<HTMLElement>('#viewer-feedback')!;
const status = document.querySelector<HTMLParagraphElement>('#viewer-status')!;
const error = document.querySelector<HTMLParagraphElement>('#viewer-error')!;
const retry = document.querySelector<HTMLButtonElement>('#viewer-retry')!;
const paints = document.querySelector<HTMLFieldSetElement>('#viewer-paint')!;
const hitVolumes = document.querySelector<HTMLInputElement>('#viewer-hit-volumes')!;
const muzzles = document.querySelector<HTMLInputElement>('#viewer-muzzles')!;
const firing = document.querySelector<HTMLFieldSetElement>('#viewer-firing')!;
const weapon = document.querySelector<HTMLSelectElement>('#viewer-weapon')!;
const weaponName = document.querySelector<HTMLElement>('#viewer-weapon-name')!;
const shot = document.querySelector<HTMLOutputElement>('#viewer-shot')!;
const fire = document.querySelector<HTMLButtonElement>('#viewer-fire')!;
const auto = document.querySelector<HTMLButtonElement>('#viewer-auto')!;
const autoLabel = auto.querySelector('span')!;
const camera = document.querySelector<HTMLFieldSetElement>('#viewer-camera')!;
const zoom = document.querySelector<HTMLInputElement>('#viewer-zoom')!;
const zoomValue = document.querySelector<HTMLOutputElement>('#viewer-zoom-value')!;
const picker = document.querySelector<HTMLSelectElement>('#viewer-model-select')!;
const search = document.querySelector<HTMLInputElement>('#viewer-search')!;
const noMatches = document.querySelector<HTMLParagraphElement>('#viewer-no-matches')!;
const groups = {
  aircraft: document.querySelector<HTMLElement>('#viewer-aircraft')!,
  ground: document.querySelector<HTMLElement>('#viewer-ground')!,
};
const lists = {
  aircraft: document.querySelector<HTMLUListElement>('#viewer-aircraft-list')!,
  ground: document.querySelector<HTMLUListElement>('#viewer-ground-list')!,
};
const options = {
  aircraft: document.querySelector<HTMLOptGroupElement>('#viewer-aircraft-options')!,
  ground: document.querySelector<HTMLOptGroupElement>('#viewer-ground-options')!,
};

const viewer = createModelViewer(
  canvas,
  (value) => {
    const valueText = Math.round(value).toString();
    zoom.value = valueText;
    zoomValue.value = `${valueText}%`;
  },
  showFiring,
);

const defaultModel = VIEWER_MODELS.find(({ id }) => id === 'apache')!;
const buttons = new Map<ViewerModelId, HTMLButtonElement>();
let selected = defaultModel;
let request = 0;

function showFiring(preview: FiringPreview): void {
  const { count, automatic, weapon: group } = preview;
  const total = group.muzzles.length;
  const mount =
    group.kind === 'gun'
      ? 'Barrel'
      : group.kind === 'missile' && (selected.category === 'aircraft' || selected.id === '9k37-buk')
        ? 'Rail'
        : 'Tube';
  shot.value =
    total === 1
      ? count
        ? `Shot ${count}`
        : 'Ready'
      : count
        ? `${mount} ${preview.lastIndex + 1} / ${total}`
        : `${total} ${mount.toLowerCase()}s`;
  auto.dataset.firing = String(automatic);
  autoLabel.textContent = automatic ? 'Stop' : 'Auto fire';
  fire.disabled = automatic;
}

function showWeapons(preview: FiringPreview): void {
  weapon.replaceChildren(...preview.weapons.map(({ label }, index) => new Option(label, String(index))));
  weapon.hidden = preview.weapons.length === 1;
  weaponName.hidden = !weapon.hidden;
  weaponName.textContent = preview.weapon.label;
  showFiring(preview);
  firing.disabled = false;
}

for (const model of VIEWER_MODELS) {
  const entry = document.createElement('li');
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = model.name;
  button.setAttribute('aria-pressed', 'false');
  button.addEventListener('click', () => {
    if (model.id !== selected.id) void selectModel(model);
  });
  entry.append(button);
  lists[model.category].append(entry);
  options[model.category].append(new Option(model.name, model.id));
  buttons.set(model.id, button);
}

async function selectModel(model: (typeof VIEWER_MODELS)[number]): Promise<void> {
  const currentRequest = ++request;
  selected = model;
  picker.value = model.id;
  heading.textContent = model.name;
  for (const [id, button] of buttons) button.setAttribute('aria-pressed', String(id === model.id));
  canvas.inert = true;
  camera.disabled = true;
  firing.disabled = true;
  auto.dataset.firing = 'false';
  autoLabel.textContent = 'Auto fire';
  weapon.hidden = true;
  weaponName.textContent = '';
  shot.value = '';
  feedback.hidden = false;
  status.hidden = false;
  status.textContent = `Loading ${model.name}…`;
  error.hidden = true;
  retry.hidden = true;

  try {
    if (!(await viewer.selectModel(model.id)) || currentRequest !== request) return;
    viewer.setHitVolumes(hitVolumes.checked);
    viewer.setMuzzles(muzzles.checked);
    showWeapons(viewer.preview!);
    canvas.inert = false;
    camera.disabled = false;
    feedback.hidden = true;
  } catch {
    if (currentRequest !== request) return;
    status.hidden = true;
    error.hidden = false;
    error.textContent = `Could not load ${model.name}.`;
    retry.hidden = false;
  }
}

picker.addEventListener('change', () => {
  const model = VIEWER_MODELS.find(({ id }) => id === picker.value);
  if (model && model.id !== selected.id) void selectModel(model);
});
search.addEventListener('input', () => {
  const query = search.value.trim().toLowerCase();
  const matches = { aircraft: 0, ground: 0 };
  for (const { id, name, category } of VIEWER_MODELS) {
    const visible = name.toLowerCase().includes(query) || id.includes(query);
    buttons.get(id)!.closest('li')!.hidden = !visible;
    if (visible) matches[category] += 1;
  }
  groups.aircraft.hidden = matches.aircraft === 0;
  groups.ground.hidden = matches.ground === 0;
  noMatches.hidden = matches.aircraft + matches.ground > 0;
});

paints.addEventListener('change', (event) => {
  if (event.target instanceof HTMLInputElement && event.target.checked) {
    viewer.setPaint(event.target.value as ViewerPaint);
  }
});
camera.addEventListener('click', (event) => {
  if (!(event.target instanceof HTMLButtonElement)) return;
  const view = event.target.dataset.view as ViewerView | undefined;
  if (view) viewer.setView(view);
  if (view === 'reset') viewer.preview?.reset();
});
hitVolumes.addEventListener('change', () => viewer.setHitVolumes(hitVolumes.checked));
muzzles.addEventListener('change', () => viewer.setMuzzles(muzzles.checked));
weapon.addEventListener('change', () => viewer.preview?.select(weapon.selectedIndex));
fire.addEventListener('click', () => viewer.preview?.fire());
auto.addEventListener('click', () => viewer.preview?.setAutomatic(!viewer.preview.automatic));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) viewer.preview?.setAutomatic(false);
});
zoom.addEventListener('input', () => viewer.setZoom(zoom.valueAsNumber));
retry.addEventListener('click', () => {
  heading.focus();
  void selectModel(selected);
});
window.addEventListener('pagehide', (event) => {
  if (!event.persisted) viewer.dispose();
});

search.disabled = false;
picker.disabled = false;
paints.disabled = false;
hitVolumes.disabled = false;
muzzles.disabled = false;
void selectModel(defaultModel);
