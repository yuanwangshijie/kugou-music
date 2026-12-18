export function shuffleArray(list, rng = Math.random) {
  const result = [...list]
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

export function buildShuffleOrder(hashes, currentHash, rng = Math.random) {
  const rest = hashes.filter((hash) => hash !== currentHash)
  const order = shuffleArray(rest, rng)
  if (currentHash && hashes.includes(currentHash)) return [currentHash, ...order]
  return order
}

export function nextCycleOrder(hashes, lastHash, rng = Math.random) {
  const order = shuffleArray(hashes, rng)
  if (order.length > 1 && order[0] === lastHash) {
    let j = 1 + Math.floor(rng() * (order.length - 1))
    if (j >= order.length) j = 1
    ;[order[0], order[j]] = [order[j], order[0]]
  }
  return order
}
