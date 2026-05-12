import { readFile } from 'node:fs/promises';

const dataUrl = new URL('../src/data/pokemon.json', import.meta.url);

async function main() {
  const data = JSON.parse(await readFile(dataUrl, 'utf8'));
  const pokemon = data.pokemon;

  assert(Array.isArray(pokemon), 'pokemon must be an array');
  assert(pokemon.length >= 1000, `expected at least 1000 records, received ${pokemon.length}`);

  const ids = new Set();
  const slugs = new Set();

  for (const entry of pokemon) {
    assert(Number.isInteger(entry.id), `entry has invalid id: ${entry.name}`);
    assert(!ids.has(entry.id), `duplicate id: ${entry.id}`);
    ids.add(entry.id);

    assert(typeof entry.slug === 'string' && entry.slug.length > 0, `missing slug for ${entry.id}`);
    assert(!slugs.has(entry.slug), `duplicate slug: ${entry.slug}`);
    slugs.add(entry.slug);

    assert(Array.isArray(entry.types) && entry.types.length >= 1, `missing types for ${entry.name}`);
    assert(Array.isArray(entry.abilities), `missing abilities for ${entry.name}`);
    assert(entry.sourceUrl.startsWith('https://www.serebii.net/pokemon/'), `bad source URL for ${entry.name}`);

    const statTotal = Object.values(entry.stats).reduce((total, value) => total + value, 0);
    assert(statTotal === entry.statTotal, `bad stat total for ${entry.name}`);
  }

  console.log(`Validated ${pokemon.length} Pokémon records from ${data.source.url}`);
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
