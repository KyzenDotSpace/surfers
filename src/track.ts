export const LANE_WIDTH = 2.9
export const CONTAINER_HEIGHT = 2.59
export const CONTAINER_LENGTH = 12.19
export const CHUNK_LENGTH = 60
export const ZONE_CHUNKS = 7

export type Lane = -1 | 0 | 1
export type Zone = 'yard' | 'quay' | 'shed' | 'causeway'
export type ObstacleKind = 'barrier' | 'beam' | 'container' | 'ramp' | 'carrier'
export type PickupKind = 'nut' | 'magnet' | 'helmet'

export interface Obstacle {
  kind: ObstacleKind
  lane: Lane
  start: number
  end: number
  seed: number
}

export interface Pickup {
  kind: PickupKind
  lane: Lane
  at: number
  height: number
}

export interface Chunk {
  index: number
  zone: Zone
  start: number
  obstacles: Obstacle[]
  pickups: Pickup[]
}

export const LANES: readonly Lane[] = [-1, 0, 1]
const ZONES: readonly Zone[] = ['yard', 'quay', 'shed', 'causeway']

export const zoneAt = (index: number): Zone =>
  ZONES[Math.floor(Math.max(0, index) / ZONE_CHUNKS) % ZONES.length] ?? 'yard'

export const isNight = (index: number): boolean =>
  Math.floor((index + ZONE_CHUNKS * 1.5) / (ZONE_CHUNKS * 4)) % 2 === 1

export function random(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const pick = <T>(roll: () => number, items: readonly T[]): T => {
  const item = items[Math.floor(roll() * items.length)]
  if (item === undefined) throw new Error('Cannot pick from an empty list')
  return item
}

const shuffled = (roll: () => number): Lane[] => {
  const lanes = [...LANES]
  for (let i = lanes.length - 1; i > 0; i--) {
    const j = Math.floor(roll() * (i + 1))
    const a = lanes[i] as Lane
    lanes[i] = lanes[j] as Lane
    lanes[j] = a
  }
  return lanes
}

export function buildChunk(seed: number, index: number): Chunk {
  const roll = random(Math.imul(seed ^ 0x9e3779b9, 31) + Math.imul(index + 1, 0x85ebca6b))
  const start = index * CHUNK_LENGTH
  const chunk: Chunk = { index, zone: zoneAt(index), start, obstacles: [], pickups: [] }
  if (index <= 0) return chunk

  const difficulty = Math.min(1, index / 40)
  const add = (kind: ObstacleKind, lane: Lane, at: number, length: number) =>
    chunk.obstacles.push({
      kind,
      lane,
      start: start + at,
      end: start + at + length,
      seed: Math.floor(roll() * 65536),
    })
  const line = (lane: Lane, from: number, count: number, height: number, arc = 0) => {
    for (let i = 0; i < count; i++) {
      const phase = count > 1 ? i / (count - 1) : 0.5
      chunk.pickups.push({
        kind: 'nut',
        lane,
        at: start + from + i * 1.9,
        height: height + Math.sin(phase * Math.PI) * arc,
      })
    }
  }

  const [a, b, c] = shuffled(roll) as [Lane, Lane, Lane]
  const pattern = roll()

  if (index > 2 && pattern < 0.3) {
    add('ramp', a, 6, 5)
    add('container', a, 11, CONTAINER_LENGTH)
    add('container', a, 11 + CONTAINER_LENGTH + 0.4, CONTAINER_LENGTH)
    add('container', b, 13, CONTAINER_LENGTH)
    add(roll() < 0.5 ? 'barrier' : 'beam', c, 20, 0.7)
    line(a, 13, 11, CONTAINER_HEIGHT + 0.9)
    if (roll() < 0.4 + difficulty * 0.4) add('barrier', b, 47, 0.7)
    line(c, 40, 6, 0.9)
  } else if (index > 3 && pattern < 0.5) {
    add('carrier', a, 34, 14)
    add(roll() < 0.5 ? 'barrier' : 'beam', b, 14, 0.7)
    if (roll() < difficulty) add('container', c, 30, CONTAINER_LENGTH)
    line(b, 22, 9, 0.9)
  } else if (pattern < 0.75) {
    add('barrier', a, 14, 0.7)
    add('beam', b, 14, 0.7)
    if (roll() < 0.3 + difficulty * 0.6) add('container', c, 10, CONTAINER_LENGTH)
    line(a, 9.5, 6, 0.9, 1.2)
    const next = pick(roll, LANES)
    for (const lane of LANES) {
      if (lane !== next) add(roll() < 0.5 ? 'barrier' : 'beam', lane, 44, 0.7)
      else if (roll() < difficulty) add('barrier', lane, 44, 0.7)
    }
    line(next, 39.5, 6, 0.9, 1.2)
  } else {
    add('container', a, 10, CONTAINER_LENGTH)
    add('container', b, 10 + roll() * 6, CONTAINER_LENGTH)
    line(c, 10, 8, 0.9)
    add('container', c, 42, CONTAINER_LENGTH)
    add('barrier', pick(roll, [a, b]), 45, 0.7)
    line(a, 38, 5, 0.9)
  }

  if (index > 4 && roll() < 0.16) {
    chunk.pickups.push({
      kind: roll() < 0.6 ? 'magnet' : 'helmet',
      lane: pick(roll, LANES),
      at: start + 57,
      height: 1.1,
    })
  }
  return chunk
}
