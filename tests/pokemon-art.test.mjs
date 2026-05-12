import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

import {
  buildPokemonArtEntry,
  getPokemonArtBatchLabel,
  getPokemonArtLocalPath,
  getPokemonArtSourceUrl,
  getRemainingPokemonArtBatches,
  pokemonArtManifestToMap,
  validatePokemonArtManifest
} from '../src/lib/pokemon-art.mjs';
import { chooseRenderMode } from '../src/lib/render-mode.mjs';

const expectedNames = [
  'Bulbasaur',
  'Ivysaur',
  'Venusaur',
  'Charmander',
  'Charmeleon',
  'Charizard',
  'Squirtle',
  'Wartortle',
  'Blastoise',
  'Caterpie'
];

test('pokemon art helpers generate Serebii source URLs and local paths', () => {
  assert.equal(getPokemonArtSourceUrl(11), 'https://www.serebii.net/pokemon/art/011.png');
  assert.equal(getPokemonArtLocalPath(11), '/assets/pokemon-art/0011.png');

  assert.equal(getPokemonArtSourceUrl(151), 'https://www.serebii.net/pokemon/art/151.png');
  assert.equal(getPokemonArtLocalPath(151), '/assets/pokemon-art/0151.png');

  assert.equal(getPokemonArtSourceUrl(1000), 'https://www.serebii.net/pokemon/art/1000.png');
  assert.equal(getPokemonArtLocalPath(1000), '/assets/pokemon-art/1000.png');

  assert.equal(getPokemonArtSourceUrl(1025), 'https://www.serebii.net/pokemon/art/1025.png');
  assert.equal(getPokemonArtLocalPath(1025), '/assets/pokemon-art/1025.png');
});

test('remaining pokemon art batches cover 0011-0020 through 1021-1025', () => {
  const batches = getRemainingPokemonArtBatches();

  assert.equal(batches.length, 102);
  assert.deepEqual(batches[0], { start: 11, end: 20, label: '0011-0020' });
  assert.deepEqual(batches[1], { start: 21, end: 30, label: '0021-0030' });
  assert.deepEqual(batches.at(-1), { start: 1021, end: 1025, label: '1021-1025' });
  assert.equal(getPokemonArtBatchLabel(1, 10), '0001-0010');
});

test('buildPokemonArtEntry keeps first ten compatible with generated entries', () => {
  const entries = expectedNames.map((name, index) => buildPokemonArtEntry({ id: index + 1, name }));

  entries.forEach((entry, index) => {
    const id = index + 1;
    const sourcePadded = String(id).padStart(3, '0');
    const localPadded = String(id).padStart(4, '0');

    assert.equal(entry.id, id);
    assert.equal(entry.name, expectedNames[index]);
    assert.equal(entry.sourceUrl, `https://www.serebii.net/pokemon/art/${sourcePadded}.png`);
    assert.equal(entry.localPath, `/assets/pokemon-art/${localPadded}.png`);
    assert.equal(typeof entry.scale, 'number');
    assert.equal(typeof entry.yOffset, 'number');
  });
});

test('image-backed art wins render priority for manifest entries', () => {
  const pokemon = { id: 11, name: 'Metapod', modelPath: '/models/0011.glb' };
  const manifest = {
    files: [buildPokemonArtEntry({ id: 11, name: 'Metapod' })]
  };
  const artById = pokemonArtManifestToMap(manifest);
  const availableModels = new Set(['/models/0001.glb']);

  assert.deepEqual(chooseRenderMode(pokemon, artById, availableModels), {
    type: 'image',
    art: buildPokemonArtEntry({ id: 11, name: 'Metapod' })
  });
});

test('non-art entries still use GLB or procedural fallback', () => {
  const artById = new Map();

  assert.deepEqual(
    chooseRenderMode({ id: 11, name: 'Metapod', modelPath: '/models/0011.glb' }, artById, new Set(['/models/0011.glb'])),
    { type: 'glb' }
  );
  assert.deepEqual(
    chooseRenderMode({ id: 12, name: 'Butterfree', modelPath: '/models/0012.glb' }, artById, new Set()),
    { type: 'procedural' }
  );
});

test('downloaded artwork manifest points to valid local PNG files', async () => {
  const manifest = JSON.parse(await readFile(new URL('../assets/pokemon-art/manifest.json', import.meta.url), 'utf8'));

  assert.equal(manifest.source.baseUrl, 'https://www.serebii.net/pokemon/art/');
  assert.ok(manifest.files.length >= 10);

  const artById = pokemonArtManifestToMap(manifest);
  assert.equal(artById.get(1).name, 'Bulbasaur');
  assert.equal(artById.get(10).name, 'Caterpie');

  await validatePokemonArtManifest(manifest, {
    readBytes: (localPath) => readFile(new URL(`..${localPath}`, import.meta.url))
  });
});

test('manifest validation catches missing files and invalid PNGs', async () => {
  const validManifest = {
    files: [{ ...buildPokemonArtEntry({ id: 11, name: 'Metapod' }), bytes: 8 }]
  };

  await validatePokemonArtManifest(validManifest, {
    minBytes: 8,
    readBytes: async () => Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  });

  await assert.rejects(
    validatePokemonArtManifest(validManifest, {
      minBytes: 8,
      readBytes: async () => Uint8Array.from([0x89, 0x50, 0x00, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    }),
    /Invalid PNG signature/
  );

  await assert.rejects(
    validatePokemonArtManifest(validManifest, {
      minBytes: 8,
      readBytes: async () => {
        throw new Error('ENOENT');
      }
    }),
    /Missing artwork file/
  );
});
