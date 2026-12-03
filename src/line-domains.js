const tables = new Map();

export function clueKey(mask) {
  let key = 0;
  let streak = 0;
  while (mask) {
    if (mask & 1) {
      streak += 1;
    } else if (streak) {
      key = (key << 4) | streak;
      streak = 0;
    }
    mask >>>= 1;
  }
  return streak ? (key << 4) | streak : key;
}

export function domainsFor(size) {
  if (!tables.has(size)) {
    const table = new Map();
    for (let mask = 0; mask < 1 << size; mask += 1) {
      const key = clueKey(mask);
      if (!table.has(key)) table.set(key, []);
      table.get(key).push(mask);
    }
    tables.set(size, table);
  }
  return tables.get(size);
}

export function linePlacements(size, clues) {
  const key = clues.reduce((value, run) => (value << 4) | run, 0);
  return domainsFor(size).get(key) ?? [];
}
