import * as THREE from 'https://esm.sh/three@0.181.2';
import { OrbitControls } from 'https://esm.sh/three@0.181.2/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'https://esm.sh/three@0.181.2/examples/jsm/loaders/GLTFLoader.js';

import { createAppUrlResolver } from './lib/app-urls.mjs';
import { getAllTypes, getTopStat, searchPokemon, sortPokemon, statLabels } from './lib/pokedex.mjs';
import { pokemonArtManifestToMap } from './lib/pokemon-art.mjs';
import { chooseRenderMode } from './lib/render-mode.mjs';

const typeColors = {
  Normal: '#b9b49f',
  Fire: '#ff6f3d',
  Water: '#3b8eea',
  Electric: '#f5cc32',
  Grass: '#62c466',
  Ice: '#67d4df',
  Fighting: '#d4584d',
  Poison: '#a765c9',
  Ground: '#d8aa58',
  Flying: '#8ca7ea',
  Psychic: '#f25f9d',
  Bug: '#a8bd35',
  Rock: '#bca663',
  Ghost: '#7566ad',
  Dragon: '#7657ea',
  Dark: '#6a584f',
  Steel: '#9ca9bd',
  Fairy: '#ed92c7'
};

const state = {
  pokemon: [],
  selected: null,
  filters: {
    text: '',
    type: 'All',
    generation: 'All',
    sort: 'number'
  },
  favoriteIds: new Set(JSON.parse(localStorage.getItem('favoritePokemonIds') ?? '[]')),
  availableModels: new Set(),
  pokemonArtById: new Map(),
  viewer: null,
  dataInfo: null
};

const root = document.getElementById('root');
const resolveAppUrl = createAppUrlResolver(import.meta.url);

bootstrap().catch((error) => {
  root.innerHTML = `
    <main class="error-state">
      <h1>Could not load Pokédex data</h1>
      <p>${escapeHtml(error.message)}</p>
    </main>
  `;
});

async function bootstrap() {
  const response = await fetch(resolveAppUrl('/src/data/pokemon.json'), { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`Data request failed: ${response.status} ${response.statusText}`);
  }

  const data = await response.json();
  state.pokemon = data.pokemon;
  state.dataInfo = data;
  state.availableModels = await loadModelManifest();
  state.pokemonArtById = await loadPokemonArtManifest();
  state.selected = state.pokemon.find((entry) => entry.id === 448) ?? state.pokemon[0];

  renderShell();
  bindControls();
  state.viewer = new PokedexScene(
    document.querySelector('[data-viewer]'),
    document.querySelector('[data-model-status]'),
    state.availableModels,
    state.pokemonArtById
  );
  render();
}

async function loadModelManifest() {
  try {
    const response = await fetch(resolveAppUrl('/models/manifest.json'), { cache: 'no-store' });
    if (!response.ok) {
      return new Set();
    }

    const manifest = await response.json();
    return new Set((manifest.models ?? []).map((path) => (path.startsWith('/') ? path : `/models/${path}`)));
  } catch {
    return new Set();
  }
}

async function loadPokemonArtManifest() {
  try {
    const response = await fetch(resolveAppUrl('/assets/pokemon-art/manifest.json'), { cache: 'no-store' });
    if (!response.ok) {
      return new Map();
    }

    const manifest = await response.json();
    return pokemonArtManifestToMap(manifest);
  } catch {
    return new Map();
  }
}

function renderShell() {
  root.innerHTML = `
    <div class="app-shell">
      <header class="topbar">
        <div>
          <p class="section-label">Serebii-backed local index</p>
          <h1>3D Pokédex Lab</h1>
        </div>
        <div class="topbar-actions">
          <a class="source-link" href="${state.dataInfo.source.url}" target="_blank" rel="noreferrer">Serebii source</a>
          <span class="record-count">${state.pokemon.length.toLocaleString()} records</span>
        </div>
      </header>

      <aside class="control-rail">
        <label class="search-box">
          <span>Search</span>
          <input data-search type="search" placeholder="Name, number, or slug" autocomplete="off" />
        </label>

        <div class="control-grid">
          <label>
            <span>Type</span>
            <select data-type-filter></select>
          </label>
          <label>
            <span>Generation</span>
            <select data-generation-filter>
              <option>All</option>
              ${Array.from({ length: 9 }, (_, index) => `<option value="${index + 1}">Gen ${index + 1}</option>`).join('')}
            </select>
          </label>
          <label>
            <span>Sort</span>
            <select data-sort>
              <option value="number">Dex #</option>
              <option value="name">Name</option>
              <option value="statTotal">Stat total</option>
            </select>
          </label>
        </div>

        <div class="list-meta">
          <span data-result-count></span>
          <button class="text-button" data-clear-filters type="button">Clear</button>
        </div>

        <nav class="pokemon-list" data-pokemon-list aria-label="Pokémon list"></nav>
      </aside>

      <main class="detail-stage">
        <section class="viewer-panel" aria-label="3D model viewer">
          <div class="viewer-toolbar">
            <div>
              <p class="section-label">Interactive 3D preview</p>
              <h2 data-viewer-title></h2>
            </div>
            <button class="icon-button" data-favorite type="button" aria-label="Toggle favorite"></button>
          </div>
          <div class="viewer-mount" data-viewer></div>
          <div class="viewer-footer">
            <span data-model-status></span>
            <span>Drag to rotate · Scroll to zoom</span>
          </div>
        </section>

        <section class="info-panel" data-detail></section>
      </main>
    </div>
  `;

  const typeFilter = document.querySelector('[data-type-filter]');
  typeFilter.innerHTML = `<option>All</option>${getAllTypes(state.pokemon)
    .map((type) => `<option value="${type}">${type}</option>`)
    .join('')}`;
}

function bindControls() {
  document.querySelector('[data-search]').addEventListener('input', (event) => {
    state.filters.text = event.target.value;
    renderListAndDetail();
  });

  document.querySelector('[data-type-filter]').addEventListener('change', (event) => {
    state.filters.type = event.target.value;
    renderListAndDetail();
  });

  document.querySelector('[data-generation-filter]').addEventListener('change', (event) => {
    state.filters.generation = event.target.value;
    renderListAndDetail();
  });

  document.querySelector('[data-sort]').addEventListener('change', (event) => {
    state.filters.sort = event.target.value;
    renderListAndDetail();
  });

  document.querySelector('[data-clear-filters]').addEventListener('click', () => {
    state.filters = { text: '', type: 'All', generation: 'All', sort: 'number' };
    document.querySelector('[data-search]').value = '';
    document.querySelector('[data-type-filter]').value = 'All';
    document.querySelector('[data-generation-filter]').value = 'All';
    document.querySelector('[data-sort]').value = 'number';
    renderListAndDetail();
  });

  document.querySelector('[data-favorite]').addEventListener('click', () => {
    if (!state.selected) {
      return;
    }

    if (state.favoriteIds.has(state.selected.id)) {
      state.favoriteIds.delete(state.selected.id);
    } else {
      state.favoriteIds.add(state.selected.id);
    }

    localStorage.setItem('favoritePokemonIds', JSON.stringify([...state.favoriteIds]));
    renderListAndDetail();
  });
}

function render() {
  renderListAndDetail();
}

function renderListAndDetail() {
  const filtered = sortPokemon(searchPokemon(state.pokemon, state.filters), state.filters.sort);

  if (!filtered.some((entry) => entry.id === state.selected?.id)) {
    state.selected = filtered[0] ?? state.pokemon[0];
  }

  renderList(filtered);
  renderDetail();
}

function renderList(filtered) {
  document.querySelector('[data-result-count]').textContent = `${filtered.length.toLocaleString()} shown`;

  const list = document.querySelector('[data-pokemon-list]');
  list.innerHTML = filtered
    .map((entry) => {
      const selected = entry.id === state.selected?.id;
      const favorite = state.favoriteIds.has(entry.id);
      return `
        <button class="pokemon-row${selected ? ' is-selected' : ''}" data-select-id="${entry.id}" type="button" aria-current="${selected ? 'true' : 'false'}">
          <span class="row-number">${entry.number}</span>
          <span class="row-name">${favorite ? '★ ' : ''}${escapeHtml(entry.name)}</span>
          <span class="row-types">${entry.types.map((type) => typeBadge(type)).join('')}</span>
        </button>
      `;
    })
    .join('');

  list.querySelectorAll('[data-select-id]').forEach((button) => {
    button.addEventListener('click', () => {
      state.selected = state.pokemon.find((entry) => entry.id === Number(button.dataset.selectId));
      renderListAndDetail();
    });
  });
}

function renderDetail() {
  const entry = state.selected;
  const topStat = getTopStat(entry.stats);
  const favoriteButton = document.querySelector('[data-favorite]');

  favoriteButton.textContent = state.favoriteIds.has(entry.id) ? '★' : '☆';
  favoriteButton.setAttribute('aria-pressed', String(state.favoriteIds.has(entry.id)));

  document.querySelector('[data-viewer-title]').textContent = `${entry.number} ${entry.name}`;
  document.querySelector('[data-detail]').innerHTML = `
    <div class="detail-heading">
      <div>
        <p class="section-label">National Dex entry</p>
        <h2>${escapeHtml(entry.name)}</h2>
      </div>
      <div class="type-stack">${entry.types.map((type) => typeBadge(type)).join('')}</div>
    </div>

    <dl class="facts-grid">
      <div>
        <dt>Generation</dt>
        <dd>Gen ${entry.generation}</dd>
      </div>
      <div>
        <dt>Stat Total</dt>
        <dd>${entry.statTotal}</dd>
      </div>
      <div>
        <dt>Best Stat</dt>
        <dd>${topStat.label} ${topStat.value}</dd>
      </div>
      <div>
        <dt>Local Model</dt>
        <dd>${entry.modelPath}</dd>
      </div>
    </dl>

    <section class="stat-card" aria-label="Base stats">
      <div class="panel-title">
        <h3>Base Stats</h3>
        <span>${entry.statTotal} total</span>
      </div>
      ${Object.entries(entry.stats)
        .map(([key, value]) => statBar(statLabels[key], value))
        .join('')}
    </section>

    <section class="ability-card">
      <div class="panel-title">
        <h3>Abilities</h3>
        <span>${entry.abilities.length}</span>
      </div>
      <div class="ability-list">
        ${entry.abilities.map((ability) => `<span>${escapeHtml(ability)}</span>`).join('')}
      </div>
    </section>

    <footer class="source-note">
      Facts are locally cached from <a href="${entry.sourceUrl}" target="_blank" rel="noreferrer">Serebii.net</a>.
      3D assets are loaded from local GLB files when supplied.
    </footer>
  `;

  state.viewer.showPokemon(entry);
}

function typeBadge(type) {
  return `<span class="type-badge" style="--type-color: ${typeColors[type] ?? '#9aa0aa'}">${escapeHtml(type)}</span>`;
}

function statBar(label, value) {
  const percentage = Math.min(100, Math.round((value / 180) * 100));
  return `
    <div class="stat-row">
      <span>${label}</span>
      <div class="stat-track"><div class="stat-fill" style="width: ${percentage}%"></div></div>
      <strong>${value}</strong>
    </div>
  `;
}

class PokedexScene {
  constructor(mount, statusNode, availableModels, pokemonArtById) {
    this.mount = mount;
    this.statusNode = statusNode;
    this.availableModels = availableModels;
    this.pokemonArtById = pokemonArtById;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog('#11131a', 8, 18);
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
    this.camera.position.set(0, 1.45, 5.8);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.mount.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.minDistance = 3.2;
    this.controls.maxDistance = 9;
    this.controls.target.set(0, 0.85, 0);

    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.loader = new GLTFLoader();
    this.textureLoader = new THREE.TextureLoader();
    this.activeId = null;

    this.addLights();
    this.addFloor();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.mount);
    this.resize();
    this.animate();
  }

  showPokemon(pokemon) {
    if (this.activeId === pokemon.id) {
      return;
    }

    this.activeId = pokemon.id;
    this.clearGroup();
    const renderMode = chooseRenderMode(pokemon, this.pokemonArtById, this.availableModels);

    if (renderMode.type === 'image') {
      this.renderImageBackedModel(pokemon, renderMode.art);
      return;
    }

    if (renderMode.type === 'procedural') {
      this.renderFallback(pokemon);
      return;
    }

    this.statusNode.textContent = `Loading local GLB for ${pokemon.name}`;
    this.loader.load(
      resolveAppUrl(pokemon.modelPath),
      (gltf) => {
        if (this.activeId !== pokemon.id) {
          return;
        }

        this.clearGroup();
        const model = gltf.scene;
        this.fitModel(model);
        this.group.add(model);
        this.statusNode.textContent = `Loaded local model: ${pokemon.modelPath}`;
      },
      undefined,
      () => this.renderFallback(pokemon)
    );
  }

  renderImageBackedModel(pokemon, art) {
    this.statusNode.textContent = `Loading image-backed model: ${pokemon.name}`;
    this.textureLoader.load(
      resolveAppUrl(art.localPath),
      (texture) => {
        if (this.activeId !== pokemon.id) {
          texture.dispose();
          return;
        }

        this.clearGroup();
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = Math.min(this.renderer.capabilities.getMaxAnisotropy(), 8);
        this.group.add(createImageBackedModel(pokemon, art, texture));
        this.statusNode.textContent = `Image-backed model: ${pokemon.name}`;
      },
      undefined,
      () => this.renderFallback(pokemon)
    );
  }

  renderFallback(pokemon) {
    if (this.activeId !== pokemon.id) {
      return;
    }

    this.clearGroup();
    this.group.add(createProceduralModel(pokemon));
    this.statusNode.textContent = `Procedural 3D fallback; add ${pokemon.modelPath} for a custom model`;
  }

  clearGroup() {
    while (this.group.children.length > 0) {
      const child = this.group.children.pop();
      child.traverse?.((node) => {
        node.geometry?.dispose?.();
        if (Array.isArray(node.material)) {
          node.material.forEach((material) => material.dispose?.());
        } else {
          node.material?.dispose?.();
        }
      });
    }
  }

  addLights() {
    const ambient = new THREE.HemisphereLight('#eef7ff', '#141018', 2.1);
    const key = new THREE.DirectionalLight('#ffffff', 3);
    const rim = new THREE.DirectionalLight('#7de0ff', 1.8);

    key.position.set(3, 4, 4);
    rim.position.set(-4, 2, -3);
    this.scene.add(ambient, key, rim);
  }

  addFloor() {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.75, 0.018, 12, 160),
      new THREE.MeshStandardMaterial({ color: '#5ee0c2', emissive: '#143f39', metalness: 0.35, roughness: 0.35 })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -0.72;
    this.scene.add(ring);

    const grid = new THREE.GridHelper(5.5, 18, '#41505a', '#242a31');
    grid.position.y = -0.76;
    this.scene.add(grid);
  }

  fitModel(model) {
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxAxis = Math.max(size.x, size.y, size.z) || 1;

    model.position.sub(center);
    model.scale.multiplyScalar(2.2 / maxAxis);
    model.position.y += 0.35;
  }

  resize() {
    const { width, height } = this.mount.getBoundingClientRect();
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  animate() {
    requestAnimationFrame(() => this.animate());
    this.group.rotation.y += 0.0025;
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}

function createProceduralModel(pokemon) {
  const group = new THREE.Group();
  const primary = typeColors[pokemon.types[0]] ?? '#7bd7ff';
  const secondary = typeColors[pokemon.types[1]] ?? '#f2f4f8';
  const topStat = getTopStat(pokemon.stats);
  const bodyScale = 0.78 + pokemon.statTotal / 900;

  const bodyMaterial = new THREE.MeshStandardMaterial({
    color: primary,
    metalness: pokemon.types.includes('Steel') ? 0.72 : 0.28,
    roughness: 0.35
  });
  const accentMaterial = new THREE.MeshStandardMaterial({
    color: secondary,
    emissive: secondary,
    emissiveIntensity: 0.08,
    metalness: 0.38,
    roughness: 0.3
  });
  const darkMaterial = new THREE.MeshStandardMaterial({ color: '#111820', metalness: 0.4, roughness: 0.45 });

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.55 * bodyScale, 1.15, 12, 24), bodyMaterial);
  body.position.y = 0.45;
  group.add(body);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.46, 32, 18), bodyMaterial);
  head.scale.set(1, 0.92, 1);
  head.position.y = 1.58;
  group.add(head);

  const crest = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.66, 4), accentMaterial);
  crest.position.set(0, 2.12, 0);
  crest.rotation.y = Math.PI / 4;
  group.add(crest);

  const leftArm = createLimb(-0.72, 0.72, -0.12, -0.38, primary);
  const rightArm = createLimb(0.72, 0.72, -0.12, 0.38, primary);
  const leftLeg = createLimb(-0.3, -0.38, 0, 0.16, secondary);
  const rightLeg = createLimb(0.3, -0.38, 0, -0.16, secondary);
  group.add(leftArm, rightArm, leftLeg, rightLeg);

  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 1), accentMaterial);
  core.position.set(0, 0.72, 0.49);
  group.add(core);

  const aura = new THREE.Mesh(
    new THREE.TorusKnotGeometry(0.95, 0.012, 120, 10),
    new THREE.MeshStandardMaterial({ color: secondary, emissive: secondary, emissiveIntensity: 0.45 })
  );
  aura.rotation.set(1.3, 0.2, 0.4);
  aura.position.y = 0.68;
  group.add(aura);

  const statEntries = Object.entries(pokemon.stats);
  statEntries.forEach(([key, value], index) => {
    const angle = (index / statEntries.length) * Math.PI * 2;
    const height = 0.25 + value / 160;
    const pylon = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, height, 0.08),
      key === topStat.key ? accentMaterial : darkMaterial
    );
    pylon.position.set(Math.cos(angle) * 1.38, -0.68 + height / 2, Math.sin(angle) * 1.38);
    pylon.lookAt(0, pylon.position.y, 0);
    group.add(pylon);
  });

  return group;
}

function createImageBackedModel(pokemon, art, texture) {
  const group = new THREE.Group();
  const primary = typeColors[pokemon.types[0]] ?? '#7bd7ff';
  const secondary = typeColors[pokemon.types[1]] ?? '#f2f4f8';
  const aspect = texture.image?.width && texture.image?.height ? texture.image.width / texture.image.height : 1;
  const height = art.scale ?? 2.2;
  const width = height * aspect;
  const yOffset = art.yOffset ?? 0.1;

  const frontMaterial = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    alphaTest: 0.04,
    side: THREE.DoubleSide
  });

  const backMaterial = new THREE.MeshStandardMaterial({
    color: primary,
    transparent: true,
    opacity: 0.2,
    metalness: 0.08,
    roughness: 0.55,
    side: THREE.DoubleSide
  });

  const glowMaterial = new THREE.MeshBasicMaterial({
    color: secondary,
    transparent: true,
    opacity: 0.18,
    side: THREE.DoubleSide
  });

  const front = new THREE.Mesh(new THREE.PlaneGeometry(width, height), frontMaterial);
  front.position.set(0, yOffset + height / 2 - 0.78, 0.06);
  group.add(front);

  const back = new THREE.Mesh(new THREE.PlaneGeometry(width * 1.02, height * 1.02), backMaterial);
  back.position.set(0, front.position.y, -0.08);
  back.rotation.y = Math.PI;
  group.add(back);

  const glow = new THREE.Mesh(new THREE.PlaneGeometry(width * 1.16, height * 1.16), glowMaterial);
  glow.position.set(0, front.position.y, -0.14);
  group.add(glow);

  const spine = new THREE.Mesh(
    new THREE.BoxGeometry(Math.max(0.08, width * 0.025), height * 0.9, 0.2),
    new THREE.MeshStandardMaterial({ color: '#111820', metalness: 0.35, roughness: 0.4 })
  );
  spine.position.set(0, front.position.y, -0.1);
  group.add(spine);

  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(Math.max(0.55, width * 0.36), Math.max(0.68, width * 0.46), 0.14, 72),
    new THREE.MeshStandardMaterial({ color: primary, emissive: primary, emissiveIntensity: 0.08, metalness: 0.3, roughness: 0.38 })
  );
  base.position.y = -0.78;
  group.add(base);

  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(Math.max(0.61, width * 0.44), 0.018, 10, 96),
    new THREE.MeshStandardMaterial({ color: secondary, emissive: secondary, emissiveIntensity: 0.35, metalness: 0.25, roughness: 0.34 })
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.y = -0.69;
  group.add(rim);

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(Math.max(0.7, width * 0.5), 72),
    new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.24, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -0.765;
  group.add(shadow);

  return group;
}

function createLimb(x, y, z, rotationZ, color) {
  const limb = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.13, 0.72, 8, 16),
    new THREE.MeshStandardMaterial({ color, metalness: 0.25, roughness: 0.42 })
  );
  limb.position.set(x, y, z);
  limb.rotation.z = rotationZ;
  return limb;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
