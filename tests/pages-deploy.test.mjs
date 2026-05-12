import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

import { createAppUrlResolver } from '../src/lib/app-urls.mjs';

test('index uses project-page-safe module and stylesheet paths', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');

  assert.match(html, /href="\.\/src\/styles\.css"/);
  assert.match(html, /src="\.\/src\/main\.mjs"/);
  assert.doesNotMatch(html, /\s(?:href|src)="\/src\//);
});

test('app URL resolver maps root-style paths under the deployed app root', () => {
  const resolveFromPages = createAppUrlResolver('https://grogusungjinwoo.github.io/Pokedex/src/main.mjs');
  const resolveFromLocalRoot = createAppUrlResolver('http://127.0.0.1:5173/src/main.mjs');

  assert.equal(
    resolveFromPages('/assets/pokemon-art/0001.png'),
    'https://grogusungjinwoo.github.io/Pokedex/assets/pokemon-art/0001.png'
  );
  assert.equal(resolveFromPages('/src/data/pokemon.json'), 'https://grogusungjinwoo.github.io/Pokedex/src/data/pokemon.json');
  assert.equal(resolveFromLocalRoot('/models/0448.glb'), 'http://127.0.0.1:5173/models/0448.glb');
  assert.equal(resolveFromPages('https://example.com/model.glb'), 'https://example.com/model.glb');
});

test('accessibility contracts are preserved for generated UI', async () => {
  const [html, main, css] = await Promise.all([
    readFile(new URL('../index.html', import.meta.url), 'utf8'),
    readFile(new URL('../src/main.mjs', import.meta.url), 'utf8'),
    readFile(new URL('../src/styles.css', import.meta.url), 'utf8')
  ]);

  assert.match(html, /<html lang="en">/);
  assert.match(html, /<title>3D Pok/);
  assert.match(html, /name="description"/);
  assert.match(main, /<label class="search-box">/);
  assert.match(main, /<select data-type-filter><\/select>/);
  assert.match(main, /aria-label="Pok[^"]*mon list"/);
  assert.match(main, /aria-label="3D model viewer"/);
  assert.match(main, /aria-label="Base stats"/);
  assert.match(main, /aria-label="Toggle favorite"/);
  assert.match(main, /aria-pressed/);
  assert.match(main, /aria-current="\$\{selected \? 'true' : 'false'\}"/);
  assert.match(css, /:focus-visible/);
});

test('publish guardrails exclude local binaries and expose a publish check', async () => {
  const [gitignore, packageJson, checkPublish] = await Promise.all([
    readFile(new URL('../.gitignore', import.meta.url), 'utf8'),
    readFile(new URL('../package.json', import.meta.url), 'utf8'),
    readFile(new URL('../scripts/check-publish.mjs', import.meta.url), 'utf8')
  ]);

  const packageData = JSON.parse(packageJson);

  assert.match(gitignore, /^3D-Pokedex-Lab\.exe$/m);
  assert.equal(packageData.scripts['check:publish'], 'node scripts/check-publish.mjs');
  assert.match(checkPublish, /100 \* 1024 \* 1024/);
  assert.match(checkPublish, /spawnSync\('git', \['ls-files'/);
});
