import * as THREE from 'three'
import { Build } from './steel.ts'
import { CHUNK_LENGTH, CONTAINER_HEIGHT, random } from './track.ts'

const YELLOW = 0xc98a12
const DARK = 0x1b1e21
const GREY = 0x6d7376
const CONCRETE = 0x77756f
const BLUE = 0x1c4a63

export function yardCrane() {
  const build = new Build()
  const reach = 6.6
  const height = 17
  for (const x of [-reach, reach]) {
    for (const z of [-3.4, 3.4]) {
      build.box([0.62, height, 0.5], [x, height / 2 + 0.9, z], BLUE)
      build.box([0.9, 0.9, 1.9], [x, 1.1, z], YELLOW)
      for (const d of [-0.55, 0.55])
        build.add(
          new THREE.CylinderGeometry(0.62, 0.62, 0.5, 18)
            .rotateZ(Math.PI / 2)
            .translate(x, 0.62, z + d),
          0x111111,
        )
    }
    build.box([0.5, 0.6, 7.2], [x, 2.6, 0], BLUE)
    build.box([0.5, 0.6, 7.2], [x, height, 0], BLUE)
    build.girder([x, 3, -3.2], [x, 9.6, 3.2], 0.18, BLUE)
    build.girder([x, 9.6, 3.2], [x, height - 0.4, -3.2], 0.18, BLUE)
  }
  for (const z of [-2.6, 2.6]) {
    build.box([reach * 2 + 3, 1.25, 0.7], [0, height + 0.8, z], YELLOW)
    build.box([reach * 2 + 3, 0.06, 0.06], [0, height + 2.4, z * 1.25], GREY)
    for (let x = -8; x <= 8; x += 1.6)
      build.box([0.05, 1.1, 0.05], [x, height + 1.9, z * 1.25], GREY)
  }
  build.box([2.4, 0.9, 6.2], [-3.6, height + 1.8, 0], GREY)
  build.box([1.7, 2, 2], [-3.6, height - 1.6, 1.6], 0xaeb3b3)
  build.box([1.74, 1, 1.7], [-3.6, height - 1.7, 1.6], 0x0a1014)
  for (const x of [-4.6, -2.6])
    for (const z of [-2.2, 2.2]) build.tube([x, height + 1.4, z], [x, 9.4, z * 1.6], 0.025, DARK)
  build.box([2.4, 0.4, 7.6], [-3.6, 9.2, 0], YELLOW)
  build.box([2.5, 0.22, 0.4], [-3.6, 8.95, 3.7], DARK)
  build.box([2.5, 0.22, 0.4], [-3.6, 8.95, -3.7], DARK)
  return build.done()
}

export function shipCrane() {
  const build = new Build()
  const tall = 34
  for (const x of [-6.4, 6.6]) {
    for (const z of [-8, 8]) {
      build.box([1.3, tall, 1.3], [x, tall / 2, z], 0xb9bdbb)
      build.box([1.8, 1.4, 4.6], [x, 0.9, z], YELLOW)
    }
    build.box([1.1, 1.5, 17], [x, 11, 0], 0xb9bdbb)
    build.box([1.1, 1.3, 17], [x, tall, 0], 0xb9bdbb)
    build.girder([x, 12, -7.6], [x, tall - 1, 7.6], 0.5, 0xb9bdbb)
  }
  for (const z of [-8, 8]) {
    build.box([14, 1.5, 1.1], [0.1, 11, z], 0xb9bdbb)
    build.girder([-6.2, 12, z], [6.4, tall - 1, z], 0.5, 0xb9bdbb)
  }
  for (const z of [-2.4, 2.4]) {
    build.box([84, 1.6, 0.8], [21, tall + 1.8, z], 0xb0322a)
    for (let x = -18; x < 60; x += 6)
      build.girder([x, tall + 2.6, z], [x + 3, tall + 5, z], 0.2, 0xb0322a)
    build.box([80, 0.25, 0.25], [21, tall + 5, z], 0xb0322a)
  }
  for (const z of [-2.4, 2.4]) {
    build.girder([6.6, tall, z], [3, tall + 21, 0], 0.7, 0xb9bdbb)
    build.girder([-6.4, tall, z], [3, tall + 21, 0], 0.7, 0xb9bdbb)
    build.tube([3, tall + 21, 0], [40, tall + 2.8, z], 0.12, 0xb9bdbb)
    build.tube([3, tall + 21, 0], [60, tall + 2.8, z], 0.12, 0xb9bdbb)
  }
  build.box([9, 4.5, 6], [-11, tall + 5, 0], 0x8b9192)
  build.box([2.4, 0.4, 12], [23, 19, 0], YELLOW)
  for (const z of [-4, 4]) build.tube([23, 19, z], [23, tall + 1, z * 0.5], 0.05, DARK)
  return build.done()
}

export function shipHull(length: number) {
  const sections = 40
  const levels: [number, number][] = [
    [-6, 0.55],
    [-2.8, 0.86],
    [0.6, 0.97],
    [6, 1],
    [11.5, 1.02],
    [13, 1.03],
  ]
  const half = 15
  const outline = (t: number, level: number) => {
    const bow = Math.max(0, (t - 0.82) / 0.18)
    const stern = Math.max(0, (0.06 - t) / 0.06)
    const flare = 0.55 + 0.5 * (level / (levels.length - 1))
    return Math.max(0.01, (1 - bow ** (1.5 + flare)) * (1 - 0.25 * stern))
  }
  const positions: number[] = []
  const colors: number[] = []
  const navy = new THREE.Color(0x14283a)
  const red = new THREE.Color(0x6d1f19)
  const put = (t: number, level: number, side: number) => {
    const [y, wide] = levels[level] as [number, number]
    const rake = t > 0.9 ? (level / (levels.length - 1)) * (t - 0.9) * 90 : 0
    positions.push(
      side * half * wide * outline(t, level),
      y + (t > 0.88 ? (t - 0.88) * 18 * (level / 5) : 0),
      (0.5 - t) * length - rake,
    )
    const tint = y < 0.7 && level < 2 ? red : navy
    colors.push(tint.r, tint.g, tint.b)
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < sections; i++) {
      for (let k = 0; k < levels.length - 1; k++) {
        const a = i / sections
        const b = (i + 1) / sections
        const quad: [number, number][] = [
          [a, k],
          [b, k],
          [b, k + 1],
          [a, k],
          [b, k + 1],
          [a, k + 1],
        ]
        for (const [t, level] of side < 0 ? [...quad].reverse() : quad) put(t, level, side)
      }
    }
  }
  const skin = new THREE.BufferGeometry()
  skin.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  skin.computeVertexNormals()
  const build = new Build()
  build.add(skin, 0xffffff)
  skin.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  build.box([28, 0.4, length * 0.86], [0, 12.4, length * 0.05], 0x4d2a22)
  const aft = length * 0.36
  build.box([27, 24, 13], [0, 24, aft], 0xc9ccc8)
  build.box([33, 3.2, 9], [0, 37, aft - 1], 0xc9ccc8)
  build.box([32, 1.4, 9.2], [0, 37.3, aft - 1], 0x0b1216)
  build.box([8, 9, 8], [0, 40, aft + 9], BLUE)
  for (let y = 15; y < 35; y += 3) build.box([27.2, 0.9, 9], [0, y, aft], 0x11181c)
  build.tube([0, 38, aft - 2], [0, 50, aft - 2], 0.3, 0xc9ccc8)
  for (const y of [3.4, 5.6, 7.8, 10])
    build.box([0.05, 0.05, length * 0.72], [-15.06 - y * 0.012, y, length * 0.04], 0x1a3247)
  for (let z = -length * 0.31; z < length * 0.4; z += 7.5)
    build.box([0.05, 9.6, 0.06], [-15.12, 6.6, z], 0x1a3247)
  build.box([0.16, 0.34, length * 0.8], [-15.4, 12.9, length * 0.03], 0xc9ccc8)
  for (let z = -length * 0.28; z < length * 0.38; z += 15) {
    build.box([0.2, 0.7, 1.5], [-15.25, 12.1, z], 0x0a0c0e)
    build.tube([-15.2, 12, z], [-18.75, 2.1, z - 9], 0.06, 0xb9ab86)
    build.tube([-15.2, 12, z + 0.4], [-18.75, 2.1, z + 11], 0.06, 0xb9ab86)
  }
  for (let z = -length * 0.4; z < length * 0.45; z += 2.4)
    build.box([0.05, 1.1, 0.05], [-15.2, 13.4, z], 0xc9ccc8)
  for (const y of [13.4, 13.95])
    build.box([0.05, 0.05, length * 0.85], [-15.2, y, length * 0.03], 0xc9ccc8)
  return build.done()
}

export function mast() {
  const build = new Build()
  build.box([1.1, 1, 1.1], [0, 0.5, 0], CONCRETE)
  build.add(new THREE.CylinderGeometry(0.1, 0.2, 13, 12).translate(0, 7.4, 0), GREY)
  build.box([2.6, 0.12, 0.12], [0, 13.8, 0], GREY)
  for (const x of [-1, 0, 1]) build.box([0.6, 0.18, 0.5], [x, 13.98, 0], DARK)
  return build.done()
}

export function shedFrame(first: boolean, last: boolean) {
  const build = new Build()
  const wide = 11.5
  const tall = 9.5
  const roof = 13
  const long = CHUNK_LENGTH
  for (let z = -long / 2 + 3.75; z < long / 2; z += 7.5) {
    for (const x of [-wide, wide]) {
      build.box([0.45, tall, 0.14], [x, tall / 2, z - 0.2], GREY)
      build.box([0.45, tall, 0.14], [x, tall / 2, z + 0.2], GREY)
      build.box([0.1, tall, 0.4], [x, tall / 2, z], GREY)
      build.box([0.9, 0.9, 0.9], [x, 0.45, z], YELLOW)
    }
    build.box([wide * 2, 0.22, 0.24], [0, tall, z], GREY)
    build.girder([-wide, tall + 0.4, z], [0, roof, z], 0.24, GREY)
    build.girder([wide, tall + 0.4, z], [0, roof, z], 0.24, GREY)
    const steps = 8
    for (let i = 0; i < steps; i++) {
      const at = (n: number) => -wide + (n / steps) * wide * 2
      const top = (n: number) => roof - (Math.abs(at(n)) / wide) * (roof - tall - 0.4)
      build.girder([at(i), tall, z], [at(i + 1), top(i + 1), z], 0.1, GREY)
      build.girder([at(i), tall, z], [at(i), top(i), z], 0.1, GREY)
    }
  }
  for (const side of [-1, 1]) {
    const slope = Math.atan2(roof - tall - 0.4, wide)
    for (const [from, to] of [
      [0, 0.42],
      [0.56, 1.03],
    ] as const) {
      const panel = new THREE.BoxGeometry(((to - from) * wide) / Math.cos(slope), 0.06, long)
      panel.rotateZ(-side * slope)
      const middle = ((from + to) / 2) * wide
      panel.translate(side * middle, roof + 0.16 - (middle / wide) * (roof - tall - 0.4), 0)
      build.add(panel, 0x5b6164)
    }
    build.box([0.08, tall + 0.4, long], [side * (wide + 0.3), (tall + 0.4) / 2, 0], 0x56605f)
    for (let z = -long / 2 + 0.15; z < long / 2; z += 0.3)
      build.box(
        [0.09, tall - 1.7, 0.13],
        [side * (wide + 0.22), 1.9 + (tall - 1.7) / 2, z],
        0x748079,
      )
    build.box([0.5, 1.9, long], [side * (wide + 0.15), 0.95, 0], CONCRETE)
    build.box([0.54, 0.1, long], [side * (wide + 0.15), 1.92, 0], YELLOW)
    for (const y of [4.4, 7]) build.box([0.16, 0.2, long], [side * (wide + 0.12), y, 0], GREY)
    build.tube(
      [side * (wide - 0.35), 8.2, -long / 2],
      [side * (wide - 0.35), 8.2, long / 2],
      0.13,
      0x8c2a20,
    )
    build.tube(
      [side * (wide - 0.3), 7.8, -long / 2],
      [side * (wide - 0.3), 7.8, long / 2],
      0.06,
      GREY,
    )
    build.box([0.3, 0.08, long], [side * (wide - 0.5), 8.75, 0], 0x4b5053)
    for (const z of [-18.75, 11.25]) {
      build.box([0.2, 5.3, 5.6], [side * (wide - 0.12), 2.65, z], 0x2f4a57)
      for (let y = 0.2; y < 5.2; y += 0.28)
        build.box([0.06, 0.12, 5.3], [side * (wide - 0.24), y, z], 0x3e6070)
      for (const d of [-2.9, 2.9])
        build.box([0.34, 5.5, 0.26], [side * (wide - 0.14), 2.75, z + d], YELLOW)
      build.box([0.46, 0.5, 6.1], [side * (wide - 0.14), 5.55, z], DARK)
    }
    for (const z of [-3.75, 26.25]) {
      for (const d of [-3, 0, 3])
        for (const x of [wide - 0.6, wide - 1.8])
          build.box([0.1, 5.2, 0.1], [side * x, 2.6, z + d], 0x274b7a)
      for (const y of [1.7, 3.4, 5.1]) {
        for (const x of [wide - 0.6, wide - 1.8])
          build.box([0.06, 0.14, 6.1], [side * x, y, z], 0xc4601a)
        build.box([1.2, 0.04, 6], [side * (wide - 1.2), y + 0.09, z], 0x8a7a5e)
        for (let n = 0; n < 5; n++) {
          const size = 0.72 + ((n * 7 + Math.round(y * 3)) % 5) * 0.09
          build.box(
            [0.95, size, 1],
            [side * (wide - 1.2), y + 0.12 + size / 2, z - 2.35 + n * 1.18],
            [0x9a7748, 0x86663c, 0xa9b0ae, 0x7c5a36, 0x35506a][(n + Math.round(y)) % 5] as number,
          )
        }
      }
    }
    for (const x of [0.2, 0.5, 0.8])
      build.box([0.12, 0.2, long], [side * wide * x, roof - x * 3.1 - 0.05, 0], GREY)
  }
  for (const [shown, z] of [
    [first, long / 2],
    [last, -long / 2],
  ] as const) {
    if (!shown) continue
    for (const side of [-1, 1]) {
      build.box([8, tall + 1, 0.4], [side * 9.6, (tall + 1) / 2, z], 0x4d5b60)
      build.box([0.35, 7.4, 0.7], [side * 5.7, 3.7, z], YELLOW)
    }
    build.box([28, 6.4, 0.4], [0, 10.6, z], 0x4d5b60)
    build.box([11.8, 0.5, 0.7], [0, 7.4, z], YELLOW)
    build.box([28.4, 0.3, 0.9], [0, 13.9, z], DARK)
  }
  return build.done()
}

export function causewayDeck() {
  const build = new Build()
  const long = CHUNK_LENGTH
  for (const x of [-6.4, 6.4]) {
    build.box([0.5, 0.9, long], [x, 0.45, 0], CONCRETE)
    build.box([0.62, 0.14, long], [x, 0.95, 0], 0x8a8880)
    build.box([0.9, 4, long], [x * 1.05, -2.02, 0], CONCRETE)
    for (let z = -long / 2 + 1.5; z < long / 2; z += 3)
      build.box([0.07, 1.1, 0.07], [x, 1.5, z], GREY)
    for (const y of [1.4, 1.75, 2.05]) build.tube([x, y, -long / 2], [x, y, long / 2], 0.03, GREY)
  }
  for (const z of [-15, 15]) {
    for (const x of [-7.2, 7.2]) {
      build.box([0.55, 11.5, 0.55], [x, 4.6, z - 0.9], BLUE)
      build.box([0.55, 11.5, 0.55], [x, 4.6, z + 0.9], BLUE)
      for (let y = 0; y < 9; y += 2) build.girder([x, y, z - 0.9], [x, y + 2, z + 0.9], 0.14, BLUE)
    }
    for (const y of [9.2, 10.8])
      for (const d of [-0.9, 0.9]) build.box([15, 0.3, 0.3], [0, y, z + d], BLUE)
    for (let x = -7; x < 7; x += 2)
      for (const d of [-0.9, 0.9]) build.girder([x, 9.2, z + d], [x + 2, 10.8, z + d], 0.13, BLUE)
  }
  return build.done()
}

export function tetrapod() {
  const build = new Build()
  for (const way of [
    [0, 1, 0],
    [0.94, -0.33, 0],
    [-0.47, -0.33, 0.82],
    [-0.47, -0.33, -0.82],
  ]) {
    const leg = new THREE.CylinderGeometry(0.36, 0.62, 1.7, 12).translate(0, 0.8, 0)
    leg.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(...(way as [number, number, number])).normalize(),
      ),
    )
    build.add(leg, 0x6f6e69)
  }
  return build.done()
}

export function quayWall() {
  const build = new Build()
  const long = CHUNK_LENGTH
  build.box([1.1, 5, long], [8.1, -2.5, 0], CONCRETE)
  build.box([0.5, 0.32, long], [8.4, 0.16, 0], YELLOW)
  for (let z = -long / 2 + 5; z < long / 2; z += 10) {
    build.add(new THREE.CylinderGeometry(0.24, 0.3, 0.6, 16).translate(7.7, 0.3, z), 0x202326)
    build.add(new THREE.CylinderGeometry(0.4, 0.36, 0.2, 16).translate(7.7, 0.66, z), 0x202326)
    build.add(new THREE.CylinderGeometry(0.7, 0.7, 2.6, 14).translate(9.2, -1.4, z + 5), 0x111213)
  }
  for (const x of [-6.4, 6.6]) build.box([0.09, 0.03, long], [x, 0.015, 0], 0x5b5652)
  return build.done()
}

export function hazardBeam() {
  const build = new Build()
  for (const x of [-1.32, 1.32]) {
    build.box([0.16, 2.6, 0.2], [x, 1.3, 0], DARK)
    build.box([0.5, 0.12, 1.1], [x, 0.06, 0], DARK)
    build.girder([x, 0.1, 0.5], [x, 1.1, 0.05], 0.09, DARK)
  }
  const pieces = 9
  for (let i = 0; i < pieces; i++) {
    const wide = 2.5 / pieces
    build.box([wide, 0.44, 0.24], [-1.25 + wide * (i + 0.5), 1.42, 0], i % 2 ? 0x141414 : 0xd99a12)
  }
  build.box([2.6, 0.12, 0.36], [0, 1.72, 0], GREY)
  for (let x = -1.2; x < 1.1; x += 0.4) {
    build.girder([x, 1.76, 0], [x + 0.2, 2.28, 0], 0.045, GREY)
    build.girder([x + 0.2, 2.28, 0], [x + 0.4, 1.76, 0], 0.045, GREY)
  }
  build.box([2.6, 0.1, 0.24], [0, 2.32, 0], GREY)
  return build.done()
}

export function loadingRamp() {
  const build = new Build()
  const long = 5
  const slope = Math.atan2(CONTAINER_HEIGHT, long)
  const plate = new THREE.BoxGeometry(2.44, 0.09, Math.hypot(long, CONTAINER_HEIGHT))
  plate.rotateX(slope)
  build.add(plate.translate(0, CONTAINER_HEIGHT / 2 - 0.04, 0), 0x777c7d)
  for (let i = 1; i < 16; i++) {
    const t = i / 16
    build.box(
      [2.2, 0.035, 0.05],
      [0, t * CONTAINER_HEIGHT + 0.03, long / 2 - t * long],
      0x9aa0a0,
      slope,
    )
  }
  for (const x of [-1.18, 1.18]) {
    build.girder([x, 0.1, long / 2], [x, CONTAINER_HEIGHT + 0.06, -long / 2], 0.13, 0xd99a12)
    for (const t of [0.35, 0.65, 0.95])
      build.box(
        [0.11, t * CONTAINER_HEIGHT, 0.11],
        [x, (t * CONTAINER_HEIGHT) / 2, long / 2 - t * long],
        DARK,
      )
  }
  return build.done()
}

export function carrierBody() {
  const build = new Build()
  build.box([2.5, 0.5, 13.6], [0, 1.02, 0], 0xd8dad6)
  build.box([2.54, 0.16, 13.7], [0, 0.72, 0], DARK)
  for (const end of [-1, 1]) {
    build.box([2.5, 0.72, 0.8], [0, 0.72, end * 6.6], 0xd99a12)
    build.box([2.52, 0.2, 0.3], [0, 0.42, end * 6.95], DARK)
    for (const side of [-1, 1])
      for (const z of [3.2, 5])
        build.add(
          new THREE.CylinderGeometry(0.5, 0.5, 0.42, 20)
            .rotateZ(Math.PI / 2)
            .translate(side * 1.02, 0.5, end * z),
          0x0f0f10,
        )
  }
  return build.done()
}

export function hexNut() {
  const outline = new THREE.Shape()
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    if (i) outline.lineTo(Math.cos(a) * 0.3, Math.sin(a) * 0.3)
    else outline.moveTo(0.3, 0)
  }
  const bore = new THREE.Path()
  bore.absarc(0, 0, 0.155, 0, Math.PI * 2, true)
  outline.holes.push(bore)
  const geometry = new THREE.ExtrudeGeometry(outline, {
    depth: 0.13,
    bevelEnabled: true,
    bevelSize: 0.028,
    bevelThickness: 0.028,
    bevelSegments: 2,
    curveSegments: 10,
  })
  return geometry.translate(0, 0, -0.065)
}

export function magnet() {
  const build = new Build()
  build.add(new THREE.TorusGeometry(0.26, 0.09, 12, 24, Math.PI).translate(0, 0.02, 0), 0xb3231b)
  for (const x of [-0.26, 0.26]) {
    build.add(new THREE.CylinderGeometry(0.09, 0.09, 0.2, 14).translate(x, -0.08, 0), 0xb3231b)
    build.add(new THREE.CylinderGeometry(0.092, 0.092, 0.12, 14).translate(x, -0.24, 0), 0xd6d8d8)
  }
  return build.done()
}

export function helmet() {
  const build = new Build()
  build.add(
    new THREE.SphereGeometry(0.3, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.88, 0.86, 1.08),
    0xe4e6e2,
  )
  build.add(
    new THREE.CylinderGeometry(0.33, 0.35, 0.025, 30).scale(0.9, 1, 1.16).translate(0, 0, -0.03),
    0xe4e6e2,
  )
  build.box([0.07, 0.05, 0.6], [0, 0.235, 0], 0xe4e6e2)
  build.box([0.36, 0.07, 0.02], [0, 0.1, 0.3], 0xd9620f)
  return build.done()
}

export function drone() {
  const build = new Build()
  build.box([0.62, 0.2, 0.8], [0, 0, 0], 0x23272b)
  build.box([0.4, 0.14, 0.4], [0, 0.14, 0], 0xd99a12)
  build.add(new THREE.SphereGeometry(0.16, 18, 12).translate(0, -0.16, -0.3), 0x090a0b)
  for (const x of [-1, 1])
    for (const z of [-1, 1]) {
      build.girder([x * 0.25, 0, z * 0.3], [x * 0.85, 0.08, z * 0.85], 0.07, 0x23272b)
      build.add(
        new THREE.TorusGeometry(0.4, 0.025, 8, 28)
          .rotateX(Math.PI / 2)
          .translate(x * 0.85, 0.12, z * 0.85),
        0x23272b,
      )
    }
  return build.done()
}

export function skyline(seed: number) {
  const build = new Build()
  const roll = random(seed)
  for (let i = 0; i < 120; i++) {
    const x = (roll() - 0.5) * 1300
    const middle = Math.exp(-((x + 90) ** 2) / 60000)
    const tall = 14 + roll() * 26 + roll() ** 2 * 120 * middle
    const wide = 13 + roll() * 20
    const z = -roll() * 150
    build.box([wide, tall, wide], [x, tall / 2 - 4, z], 0x3a4048)
    if (tall > 45) {
      const step = tall * (0.12 + roll() * 0.16)
      build.box([wide * 0.68, step, wide * 0.68], [x, tall + step / 2 - 4, z], 0x3a4048)
      if (roll() < 0.6)
        build.box([wide * 0.36, step * 0.6, wide * 0.36], [x, tall + step * 1.3 - 4, z], 0x3a4048)
      if (roll() < 0.5) build.box([0.7, 18, 0.7], [x, tall + step * 1.6 + 4, z], 0x3a4048)
    } else {
      build.box([wide * 0.3, 3, wide * 0.3], [x + wide * 0.2, tall - 2.5, z], 0x3a4048)
    }
  }
  return build.done()
}

export function farCranes(seed: number) {
  const build = new Build()
  const roll = random(seed)
  for (let i = 0; i < 9; i++) {
    const x = (roll() - 0.5) * 760
    const z = roll() * 50
    for (const d of [-5, 5]) build.box([1.6, 46, 1.6], [x + d, 20, z], 0x55595c)
    build.box([64, 2, 2], [x + 12, 43, z], 0x55595c)
    build.girder([x - 5, 43, z], [x, 62, z], 1.2, 0x55595c)
    build.girder([x, 62, z], [x + 36, 44, z], 0.7, 0x55595c)
  }
  return build.done()
}
