import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseNationalDexTable } from '../src/lib/serebii-parser.mjs';

const sourceUrl = 'https://www.serebii.net/pokemon/nationalpokedex.shtml';
const robotsUrl = 'https://www.serebii.net/robots.txt';
const outputUrl = new URL('../src/data/pokemon.json', import.meta.url);

const userAgent = 'Serebii3DPokedexLocalDemo/0.1 (+local development; respectful single-page sync)';

async function main() {
  const robots = await fetchText(robotsUrl);
  assertAllowedByRobots(robots, new URL(sourceUrl).pathname);

  const html = await fetchText(sourceUrl);
  const pokemon = parseNationalDexTable(html);

  if (pokemon.length < 1000) {
    throw new Error(`Expected at least 1000 Pokémon rows from Serebii, received ${pokemon.length}.`);
  }

  const output = {
    generatedAt: new Date().toISOString(),
    source: {
      name: 'Serebii.net National Pokédex',
      url: sourceUrl,
      robotsUrl
    },
    notes: [
      'Facts are normalized from Serebii.net table data for local browsing.',
      'Large prose excerpts are intentionally not copied.',
      '3D model paths point to locally supplied GLB files when available.'
    ],
    pokemon
  };

  const outputPath = fileURLToPath(outputUrl);
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(output, null, 2)}\n`, 'utf8');

  console.log(`Wrote ${pokemon.length} Pokémon records to ${outputPath}`);
}

async function fetchText(url) {
  const response = await fetch(url, {
    headers: {
      'user-agent': userAgent,
      accept: 'text/html,text/plain;q=0.9,*/*;q=0.8'
    }
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch ${url}: ${response.status} ${response.statusText}`);
  }

  return response.text();
}

function assertAllowedByRobots(robotsText, pathname) {
  const disallows = robotsText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /^disallow:/i.test(line))
    .map((line) => line.replace(/^disallow:\s*/i, '').trim())
    .filter(Boolean);

  const blockedBy = disallows.find((rule) => pathname.startsWith(rule));
  if (blockedBy) {
    throw new Error(`Robots.txt disallows ${pathname} via rule ${blockedBy}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
