import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  FIRST_REMAINING_POKEMON_ART_ID,
  MAX_POKEMON_ART_ID,
  POKEMON_ART_BASE_URL,
  POKEMON_ART_BATCH_SIZE,
  buildPokemonArtEntry,
  formatPokemonArtLocalId,
  getPokemonArtBatches,
  getPokemonArtSourceUrl,
  getRemainingPokemonArtBatches,
  isPngBytes,
  validatePokemonArtManifest
} from '../src/lib/pokemon-art.mjs';

const pokemonDataUrl = new URL('../src/data/pokemon.json', import.meta.url);
const firstTenSpecUrl = new URL('../src/data/pokemon-art-001-010.json', import.meta.url);
const manifestUrl = new URL('../assets/pokemon-art/manifest.json', import.meta.url);
const progressUrl = new URL('../assets/pokemon-art/progress.json', import.meta.url);

const minArtworkBytes = 1024;
const requestDelayMs = 250;
const userAgent =
  'Serebii3DPokedexLocalArtSync/0.2 (+local private viewing; batched National Dex artwork)';

async function main() {
  const options = parseCliArgs(process.argv.slice(2));
  const [pokemonData, existingManifest, existingProgress, firstTenOverrides] = await Promise.all([
    readJson(pokemonDataUrl),
    readJson(manifestUrl, { files: [] }),
    readJson(progressUrl, null),
    readFirstTenOverrides()
  ]);

  const pokemonById = new Map((pokemonData.pokemon ?? []).map((entry) => [entry.id, entry]));
  const filesById = buildExistingFilesById(existingManifest, pokemonById, firstTenOverrides);

  await pruneInvalidManifestEntries(filesById);

  const progress = normalizeProgress(existingProgress);
  const ranges = getRequestedRanges(options, filesById, progress);

  if (ranges.length === 0) {
    console.log('No Pokemon artwork batches remain for the selected mode.');
    return;
  }

  if (options.dryRun) {
    printDryRun(ranges, pokemonById, filesById, options);
    return;
  }

  let downloadedCount = 0;
  let skippedCount = 0;
  let failedCount = 0;

  for (const range of ranges) {
    const result = await processBatch(range, pokemonById, filesById, options);
    downloadedCount += result.downloadedIds.length;
    skippedCount += result.skippedIds.length;
    failedCount += result.failed.length;

    updateProgress(progress, range, result);
    await writeManifestAndProgress(filesById, progress);

    console.log(
      `Processed ${range.label}: ${result.downloadedIds.length} downloaded, ${result.skippedIds.length} skipped, ${result.failed.length} failed.`
    );
  }

  console.log(
    `Pokemon artwork sync complete: ${downloadedCount} downloaded, ${skippedCount} skipped, ${failedCount} failed.`
  );
  console.log(`Manifest: ${fileURLToPath(manifestUrl)}`);
  console.log(`Progress: ${fileURLToPath(progressUrl)}`);
}

async function processBatch(range, pokemonById, filesById, options) {
  const downloadedIds = [];
  const skippedIds = [];
  const failed = [];

  for (let id = range.start; id <= range.end; id += 1) {
    const pokemon = pokemonById.get(id);
    if (!pokemon) {
      failed.push(createFailure(id, undefined, `No Pokemon data for National Dex ${formatPokemonArtLocalId(id)}.`));
      continue;
    }

    const expectedEntry = buildPokemonArtEntry(pokemon);
    const existingEntry = filesById.get(id);
    const existingIsUsable = existingEntry ? await isManifestEntryUsable(existingEntry) : false;

    if (existingIsUsable && !options.force) {
      skippedIds.push(id);
      filesById.set(id, { ...expectedEntry, bytes: existingEntry.bytes, downloadedAt: existingEntry.downloadedAt });
      continue;
    }

    if (!existingIsUsable) {
      filesById.delete(id);
    }

    try {
      const bytes = await fetchArtworkBytes(expectedEntry);
      const destinationUrl = localPathToFileUrl(expectedEntry.localPath);
      await mkdir(dirname(fileURLToPath(destinationUrl)), { recursive: true });
      await writeFile(destinationUrl, bytes);

      const downloadedAt = new Date().toISOString();
      filesById.set(id, buildPokemonArtEntry(pokemon, { bytes: bytes.length, downloadedAt }));
      downloadedIds.push(id);
    } catch (error) {
      if (existingIsUsable) {
        filesById.set(id, existingEntry);
      }
      failed.push(createFailure(id, pokemon, error.message));
    }

    await delay(requestDelayMs);
  }

  const batchFiles = [];
  for (let id = range.start; id <= range.end; id += 1) {
    const file = filesById.get(id);
    if (file) {
      batchFiles.push(file);
    }
  }

  if (batchFiles.length > 0) {
    await validatePokemonArtManifest(
      { files: batchFiles },
      {
        minBytes: minArtworkBytes,
        readBytes: (localPath) => readFile(localPathToFileUrl(localPath))
      }
    );
  }

  return { downloadedIds, skippedIds, failed };
}

async function fetchArtworkBytes(entry) {
  const response = await fetch(entry.sourceUrl, {
    headers: {
      'user-agent': userAgent,
      accept: 'image/png,image/*;q=0.9,*/*;q=0.8'
    }
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch ${entry.sourceUrl}: ${response.status} ${response.statusText}`);
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('image')) {
    throw new Error(`Unexpected content type for ${entry.sourceUrl}: ${contentType}`);
  }

  const bytes = Buffer.from(await response.arrayBuffer());
  if (!isPngBytes(bytes)) {
    throw new Error(`Invalid PNG signature from ${entry.sourceUrl}.`);
  }

  if (bytes.length < minArtworkBytes) {
    throw new Error(`Artwork from ${entry.sourceUrl} is unexpectedly small (${bytes.length} bytes).`);
  }

  return bytes;
}

function getRequestedRanges(options, filesById, progress) {
  if (options.mode === 'all-remaining') {
    return getRemainingPokemonArtBatches();
  }

  if (options.mode === 'explicit') {
    return getPokemonArtBatches({
      start: options.start,
      end: options.end,
      batchSize: POKEMON_ART_BATCH_SIZE
    });
  }

  if (options.mode === 'resume') {
    return getResumeRanges(filesById, progress);
  }

  return getNextRange(filesById);
}

function getNextRange(filesById) {
  const next = getRemainingPokemonArtBatches().find((range) => rangeHasMissingEntry(range, filesById));
  return next ? [next] : [];
}

function getResumeRanges(filesById, progress) {
  const failedIds = new Set(progress.failedIds.map((entry) => entry.id));
  let firstTarget = null;

  for (let id = FIRST_REMAINING_POKEMON_ART_ID; id <= MAX_POKEMON_ART_ID; id += 1) {
    if (!filesById.has(id) || failedIds.has(id)) {
      firstTarget = id;
      break;
    }
  }

  if (!firstTarget) {
    return [];
  }

  const start =
    FIRST_REMAINING_POKEMON_ART_ID +
    Math.floor((firstTarget - FIRST_REMAINING_POKEMON_ART_ID) / POKEMON_ART_BATCH_SIZE) * POKEMON_ART_BATCH_SIZE;

  return getPokemonArtBatches({
    start,
    end: MAX_POKEMON_ART_ID,
    batchSize: POKEMON_ART_BATCH_SIZE
  });
}

function rangeHasMissingEntry(range, filesById) {
  for (let id = range.start; id <= range.end; id += 1) {
    if (!filesById.has(id)) {
      return true;
    }
  }

  return false;
}

function printDryRun(ranges, pokemonById, filesById, options) {
  console.log(`Dry run: ${ranges.length} batch${ranges.length === 1 ? '' : 'es'} selected.`);

  for (const range of ranges) {
    console.log(`${range.label}`);
    for (let id = range.start; id <= range.end; id += 1) {
      const pokemon = pokemonById.get(id);
      if (!pokemon) {
        console.log(`  ${formatPokemonArtLocalId(id)} missing Pokemon data`);
        continue;
      }

      const entry = buildPokemonArtEntry(pokemon);
      const status = filesById.has(id) && !options.force ? 'cached' : 'download';
      console.log(`  ${formatPokemonArtLocalId(id)} ${pokemon.name}: ${status} ${entry.sourceUrl} -> ${entry.localPath}`);
    }
  }
}

function buildExistingFilesById(existingManifest, pokemonById, firstTenOverrides) {
  const filesById = new Map();

  for (const file of existingManifest.files ?? []) {
    const pokemon = pokemonById.get(file.id);
    if (!pokemon) {
      continue;
    }

    const pose = firstTenOverrides.get(file.id) ?? {};
    filesById.set(
      file.id,
      buildPokemonArtEntry(pokemon, {
        scale: file.scale ?? pose.scale,
        yOffset: file.yOffset ?? pose.yOffset,
        bytes: file.bytes,
        downloadedAt: file.downloadedAt
      })
    );
  }

  return filesById;
}

async function pruneInvalidManifestEntries(filesById) {
  for (const [id, entry] of filesById) {
    if (!(await isManifestEntryUsable(entry))) {
      filesById.delete(id);
    }
  }
}

async function isManifestEntryUsable(entry) {
  try {
    await validatePokemonArtManifest(
      { files: [entry] },
      {
        minBytes: minArtworkBytes,
        readBytes: (localPath) => readFile(localPathToFileUrl(localPath))
      }
    );
    return true;
  } catch {
    return false;
  }
}

function updateProgress(progress, range, result) {
  const updatedAt = new Date().toISOString();
  const successfulIds = new Set([...result.downloadedIds, ...result.skippedIds]);

  progress.updatedAt = updatedAt;
  progress.source = {
    name: 'Serebii.net Pokemon artwork',
    baseUrl: POKEMON_ART_BASE_URL
  };
  progress.maxDexId = MAX_POKEMON_ART_ID;

  progress.completedRanges = progress.completedRanges.filter((entry) => entry.label !== range.label);
  progress.completedRanges.push({
    start: range.start,
    end: range.end,
    label: range.label,
    completedAt: updatedAt,
    downloadedIds: result.downloadedIds,
    skippedIds: result.skippedIds,
    failedIds: result.failed.map((entry) => entry.id)
  });
  progress.completedRanges.sort((a, b) => a.start - b.start);

  const failuresById = new Map(
    progress.failedIds.filter((entry) => !successfulIds.has(entry.id)).map((entry) => [entry.id, entry])
  );

  for (const failure of result.failed) {
    failuresById.set(failure.id, { ...failure, failedAt: updatedAt });
  }

  progress.failedIds = [...failuresById.values()].sort((a, b) => a.id - b.id);
}

async function writeManifestAndProgress(filesById, progress) {
  const manifest = createManifest([...filesById.values()]);
  await mkdir(dirname(fileURLToPath(manifestUrl)), { recursive: true });
  await writeFile(manifestUrl, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  await writeFile(progressUrl, `${JSON.stringify(progress, null, 2)}\n`, 'utf8');
}

function createManifest(files) {
  const sortedFiles = files.toSorted((a, b) => a.id - b.id);

  return {
    generatedAt: new Date().toISOString(),
    maxDexId: MAX_POKEMON_ART_ID,
    source: {
      name: 'Serebii.net Pokemon artwork',
      baseUrl: POKEMON_ART_BASE_URL,
      note: 'Artwork is cached for local private viewing in the 3D Pokedex app.'
    },
    fileCount: sortedFiles.length,
    files: sortedFiles
  };
}

function normalizeProgress(progress) {
  return {
    updatedAt: progress?.updatedAt ?? null,
    source: progress?.source ?? {
      name: 'Serebii.net Pokemon artwork',
      baseUrl: POKEMON_ART_BASE_URL
    },
    maxDexId: progress?.maxDexId ?? MAX_POKEMON_ART_ID,
    completedRanges: Array.isArray(progress?.completedRanges) ? progress.completedRanges : [],
    failedIds: Array.isArray(progress?.failedIds) ? progress.failedIds.filter((entry) => Number.isInteger(entry.id)) : []
  };
}

async function readFirstTenOverrides() {
  const spec = await readJson(firstTenSpecUrl, { pokemon: [] });
  return new Map(
    (spec.pokemon ?? []).map((entry) => [
      entry.id,
      {
        scale: entry.scale,
        yOffset: entry.yOffset
      }
    ])
  );
}

async function readJson(url, fallback) {
  try {
    return JSON.parse(await readFile(url, 'utf8'));
  } catch (error) {
    if (fallback !== undefined && error.code === 'ENOENT') {
      return fallback;
    }
    throw error;
  }
}

function createFailure(id, pokemon, reason) {
  return {
    id,
    name: pokemon?.name ?? null,
    sourceUrl: getPokemonArtSourceUrl(id),
    localPath: `/assets/pokemon-art/${formatPokemonArtLocalId(id)}.png`,
    reason
  };
}

function localPathToFileUrl(localPath) {
  return new URL(`..${localPath}`, import.meta.url);
}

function parseCliArgs(argv) {
  const options = {
    mode: null,
    start: null,
    end: null,
    dryRun: false,
    force: false
  };

  for (const arg of argv) {
    if (arg === '--dry-run') {
      options.dryRun = true;
      continue;
    }

    if (arg === '--force') {
      options.force = true;
      continue;
    }

    if (arg === '--next') {
      setMode(options, 'next');
      continue;
    }

    if (arg === '--all-remaining') {
      setMode(options, 'all-remaining');
      continue;
    }

    if (arg === '--resume') {
      setMode(options, 'resume');
      continue;
    }

    if (arg.startsWith('--start=')) {
      options.start = parseDexArg(arg, '--start=');
      continue;
    }

    if (arg.startsWith('--end=')) {
      options.end = parseDexArg(arg, '--end=');
      continue;
    }

    throw new Error(`Unknown argument: ${arg}`);
  }

  if (options.start !== null || options.end !== null) {
    setMode(options, 'explicit');
    if (options.start === null) {
      throw new Error('--start is required when --end is supplied.');
    }

    if (options.end === null) {
      options.end = Math.min(options.start + POKEMON_ART_BATCH_SIZE - 1, MAX_POKEMON_ART_ID);
    }

    if (options.start > options.end) {
      throw new Error(`--start must be less than or equal to --end: ${options.start} > ${options.end}`);
    }
  }

  if (!options.mode) {
    options.mode = 'next';
  }

  return options;
}

function setMode(options, mode) {
  if (options.mode && options.mode !== mode) {
    throw new Error(`Conflicting batch modes: ${options.mode} and ${mode}`);
  }

  options.mode = mode;
}

function parseDexArg(arg, prefix) {
  const value = Number(arg.slice(prefix.length));
  if (!Number.isInteger(value) || value < 1 || value > MAX_POKEMON_ART_ID) {
    throw new Error(`Invalid ${prefix.slice(2, -1)} value: ${arg.slice(prefix.length)}`);
  }

  return value;
}

function delay(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
