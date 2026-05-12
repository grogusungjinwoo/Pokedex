export const POKEMON_ART_BASE_URL = 'https://www.serebii.net/pokemon/art/';
export const POKEMON_ART_LOCAL_BASE_PATH = '/assets/pokemon-art/';
export const POKEMON_ART_BATCH_SIZE = 10;
export const FIRST_REMAINING_POKEMON_ART_ID = 11;
export const MAX_POKEMON_ART_ID = 1025;

const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const firstTenPose = new Map([
  [1, { scale: 2.25, yOffset: 0.2 }],
  [2, { scale: 2.2, yOffset: 0.12 }],
  [3, { scale: 2.45, yOffset: 0.05 }],
  [4, { scale: 2.15, yOffset: 0.16 }],
  [5, { scale: 2.2, yOffset: 0.14 }],
  [6, { scale: 2.65, yOffset: 0.03 }],
  [7, { scale: 2.05, yOffset: 0.18 }],
  [8, { scale: 2.18, yOffset: 0.14 }],
  [9, { scale: 2.38, yOffset: 0.08 }],
  [10, { scale: 1.95, yOffset: 0.22 }]
]);

export function getPokemonArtSourceUrl(id) {
  return `${POKEMON_ART_BASE_URL}${formatPokemonArtSourceId(id)}.png`;
}

export function getPokemonArtLocalPath(id) {
  return `${POKEMON_ART_LOCAL_BASE_PATH}${formatPokemonArtLocalId(id)}.png`;
}

export function getPokemonArtBatchLabel(start, end) {
  assertDexId(start);
  assertDexId(end);

  if (start > end) {
    throw new Error(`Invalid Pokemon art batch range: ${start}-${end}`);
  }

  return `${formatPokemonArtLocalId(start)}-${formatPokemonArtLocalId(end)}`;
}

export function getPokemonArtBatches({
  start = 1,
  end = MAX_POKEMON_ART_ID,
  batchSize = POKEMON_ART_BATCH_SIZE
} = {}) {
  assertDexId(start);
  assertDexId(end);

  if (!Number.isInteger(batchSize) || batchSize < 1) {
    throw new Error(`Invalid Pokemon art batch size: ${batchSize}`);
  }

  if (start > end) {
    throw new Error(`Invalid Pokemon art batch range: ${start}-${end}`);
  }

  const batches = [];
  for (let batchStart = start; batchStart <= end; batchStart += batchSize) {
    const batchEnd = Math.min(batchStart + batchSize - 1, end);
    batches.push({
      start: batchStart,
      end: batchEnd,
      label: getPokemonArtBatchLabel(batchStart, batchEnd)
    });
  }

  return batches;
}

export function getRemainingPokemonArtBatches() {
  return getPokemonArtBatches({
    start: FIRST_REMAINING_POKEMON_ART_ID,
    end: MAX_POKEMON_ART_ID,
    batchSize: POKEMON_ART_BATCH_SIZE
  });
}

export function buildPokemonArtEntry(pokemon, overrides = {}) {
  assertDexId(pokemon.id);

  const pose = firstTenPose.get(pokemon.id) ?? {};
  const entry = {
    id: pokemon.id,
    name: pokemon.name,
    sourceUrl: getPokemonArtSourceUrl(pokemon.id),
    localPath: getPokemonArtLocalPath(pokemon.id),
    scale: overrides.scale ?? pose.scale ?? 2.2,
    yOffset: overrides.yOffset ?? pose.yOffset ?? 0.1
  };

  if (Number.isInteger(overrides.bytes)) {
    entry.bytes = overrides.bytes;
  }

  if (overrides.downloadedAt) {
    entry.downloadedAt = overrides.downloadedAt;
  }

  return entry;
}

export function pokemonArtManifestToMap(manifest) {
  return new Map(
    (manifest?.files ?? [])
      .filter((entry) => Number.isInteger(entry.id) && entry.localPath)
      .map((entry) => [entry.id, entry])
  );
}

export async function validatePokemonArtManifest(manifest, { readBytes, minBytes = 1024 } = {}) {
  if (!manifest || !Array.isArray(manifest.files)) {
    throw new Error('Pokemon artwork manifest must contain a files array.');
  }

  const seen = new Set();
  for (const file of manifest.files) {
    validateManifestEntryMetadata(file, seen, minBytes);

    if (!readBytes) {
      continue;
    }

    let bytes;
    try {
      bytes = await readBytes(file.localPath);
    } catch (error) {
      throw new Error(`Missing artwork file for ${formatPokemonArtLocalId(file.id)} at ${file.localPath}.`, {
        cause: error
      });
    }

    validatePngBytes(bytes, file, minBytes);
  }

  return true;
}

export function isPngBytes(bytes) {
  if (!bytes || bytes.length < pngSignature.length) {
    return false;
  }

  return pngSignature.every((byte, index) => bytes[index] === byte);
}

export function formatPokemonArtSourceId(id) {
  assertDexId(id);
  return String(id).padStart(3, '0');
}

export function formatPokemonArtLocalId(id) {
  assertDexId(id);
  return String(id).padStart(4, '0');
}

function validateManifestEntryMetadata(file, seen, minBytes) {
  assertDexId(file.id);

  if (seen.has(file.id)) {
    throw new Error(`Duplicate Pokemon artwork manifest entry for ${formatPokemonArtLocalId(file.id)}.`);
  }
  seen.add(file.id);

  if (file.sourceUrl !== getPokemonArtSourceUrl(file.id)) {
    throw new Error(`Unexpected source URL for ${formatPokemonArtLocalId(file.id)}: ${file.sourceUrl}`);
  }

  if (file.localPath !== getPokemonArtLocalPath(file.id)) {
    throw new Error(`Unexpected local path for ${formatPokemonArtLocalId(file.id)}: ${file.localPath}`);
  }

  if (file.bytes !== undefined && (!Number.isInteger(file.bytes) || file.bytes < minBytes)) {
    throw new Error(`Artwork bytes for ${formatPokemonArtLocalId(file.id)} are too small: ${file.bytes}`);
  }
}

function validatePngBytes(bytes, file, minBytes) {
  if (!isPngBytes(bytes)) {
    throw new Error(`Invalid PNG signature for ${formatPokemonArtLocalId(file.id)} at ${file.localPath}.`);
  }

  if (bytes.length < minBytes) {
    throw new Error(`Artwork file for ${formatPokemonArtLocalId(file.id)} is too small: ${bytes.length} bytes.`);
  }

  if (file.bytes !== undefined && file.bytes !== bytes.length) {
    throw new Error(
      `Artwork byte count mismatch for ${formatPokemonArtLocalId(file.id)}: manifest ${file.bytes}, file ${bytes.length}.`
    );
  }
}

function assertDexId(id) {
  if (!Number.isInteger(id) || id < 1 || id > MAX_POKEMON_ART_ID) {
    throw new Error(`Invalid National Dex id for Pokemon artwork: ${id}`);
  }
}
