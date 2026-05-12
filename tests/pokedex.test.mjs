import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

import { parseNationalDexTable } from '../src/lib/serebii-parser.mjs';
import { getGeneration, getTopStat, searchPokemon } from '../src/lib/pokedex.mjs';

test('parseNationalDexTable normalizes Serebii table rows', async () => {
  const html = await readFile(new URL('./fixtures/serebii-national-sample.html', import.meta.url), 'utf8');
  const entries = parseNationalDexTable(html);

  assert.equal(entries.length, 2);
  assert.deepEqual(entries[1], {
    id: 448,
    number: '#0448',
    slug: 'lucario',
    name: 'Lucario',
    generation: 4,
    types: ['Fighting', 'Steel'],
    abilities: ['Steadfast', 'Inner Focus', 'Justified'],
    stats: {
      hp: 70,
      attack: 110,
      defense: 70,
      specialAttack: 115,
      specialDefense: 70,
      speed: 90
    },
    statTotal: 525,
    iconUrl: 'https://www.serebii.net/pokedex-sv/icon/new/448.png',
    modelPath: '/models/0448.glb',
    sourceUrl: 'https://www.serebii.net/pokemon/lucario'
  });
});

test('searchPokemon filters by text, type, and generation', () => {
  const pokemon = [
    {
      id: 1,
      number: '#0001',
      slug: 'bulbasaur',
      name: 'Bulbasaur',
      generation: 1,
      types: ['Grass', 'Poison'],
      abilities: ['Overgrow'],
      stats: { hp: 45, attack: 49, defense: 49, specialAttack: 65, specialDefense: 65, speed: 45 },
      statTotal: 318,
      iconUrl: '',
      modelPath: '/models/0001.glb',
      sourceUrl: ''
    },
    {
      id: 448,
      number: '#0448',
      slug: 'lucario',
      name: 'Lucario',
      generation: 4,
      types: ['Fighting', 'Steel'],
      abilities: ['Steadfast'],
      stats: { hp: 70, attack: 110, defense: 70, specialAttack: 115, specialDefense: 70, speed: 90 },
      statTotal: 525,
      iconUrl: '',
      modelPath: '/models/0448.glb',
      sourceUrl: ''
    }
  ];

  assert.deepEqual(searchPokemon(pokemon, { text: 'luc', type: 'Steel', generation: 4 }).map((entry) => entry.name), [
    'Lucario'
  ]);
  assert.deepEqual(searchPokemon(pokemon, { text: 'aur', type: 'All', generation: 'All' }).map((entry) => entry.name), [
    'Bulbasaur'
  ]);
});

test('generation and top-stat helpers cover UI labels', () => {
  assert.equal(getGeneration(1), 1);
  assert.equal(getGeneration(448), 4);
  assert.equal(getGeneration(906), 9);
  assert.deepEqual(getTopStat({
    hp: 70,
    attack: 110,
    defense: 70,
    specialAttack: 115,
    specialDefense: 70,
    speed: 90
  }), { label: 'Sp. Atk', key: 'specialAttack', value: 115 });
});
