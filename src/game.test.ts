import { describe, expect, test } from 'bun:test'
import { createPlayer, type PlayerEvent, press, speedAt, step } from './player.ts'
import {
  buildChunk,
  CHUNK_LENGTH,
  CONTAINER_HEIGHT,
  LANES,
  type Obstacle,
  type ObstacleKind,
  ZONE_CHUNKS,
  zoneAt,
} from './track.ts'

const obstacle = (kind: ObstacleKind, start: number, length: number, lane = 0): Obstacle => ({
  kind,
  lane: lane as Obstacle['lane'],
  start,
  end: start + length,
  seed: 1,
})

const run = (
  obstacles: Obstacle[],
  seconds: number,
  at: Record<number, 'jump' | 'slide' | 'left' | 'right'> = {},
) => {
  const player = createPlayer()
  const events: PlayerEvent[] = []
  let highest = 0
  for (let frame = 0; frame < seconds * 60; frame++) {
    const action = at[frame]
    if (action) press(player, action)
    step(player, obstacles, 1 / 60, (event) => events.push(event))
    highest = Math.max(highest, player.y)
  }
  return { player, events, highest }
}

describe('course', () => {
  test('the same seed gives the same course', () => {
    expect(buildChunk(7, 12)).toEqual(buildChunk(7, 12))
    expect(buildChunk(7, 12)).not.toEqual(buildChunk(8, 12))
  })

  test('zones follow one another', () => {
    expect([0, 1, 2, 3, 4].map((n) => zoneAt(n * ZONE_CHUNKS))).toEqual([
      'yard',
      'quay',
      'shed',
      'causeway',
      'yard',
    ])
  })

  test('obstacles stay inside their chunk and never overlap in a lane', () => {
    for (let index = 0; index < 400; index++) {
      const chunk = buildChunk(3, index)
      for (const lane of LANES) {
        const items = chunk.obstacles
          .filter((o) => o.lane === lane)
          .sort((a, b) => a.start - b.start)
        items.forEach((item, i) => {
          expect(item.start).toBeGreaterThanOrEqual(chunk.start)
          expect(item.end).toBeLessThanOrEqual(chunk.start + CHUNK_LENGTH)
          const next = items[i + 1]
          if (next) expect(next.start).toBeGreaterThanOrEqual(item.end - 0.001)
        })
      }
    }
  })
})

describe('player', () => {
  test('a barrier ends the run unless it is jumped', () => {
    expect(run([obstacle('barrier', 12, 0.7)], 2).player.dead).toBe(true)
    expect(run([obstacle('barrier', 12, 0.7)], 2, { 46: 'jump' }).player.dead).toBe(false)
  })

  test('a beam ends the run unless it is slid under', () => {
    expect(run([obstacle('beam', 12, 0.7)], 2).player.dead).toBe(true)
    expect(run([obstacle('beam', 12, 0.7)], 2, { 45: 'slide' }).player.dead).toBe(false)
  })

  test('a ramp leads on to the container roof', () => {
    const { player, highest } = run([obstacle('ramp', 6, 5), obstacle('container', 11, 12)], 3)
    expect(player.dead).toBe(false)
    expect(highest).toBeCloseTo(CONTAINER_HEIGHT, 1)
    expect(player.y).toBe(0)
  })

  test('brushing a container staggers first and ends the run the second time', () => {
    const wall = [obstacle('container', 2, 60, 1)]
    expect(run(wall, 1, { 30: 'right' }).events).toContain('stumble')
    expect(run(wall, 2, { 30: 'right' }).player.dead).toBe(false)
    expect(run(wall, 2, { 30: 'right', 70: 'right' }).player.dead).toBe(true)
  })

  test('speed rises and levels off', () => {
    expect(speedAt(0)).toBe(12)
    expect(speedAt(1e6)).toBeCloseTo(26, 3)
  })
})
