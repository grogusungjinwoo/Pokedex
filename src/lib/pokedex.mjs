export const statLabels = {
  hp: 'HP',
  attack: 'Attack',
  defense: 'Defense',
  specialAttack: 'Sp. Atk',
  specialDefense: 'Sp. Def',
  speed: 'Speed'
};

const generationRanges = [
  { generation: 1, max: 151 },
  { generation: 2, max: 251 },
  { generation: 3, max: 386 },
  { generation: 4, max: 493 },
  { generation: 5, max: 649 },
  { generation: 6, max: 721 },
  { generation: 7, max: 809 },
  { generation: 8, max: 905 },
  { generation: 9, max: 1025 }
];

export function getGeneration(id) {
  const match = generationRanges.find((range) => id <= range.max);
  return match?.generation ?? 10;
}

export function formatDexNumber(id) {
  return `#${String(id).padStart(4, '0')}`;
}

export function getTopStat(stats) {
  return Object.entries(statLabels).reduce(
    (best, [key, label]) => {
      const value = stats[key];
      return value > best.value ? { key, label, value } : best;
    },
    { key: 'hp', label: statLabels.hp, value: stats.hp }
  );
}

export function searchPokemon(pokemon, filters = {}) {
  const text = normalize(filters.text ?? '');
  const type = filters.type ?? 'All';
  const generation = filters.generation ?? 'All';

  return pokemon.filter((entry) => {
    const matchesText =
      text.length === 0 ||
      normalize(entry.name).includes(text) ||
      normalize(entry.slug).includes(text) ||
      entry.number.includes(text.replace('#', '')) ||
      String(entry.id).includes(text);
    const matchesType = type === 'All' || entry.types.includes(type);
    const matchesGeneration = generation === 'All' || entry.generation === Number(generation);

    return matchesText && matchesType && matchesGeneration;
  });
}

export function sortPokemon(pokemon, sortKey = 'number') {
  return [...pokemon].sort((a, b) => {
    if (sortKey === 'name') {
      return a.name.localeCompare(b.name);
    }

    if (sortKey === 'statTotal') {
      return b.statTotal - a.statTotal || a.id - b.id;
    }

    return a.id - b.id;
  });
}

export function getAllTypes(pokemon) {
  return [...new Set(pokemon.flatMap((entry) => entry.types))].sort((a, b) => a.localeCompare(b));
}

function normalize(value) {
  return value.toLowerCase().replace(/[^a-z0-9#]/g, '');
}
