export function chooseRenderMode(pokemon, artById, availableModels) {
  const art = artById.get(pokemon.id);
  if (art) {
    return { type: 'image', art };
  }

  if (availableModels.has(pokemon.modelPath)) {
    return { type: 'glb' };
  }

  return { type: 'procedural' };
}
