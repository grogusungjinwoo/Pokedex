import { formatDexNumber, getGeneration } from './pokedex.mjs';

const SEREBII_ORIGIN = 'https://www.serebii.net';

export function parseNationalDexTable(html) {
  return chunkCells(extractFooinfoCells(html), 11)
    .map(extractPokemonFromCells)
    .filter(Boolean);
}

function chunkCells(cells, size) {
  const chunks = [];

  for (let index = 0; index <= cells.length - size; index += size) {
    chunks.push(cells.slice(index, index + size));
  }

  return chunks;
}

function extractPokemonFromCells(cells) {
  if (cells.length < 11) {
    return null;
  }

  const id = parseInt(stripTags(cells[0]).replace(/[^0-9]/g, ''), 10);
  if (!Number.isFinite(id)) {
    return null;
  }

  const nameAnchor = extractFirstAnchor(cells[2]);
  if (!nameAnchor?.href || !nameAnchor.text) {
    return null;
  }

  const stats = {
    hp: numberFromCell(cells[5]),
    attack: numberFromCell(cells[6]),
    defense: numberFromCell(cells[7]),
    specialAttack: numberFromCell(cells[8]),
    specialDefense: numberFromCell(cells[9]),
    speed: numberFromCell(cells[10])
  };

  return {
    id,
    number: formatDexNumber(id),
    slug: slugFromHref(nameAnchor.href),
    name: nameAnchor.text,
    generation: getGeneration(id),
    types: extractTypes(cells[3]),
    abilities: extractAbilityNames(cells[4]),
    stats,
    statTotal: Object.values(stats).reduce((total, value) => total + value, 0),
    iconUrl: toAbsoluteUrl(extractImageSrc(cells[1])),
    modelPath: `/models/${String(id).padStart(4, '0')}.glb`,
    sourceUrl: toAbsoluteUrl(nameAnchor.href)
  };
}

function extractFooinfoCells(rowHtml) {
  const cells = [];
  const openingCellPattern = /<td\b[^>]*class=["'][^"']*\bfooinfo\b[^"']*["'][^>]*>/gi;
  let match;

  while ((match = openingCellPattern.exec(rowHtml))) {
    const contentStart = openingCellPattern.lastIndex;
    const contentEnd = findMatchingTdClose(rowHtml, contentStart);
    if (contentEnd === -1) {
      continue;
    }

    cells.push(rowHtml.slice(contentStart, contentEnd));
    openingCellPattern.lastIndex = contentEnd + 5;
  }

  return cells;
}

function findMatchingTdClose(html, startIndex) {
  const tagPattern = /<\/?td\b[^>]*>/gi;
  tagPattern.lastIndex = startIndex;
  let depth = 1;
  let match;

  while ((match = tagPattern.exec(html))) {
    if (match[0].startsWith('</')) {
      depth -= 1;
      if (depth === 0) {
        return match.index;
      }
    } else {
      depth += 1;
    }
  }

  return -1;
}

function extractFirstAnchor(cellHtml) {
  const match = cellHtml.match(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
  if (!match) {
    return null;
  }

  return {
    href: decodeEntities(match[1].trim()),
    text: decodeEntities(stripTags(match[2]).trim())
  };
}

function extractTypes(cellHtml) {
  return unique(
    [...cellHtml.matchAll(/\/pokemon\/type\/([a-z-]+)/gi)].map((match) => titleCase(match[1]))
  );
}

function extractAbilityNames(cellHtml) {
  return unique(
    [...cellHtml.matchAll(/<a\b[^>]*href=["']\/abilitydex\/[^"']+["'][^>]*>([\s\S]*?)<\/a>/gi)]
      .map((match) => decodeEntities(stripTags(match[1]).trim()))
      .filter(Boolean)
  );
}

function extractImageSrc(cellHtml) {
  const match = cellHtml.match(/<img\b[^>]*src=["']([^"']+)["']/i);
  return match ? decodeEntities(match[1].trim()) : '';
}

function numberFromCell(cellHtml) {
  const value = parseInt(stripTags(cellHtml).replace(/[^0-9]/g, ''), 10);
  return Number.isFinite(value) ? value : 0;
}

function slugFromHref(href) {
  return href.replace(/^https?:\/\/[^/]+/i, '').replace(/^\/pokemon\//, '').replace(/\/$/, '');
}

function toAbsoluteUrl(url) {
  if (!url) {
    return '';
  }

  if (url.startsWith('//')) {
    return `https:${url}`;
  }

  if (url.startsWith('/')) {
    return `${SEREBII_ORIGIN}${url}`;
  }

  return url;
}

function stripTags(value) {
  return value.replace(/<[^>]*>/g, ' ');
}

function decodeEntities(value) {
  return value
    .replace(/&eacute;/gi, 'é')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function titleCase(value) {
  return value
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('-');
}

function unique(values) {
  return [...new Set(values)];
}
