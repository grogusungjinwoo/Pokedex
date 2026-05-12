import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

test('Windows launcher starts local server and opens a browser app window', async () => {
  const launcher = await readFile(new URL('../scripts/launch-pokedex.ps1', import.meta.url), 'utf8');
  const cmd = await readFile(new URL('../Launch 3D Pokedex.cmd', import.meta.url), 'utf8');
  const vbs = await readFile(new URL('../Launch 3D Pokedex.vbs', import.meta.url), 'utf8');
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');

  assert.match(launcher, /127\.0\.0\.1:\$Port/);
  assert.match(launcher, /scripts\/dev-server\.mjs|scripts\\dev-server\.mjs/);
  assert.match(launcher, /Find-AvailablePort/);
  assert.match(launcher, /--port=\$Port/);
  assert.match(launcher, /server-\$stamp\.err\.log/);
  assert.match(launcher, /3D Pokedex Lab/);
  assert.doesNotMatch(launcher, /Pokédex|PokÃ©dex/);
  assert.match(launcher, /--app=\$Url/);
  assert.match(launcher, /Chrome\\Application\\chrome\.exe/);
  assert.match(launcher, /Edge\\Application\\msedge\.exe/);
  assert.match(launcher, /OpenAI\\Codex\\bin\\node\.exe/);
  assert.match(launcher, /codex-primary-runtime\\dependencies\\node\\bin\\node\.exe/);
  assert.match(cmd, /launch-pokedex\.ps1/);
  assert.match(vbs, /launch-pokedex\.ps1/);
  assert.match(html, /name="application-name"/);
  assert.match(html, /content="3D Pokedex Lab"/);
});
