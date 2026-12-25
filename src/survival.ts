import { choose } from './pilot.ts'
import { createPlayer, press, step } from './player.ts'
import { buildChunk, CHUNK_LENGTH } from './track.ts'

export function survive(seed: number, metres: number): number {
  const player = createPlayer()
  while (player.distance < metres) {
    const index = Math.floor(player.distance / CHUNK_LENGTH)
    const obstacles = [index - 1, index, index + 1, index + 2]
      .filter((i) => i >= 0)
      .flatMap((i) => buildChunk(seed, i).obstacles)
    const action = choose(player, obstacles)
    if (action === 'stuck') return player.distance
    if (action) press(player, action)
    for (let i = 0; i < 6; i++) step(player, obstacles, 1 / 60, () => {})
    if (player.dead) return player.distance
  }
  return metres
}
