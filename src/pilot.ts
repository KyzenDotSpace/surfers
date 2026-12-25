import { type Action, type Player, press, step } from './player.ts'
import type { Lane, Obstacle } from './track.ts'

const PLANS: readonly (readonly Action[])[] = [
  [],
  ['jump'],
  ['slide'],
  ['left'],
  ['right'],
  ['left', 'jump'],
  ['right', 'jump'],
  ['left', 'slide'],
  ['right', 'slide'],
  ['left', 'left'],
  ['right', 'right'],
]
const TICK = 1 / 60
const LOOK = 0.2

interface Node {
  player: Player
  first: Action | null
  cost: number
}

const advance = (player: Player, plan: readonly Action[], obstacles: readonly Obstacle[]) => {
  const next = { ...player }
  for (let i = 0; i < LOOK / TICK; i++) {
    const action = i % 6 === 0 ? plan[i / 6] : undefined
    if (action) press(next, action)
    step(next, obstacles, TICK, () => {})
  }
  return next
}

const keyOf = (player: Player) =>
  `${player.lane}:${Math.round(player.x * 2)}:${Math.round(player.y * 2)}:${player.grounded}:${player.sliding > 0}`

export function choose(
  player: Player,
  obstacles: readonly Obstacle[],
  wanted: Lane | null = null,
  depth = 9,
): Action | null | 'stuck' {
  const visible = obstacles.filter(
    (o) => o.end > player.distance - 3 && o.start < player.distance + 90,
  )
  let nodes: Node[] = [{ player, first: null, cost: 0 }]
  for (let level = 0; level < depth; level++) {
    const best = new Map<string, Node>()
    for (const node of nodes) {
      for (const plan of PLANS) {
        const next = advance(node.player, plan, visible)
        if (next.dead || next.stagger > node.player.stagger) continue
        const cost = node.cost + plan.length + (wanted !== null && next.lane !== wanted ? 0.4 : 0)
        const key = keyOf(next)
        const known = best.get(key)
        if (known && known.cost <= cost) continue
        best.set(key, {
          player: next,
          first: level === 0 ? (plan[0] ?? null) : node.first,
          cost,
        })
      }
    }
    nodes = [...best.values()]
    if (nodes.length === 0) return 'stuck'
  }
  return nodes.reduce((a, b) => (b.cost < a.cost ? b : a)).first
}
