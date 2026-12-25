import { CONTAINER_HEIGHT, LANE_WIDTH, type Lane, type Obstacle } from './track.ts'

export type Action = 'left' | 'right' | 'jump' | 'slide'
export type PlayerEvent = 'jump' | 'slide' | 'land' | 'step' | 'stumble' | 'crash' | 'shield'

export const GRAVITY = 34
export const JUMP_SPEED = 11.6
export const SLIDE_TIME = 0.72
export const STAND_HEIGHT = 1.72
export const SLIDE_HEIGHT = 0.85
export const BARRIER_HEIGHT = 0.95
export const BEAM_CLEARANCE = 1.15
export const BEAM_TOP = 2.3
const LANE_TIME = 0.17
const STEP_UP = 0.55
const BUFFER = 0.22
const HALF_DEPTH = 0.22

export const speedAt = (distance: number): number => 12 + 14 * (1 - Math.exp(-distance / 1800))
export const carrierSpeed = 6

export interface Player {
  distance: number
  speed: number
  lane: Lane
  fromLane: Lane
  x: number
  y: number
  velocity: number
  grounded: boolean
  sliding: number
  stagger: number
  helmet: boolean
  dead: boolean
  buffered: Action | null
  bufferTime: number
  grace: number
}

export const createPlayer = (): Player => ({
  distance: 0,
  speed: 12,
  lane: 0,
  fromLane: 0,
  x: 0,
  y: 0,
  velocity: 0,
  grounded: true,
  sliding: 0,
  stagger: 0,
  helmet: false,
  dead: false,
  buffered: null,
  bufferTime: 0,
  grace: 0,
})

export const span = (obstacle: Obstacle, distance: number) => {
  if (obstacle.kind !== 'carrier') return obstacle
  const shift = Math.max(0, obstacle.start - distance) * (carrierSpeed / 26)
  return { start: obstacle.start + shift, end: obstacle.end + shift }
}

export const topAt = (obstacle: Obstacle, distance: number): number => {
  if (obstacle.kind === 'ramp') {
    const phase = (distance - obstacle.start) / (obstacle.end - obstacle.start)
    return CONTAINER_HEIGHT * Math.min(1, Math.max(0, phase))
  }
  if (obstacle.kind === 'container') return CONTAINER_HEIGHT
  if (obstacle.kind === 'carrier') return CONTAINER_HEIGHT + 1.35
  if (obstacle.kind === 'barrier') return BARRIER_HEIGHT
  return BEAM_TOP
}

const laneOf = (x: number): Lane => Math.max(-1, Math.min(1, Math.round(x / LANE_WIDTH))) as Lane

const over = (obstacle: Obstacle, distance: number, margin: number) => {
  const { start, end } = span(obstacle, distance)
  return distance > start - margin && distance < end + margin
}

export function press(player: Player, action: Action) {
  player.buffered = action
  player.bufferTime = BUFFER
}

function begin(player: Player, action: Action, emit: (event: PlayerEvent) => void): boolean {
  if (action === 'left' || action === 'right') {
    const next = player.lane + (action === 'left' ? -1 : 1)
    if (next < -1 || next > 1) return true
    player.fromLane = player.lane
    player.lane = next as Lane
    emit('step')
    return true
  }
  if (action === 'jump') {
    if (!player.grounded) return false
    player.velocity = JUMP_SPEED
    player.grounded = false
    player.sliding = 0
    emit('jump')
    return true
  }
  if (!player.grounded) player.velocity = Math.min(player.velocity, -18)
  player.sliding = SLIDE_TIME
  emit('slide')
  return true
}

function hit(player: Player, emit: (event: PlayerEvent) => void) {
  if (player.grace > 0) return
  if (player.helmet) {
    player.helmet = false
    player.grace = 1.4
    emit('shield')
    return
  }
  player.dead = true
  emit('crash')
}

export function step(
  player: Player,
  obstacles: readonly Obstacle[],
  delta: number,
  emit: (event: PlayerEvent) => void,
) {
  if (player.dead) return
  player.grace = Math.max(0, player.grace - delta)
  player.stagger = Math.max(0, player.stagger - delta)
  player.speed = speedAt(player.distance) * (player.stagger > 4.4 ? 0.8 : 1)

  if (player.buffered) {
    player.bufferTime -= delta
    if (begin(player, player.buffered, emit) || player.bufferTime <= 0) player.buffered = null
  }

  const wasOver = obstacles.filter((o) => over(o, player.distance, HALF_DEPTH))
  player.distance += player.speed * delta

  const target = player.lane * LANE_WIDTH
  const reach = (LANE_WIDTH / LANE_TIME) * delta
  const previousLane = laneOf(player.x)
  player.x += Math.max(-reach, Math.min(reach, target - player.x))
  const lane = laneOf(player.x)

  const near = obstacles.filter((o) => o.lane === lane && over(o, player.distance, HALF_DEPTH))

  if (lane !== previousLane && player.grace <= 0) {
    const wall = near.find(
      (o) =>
        (o.kind === 'container' || o.kind === 'carrier' || o.kind === 'ramp') &&
        wasOver.includes(o) &&
        topAt(o, player.distance) - player.y > STEP_UP,
    )
    if (wall) {
      if (player.stagger > 0) {
        hit(player, emit)
      } else {
        player.stagger = 5
        emit('stumble')
      }
      player.lane = previousLane
      player.x = previousLane * LANE_WIDTH + Math.sign(player.x) * 0.2
      return
    }
  }

  let floor = 0
  const height = player.sliding > 0 ? SLIDE_HEIGHT : STAND_HEIGHT
  for (const obstacle of near) {
    const top = topAt(obstacle, player.distance)
    if (obstacle.kind === 'beam') {
      if (player.y < BEAM_TOP - 0.25 && player.y + height > BEAM_CLEARANCE) hit(player, emit)
      else if (player.y >= BEAM_TOP - 0.25) floor = Math.max(floor, top)
      continue
    }
    if (player.y >= top - (obstacle.kind === 'barrier' ? 0.3 : STEP_UP))
      floor = Math.max(floor, top)
    else hit(player, emit)
  }
  if (player.dead) return

  player.sliding = Math.max(0, player.sliding - delta)
  if (player.grounded && floor < player.y - 0.35) player.grounded = false
  if (player.grounded) {
    player.y = floor
    return
  }
  player.velocity -= GRAVITY * delta
  player.y += player.velocity * delta
  if (player.y <= floor && player.velocity <= 0) {
    player.y = floor
    player.velocity = 0
    player.grounded = true
    emit('land')
  }
}
