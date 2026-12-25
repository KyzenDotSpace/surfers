import * as THREE from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import barrelUrl from './assets/props/barrel.glb?url'
import plainUrl from './assets/props/barrier-plain.glb?url'
import stripedUrl from './assets/props/barrier-striped.glb?url'
import crateUrl from './assets/props/crate.glb?url'
import lampUrl from './assets/props/lamp.glb?url'
import lifebuoyUrl from './assets/props/lifebuoy.glb?url'
import tyreUrl from './assets/props/tyre.glb?url'
import { inAir } from './atmosphere.ts'
import { createGroundMaterial, type Reflection } from './ground.ts'
import { BARRIER_HEIGHT, span } from './player.ts'
import { containerGeometry, steelMaterial, towerMaterial } from './steel.ts'
import * as shapes from './structures.ts'
import {
  buildChunk,
  CHUNK_LENGTH,
  type Chunk,
  CONTAINER_HEIGHT,
  CONTAINER_LENGTH,
  isNight,
  LANE_WIDTH,
  type Obstacle,
  type Pickup,
  random,
  ZONE_CHUNKS,
} from './track.ts'

const PAINTS = [
  0x7c2f22, 0x1f3f5c, 0x2d5f58, 0xa8611c, 0x8d9290, 0x31553a, 0xc2beb1, 0x5a2430, 0x23618a,
  0x3b4146,
]
const LAMP_COLOR = new THREE.Color(1, 0.62, 0.3)

interface Placement {
  matrix: THREE.Matrix4
  color: number
}

interface Loaded {
  chunk: Chunk
  group: THREE.Group
  containers: Placement[]
  pods: THREE.Matrix4[]
  props: { name: string; matrix: THREE.Matrix4 }[]
  lamps: THREE.Vector3[]
  carriers: { obstacle: Obstacle; group: THREE.Group }[]
  pickups: { item: Pickup; taken: boolean }[]
}

export const prepareLoader = () => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)

const shadowed = (mesh: THREE.Mesh) => {
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

function glowTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const pen = canvas.getContext('2d')
  if (!pen) throw new Error('Canvas is unavailable')
  const fade = pen.createRadialGradient(64, 64, 0, 64, 64, 64)
  fade.addColorStop(0, 'rgba(255,255,255,1)')
  fade.addColorStop(0.12, 'rgba(255,255,255,0.42)')
  fade.addColorStop(0.4, 'rgba(255,255,255,0.09)')
  fade.addColorStop(1, 'rgba(255,255,255,0)')
  pen.fillStyle = fade
  pen.fillRect(0, 0, 128, 128)
  return new THREE.CanvasTexture(canvas)
}

function shipName() {
  const canvas = document.createElement('canvas')
  canvas.width = 2048
  canvas.height = 256
  const pen = canvas.getContext('2d')
  if (!pen) throw new Error('Canvas is unavailable')
  pen.fillStyle = '#d8dad4'
  pen.font = '800 230px "Barlow Condensed", sans-serif'
  pen.textAlign = 'center'
  pen.textBaseline = 'middle'
  pen.letterSpacing = '36px'
  pen.fillText('OSTARA MERIDIAN', 1024, 136, 2000)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  return inAir(new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.6 }))
}

export class World {
  readonly root = new THREE.Group()
  readonly loaded = new Map<number, Loaded>()
  private seed = 1
  private readonly ahead: number
  private readonly steel = steelMaterial('plain')
  private readonly ground: THREE.Material
  private readonly containers: THREE.InstancedMesh
  private readonly distant: THREE.InstancedMesh
  private readonly blockers: THREE.InstancedMesh
  private readonly pods: THREE.InstancedMesh
  private readonly nuts: THREE.InstancedMesh
  private readonly lights: THREE.PointLight[]
  private readonly glow: THREE.Points
  private readonly glowMaterial: THREE.PointsMaterial
  private readonly lampHead = new THREE.MeshBasicMaterial({ color: 0xffffff })
  private readonly skylight = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
  })
  private readonly shaft: THREE.ShaderMaterial
  private readonly shapes: Record<string, THREE.BufferGeometry>
  private readonly pickupMeshes: Record<'magnet' | 'helmet', THREE.InstancedMesh>
  private readonly skyline: THREE.Mesh
  private readonly namePlate = new THREE.PlaneGeometry(40, 5)
  private readonly nameMaterial = shipName()
  private readonly props = new Map<string, { mesh: THREE.InstancedMesh; own: THREE.Matrix4 }[]>()
  private readonly sizes = new Map<string, THREE.Vector3>()

  constructor(reflection: Reflection, ahead: number, night: { value: number }) {
    this.ahead = ahead
    this.ground = createGroundMaterial(reflection)
    this.containers = new THREE.InstancedMesh(containerGeometry(), steelMaterial('container'), 900)
    this.distant = new THREE.InstancedMesh(
      containerGeometry(CONTAINER_LENGTH, false),
      this.containers.material,
      900,
    )
    this.blockers = new THREE.InstancedMesh(
      new THREE.BoxGeometry(2.24, CONTAINER_HEIGHT - 0.2, CONTAINER_LENGTH - 0.2).translate(
        0,
        CONTAINER_HEIGHT / 2,
        0,
      ),
      new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }),
      900,
    )
    this.pods = new THREE.InstancedMesh(shapes.tetrapod(), this.steel, 700)
    const brass = inAir(
      new THREE.MeshStandardMaterial({
        color: 0xe0a13a,
        metalness: 1,
        roughness: 0.2,
        emissive: 0x5a2c04,
        emissiveIntensity: 0.55,
      }),
    )
    this.nuts = new THREE.InstancedMesh(shapes.hexNut(), brass, 260)
    this.pickupMeshes = {
      magnet: new THREE.InstancedMesh(shapes.magnet(), this.steel, 8),
      helmet: new THREE.InstancedMesh(shapes.helmet(), this.steel, 8),
    }
    for (const mesh of [
      this.containers,
      this.distant,
      this.blockers,
      this.pods,
      this.nuts,
      ...Object.values(this.pickupMeshes),
    ]) {
      mesh.frustumCulled = false
      mesh.count = 0
      shadowed(mesh)
      this.root.add(mesh)
    }
    this.containers.castShadow = false
    this.distant.castShadow = false
    this.blockers.receiveShadow = false
    this.shapes = {
      yardCrane: shapes.yardCrane(),
      shipCrane: shapes.shipCrane(),
      ship: shapes.shipHull(200),
      mast: shapes.mast(),
      shed: shapes.shedFrame(false, false),
      shedFirst: shapes.shedFrame(true, false),
      shedLast: shapes.shedFrame(false, true),
      causeway: shapes.causewayDeck(),
      quay: shapes.quayWall(),
      beam: shapes.hazardBeam(),
      ramp: shapes.loadingRamp(),
      carrier: shapes.carrierBody(),
    }
    this.lights = Array.from({ length: 5 }, () => {
      const light = new THREE.PointLight(LAMP_COLOR, 0, 34, 1.7)
      this.root.add(light)
      return light
    })
    this.glowMaterial = new THREE.PointsMaterial({
      map: glowTexture(),
      color: LAMP_COLOR,
      size: 9,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    this.glow = new THREE.Points(new THREE.BufferGeometry(), this.glowMaterial)
    this.glow.frustumCulled = false
    this.shaft = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uColor: { value: new THREE.Color() } },
      vertexShader:
        'varying vec2 vAt; void main() { vAt = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader:
        'varying vec2 vAt; uniform vec3 uColor; void main() { float edge = smoothstep(0.0, 0.3, vAt.x) * smoothstep(1.0, 0.7, vAt.x); gl_FragColor = vec4(uColor * edge * pow(vAt.y, 1.6), 1.0); }',
    })
    this.skyline = new THREE.Mesh(shapes.skyline(4), towerMaterial(night))
    const cranes = new THREE.Mesh(shapes.farCranes(4), this.steel)
    cranes.position.z = 90
    cranes.frustumCulled = false
    this.skyline.add(cranes)
    this.skyline.frustumCulled = false
    this.root.add(this.glow, this.skyline)
  }

  async load() {
    const loader = prepareLoader()
    const urls = {
      barrel: barrelUrl,
      plain: plainUrl,
      striped: stripedUrl,
      crate: crateUrl,
      lamp: lampUrl,
      lifebuoy: lifebuoyUrl,
      tyre: tyreUrl,
    }
    const known = new Map<THREE.Material, THREE.Material>()
    await Promise.all(
      Object.entries(urls).map(async ([name, url]) => {
        const { scene } = await loader.loadAsync(url)
        scene.traverse((node) => {
          if (!(node instanceof THREE.Mesh)) return
          shadowed(node)
          const material = node.material as THREE.MeshStandardMaterial
          if (!known.has(material)) {
            material.roughness *= 0.7
            if (material instanceof THREE.MeshPhysicalMaterial && material.transmission > 0) {
              material.transmission = 0
              material.transparent = false
              material.emissive.copy(LAMP_COLOR)
              material.emissiveIntensity = 2.4
            }
            known.set(material, inAir(material))
          }
        })
        scene.updateMatrixWorld(true)
        this.sizes.set(name, new THREE.Box3().setFromObject(scene).getSize(new THREE.Vector3()))
        const parts: { mesh: THREE.InstancedMesh; own: THREE.Matrix4 }[] = []
        scene.traverse((node) => {
          if (!(node instanceof THREE.Mesh)) return
          const mesh = new THREE.InstancedMesh(node.geometry, node.material, 260)
          mesh.count = 0
          mesh.frustumCulled = false
          shadowed(mesh)
          this.root.add(mesh)
          parts.push({ mesh, own: node.matrixWorld.clone() })
        })
        this.props.set(name, parts)
      }),
    )
  }

  reset(seed: number) {
    this.seed = seed
    for (const entry of this.loaded.values()) this.root.remove(entry.group)
    this.loaded.clear()
  }

  private shape(name: string, x = 0, y = 0, z = 0) {
    const mesh = shadowed(new THREE.Mesh(this.shapes[name], this.steel))
    mesh.position.set(x, y, z)
    return mesh
  }

  private create(index: number): Loaded {
    const chunk = buildChunk(this.seed, index)
    const roll = random(this.seed * 977 + index * 131 + 7)
    const group = new THREE.Group()
    const middle = -(chunk.start + CHUNK_LENGTH / 2)
    const containers: Placement[] = []
    const pods: THREE.Matrix4[] = []
    const props: Loaded['props'] = []
    const prop = (
      name: string,
      x: number,
      y: number,
      z: number,
      turn = 0,
      scale = new THREE.Vector3(1, 1, 1),
    ) =>
      props.push({
        name,
        matrix: new THREE.Matrix4().compose(
          new THREE.Vector3(x, y, z),
          new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn),
          scale,
        ),
      })
    const even = (size: number) => new THREE.Vector3(size, size, size)
    const lamps: THREE.Vector3[] = []
    const carriers: Loaded['carriers'] = []
    const within = Math.max(0, index) % ZONE_CHUNKS

    const paint = () => PAINTS[Math.floor(roll() * PAINTS.length)] as number
    const container = (x: number, y: number, z: number, color = paint(), turn = 0) =>
      containers.push({
        matrix: new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z),
        color,
      })
    const stacks = (side: number, near: number, columns: number, low: number, high: number) => {
      for (let column = 0; column < columns; column++) {
        for (let row = 0; row < 4; row++) {
          if (row === 3 && column === 0) continue
          const tall = Math.round(low + roll() * (high - low)) + Math.min(column, 1)
          const z = middle + CHUNK_LENGTH / 2 - 8 - row * 14.4
          for (let level = 0; level < tall; level++)
            container(
              side * (near + column * 2.62) + (roll() - 0.5) * 0.06,
              level * (CONTAINER_HEIGHT + 0.02),
              z + (roll() - 0.5) * 0.1,
              paint(),
              roll() < 0.4 ? Math.PI : 0,
            )
        }
      }
    }
    const lampPost = (x: number, z: number) => {
      group.add(this.shape('mast', x, 0, z))
      const head = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.05, 0.42), this.lampHead)
      head.position.set(x, 13.86, z)
      group.add(head)
      lamps.push(new THREE.Vector3(x, 13.6, z))
    }
    const floor = (left: number, right: number) => {
      const plane = new THREE.PlaneGeometry(right - left, CHUNK_LENGTH, 1, 1).rotateX(-Math.PI / 2)
      plane.translate((left + right) / 2, 0, middle)
      const at = plane.getAttribute('position')
      const uv = plane.getAttribute('uv')
      for (let i = 0; i < at.count; i++) uv.setXY(i, at.getX(i) / 3.4, at.getZ(i) / 3.4)
      const mesh = new THREE.Mesh(plane, this.ground)
      mesh.receiveShadow = true
      mesh.layers.set(1)
      group.add(mesh)
    }

    if (chunk.zone === 'yard') {
      floor(-40, 40)
      stacks(-1, 7.7, 4, 2, 5)
      stacks(1, 7.7, 4, index <= 0 ? 1 : 1.6, 4.4)
      if (within % 2 === 1) group.add(this.shape('yardCrane', 0, 0, middle + 4))
      lampPost(within % 2 ? -7.6 : 7.6, middle - CHUNK_LENGTH / 2 + 7.5)
    } else if (chunk.zone === 'quay') {
      floor(-40, 8.6)
      stacks(-1, 9.3, 4, 1.6, 4.6)
      group.add(this.shape('quay', 0, 0, middle))
      if (within % 3 === 1) group.add(this.shape('shipCrane', 0, 0, middle))
      if (within % 4 === 1) {
        const ship = this.shape('ship', 26.5, -1.4, middle - 80)
        group.add(ship)
        const name = new THREE.Mesh(this.namePlate, this.nameMaterial)
        name.position.set(11.05, 7.6, middle - 80 + 52)
        name.rotation.y = -Math.PI / 2
        group.add(name)
        for (let bay = 0; bay < 8; bay++)
          for (let column = 0; column < 10; column++) {
            const tall = 1 + Math.floor(roll() * 5)
            for (let level = 0; level < tall; level++)
              if (column < 3 || level === tall - 1)
                container(
                  26.5 - 11.8 + column * 2.6,
                  11.3 + level * 2.6,
                  middle - 80 + 48 - bay * 14.2,
                )
          }
      }
      lampPost(-7.4, middle - 20)
    } else if (chunk.zone === 'shed') {
      floor(-13, 13)
      const kind = within === 0 ? 'shedFirst' : within === ZONE_CHUNKS - 1 ? 'shedLast' : 'shed'
      group.add(this.shape(kind, 0, 0, middle))
      for (const side of [-1, 1]) {
        const strip = new THREE.Mesh(new THREE.PlaneGeometry(1.7, CHUNK_LENGTH), this.skylight)
        strip.rotation.x = Math.PI / 2
        strip.position.set(side * 5.63, 11.75, middle)
        group.add(strip)
        const beams: THREE.BufferGeometry[] = []
        for (let z = -26; z < 30; z += 7.5)
          beams.push(
            new THREE.PlaneGeometry(3.4, 11.6)
              .rotateZ(side * 0.16)
              .rotateY(side * 0.5)
              .translate(side * 4.7, 5.9, middle + z),
          )
        const shafts = new THREE.Mesh(mergeGeometries(beams), this.shaft)
        shafts.layers.set(1)
        group.add(shafts)
        for (let z = -27; z < 28; z += 3.2) {
          const at = roll()
          const x = side * (7.4 + roll() * 2.2)
          if (at < 0.4) {
            prop('crate', x, 0, middle + z, roll() * 0.6, even(1.9))
            if (roll() < 0.6) prop('crate', x + 0.1, 0.62, middle + z, roll(), even(1.6))
          } else if (at < 0.75) {
            for (let n = 0; n < 3; n++)
              prop('barrel', x + (n % 2) * 0.7, 0, middle + z + n * 0.45, roll() * 6, even(1.15))
          } else prop('tyre', x, 0.3, middle + z, roll() * 6, even(1.3))
        }
      }
      for (const z of [-22, -7, 8, 23]) {
        for (const x of [-3, 3]) {
          prop('lamp', x, 7.1, middle + z, 0, even(1.7))
          lamps.push(new THREE.Vector3(x, 7, middle + z))
        }
      }
    } else {
      floor(-6.4, 6.4)
      group.add(this.shape('causeway', 0, 0, middle))
      for (const side of [-1, 1])
        for (let i = 0; i < 44; i++) {
          const turn = new THREE.Quaternion().setFromEuler(
            new THREE.Euler(roll() * 6, roll() * 6, roll() * 6),
          )
          const out = roll() * 5
          pods.push(
            new THREE.Matrix4().compose(
              new THREE.Vector3(side * (8 + out), -1.2 - out * 0.42, middle - 30 + roll() * 60),
              turn,
              new THREE.Vector3().setScalar(0.85 + roll() * 0.35),
            ),
          )
        }
      for (const z of [-15, 15]) {
        const head = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.06, 0.4), this.lampHead)
        head.position.set(0, 9, middle + z)
        group.add(head)
        lamps.push(new THREE.Vector3(0, 8.9, middle + z))
      }
      prop('lifebuoy', -6.1, 1.3, middle + 5, Math.PI / 2)
    }

    for (const obstacle of chunk.obstacles) {
      const x = obstacle.lane * LANE_WIDTH
      const z = -(obstacle.start + obstacle.end) / 2
      if (obstacle.kind === 'container') {
        container(x, 0, z, PAINTS[obstacle.seed % PAINTS.length])
      } else if (obstacle.kind === 'ramp') {
        group.add(this.shape('ramp', x, 0, z))
      } else if (obstacle.kind === 'beam') {
        group.add(this.shape('beam', x, 0, z))
      } else if (obstacle.kind === 'barrier') {
        const name = obstacle.seed % 3 ? 'striped' : 'plain'
        const size = this.sizes.get(name) ?? new THREE.Vector3(1, 1, 1)
        const wide = size.x > size.z
        const across = 2.5 / Math.max(size.x, size.z)
        const scale = new THREE.Vector3(
          wide ? across : 1,
          BARRIER_HEIGHT / size.y,
          wide ? 1 : across,
        )
        prop(name, x, 0, z, wide ? 0 : Math.PI / 2, scale)
      } else {
        const carrier = new THREE.Group()
        carrier.position.set(x, 0, z)
        carrier.add(this.shape('carrier'))
        const load = shadowed(
          new THREE.Mesh(this.containers.geometry, this.containers.material as THREE.Material),
        )
        const tinted = load.geometry.clone()
        const colors = tinted.getAttribute('color').clone()
        const tint = new THREE.Color(PAINTS[obstacle.seed % PAINTS.length])
        for (let i = 0; i < colors.count; i++)
          colors.setXYZ(
            i,
            colors.getX(i) * tint.r,
            colors.getY(i) * tint.g,
            colors.getZ(i) * tint.b,
          )
        tinted.setAttribute('color', colors)
        load.geometry = tinted
        load.position.y = 1.32
        carrier.add(load)
        for (const side of [-0.85, 0.85]) {
          const lamp = new THREE.Mesh(
            new THREE.BoxGeometry(0.42, 0.14, 0.05),
            new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 8.6, 7.6) }),
          )
          lamp.position.set(side, 0.74, 7.03)
          carrier.add(lamp)
        }
        group.add(carrier)
        carriers.push({ obstacle, group: carrier })
      }
    }
    this.root.add(group)
    return {
      chunk,
      group,
      containers,
      pods,
      props,
      lamps,
      carriers,
      pickups: chunk.pickups.map((item) => ({ item, taken: false })),
    }
  }

  private refresh(index: number) {
    let boxes = 0
    let far = 0
    let all = 0
    let stones = 0
    const lamps: number[] = []
    const tint = new THREE.Color()
    for (const entry of this.loaded.values()) {
      for (const { matrix, color } of entry.containers) {
        const close =
          entry.chunk.index <= index + 1 &&
          Math.abs(matrix.elements[12] ?? 0) < 9 &&
          (matrix.elements[13] ?? 0) < 9
        const mesh = close ? this.containers : this.distant
        const slot = close ? boxes++ : far++
        if (all < 900 && entry.chunk.index <= index + 2) this.blockers.setMatrixAt(all++, matrix)
        if (slot >= 900) continue
        mesh.setMatrixAt(slot, matrix)
        mesh.setColorAt(slot, tint.setHex(color))
      }
      for (const matrix of entry.pods) if (stones < 700) this.pods.setMatrixAt(stones++, matrix)
      for (const lamp of entry.lamps) lamps.push(lamp.x, lamp.y, lamp.z)
    }
    const used = new Map<string, number>()
    const placed = new THREE.Matrix4()
    for (const entry of this.loaded.values())
      for (const { name, matrix } of entry.chunk.index <= index + 3 ? entry.props : []) {
        const slot = used.get(name) ?? 0
        if (slot >= 260) continue
        used.set(name, slot + 1)
        for (const { mesh, own } of this.props.get(name) ?? [])
          mesh.setMatrixAt(slot, placed.multiplyMatrices(matrix, own))
      }
    for (const [name, parts] of this.props)
      for (const { mesh } of parts) {
        mesh.count = used.get(name) ?? 0
        mesh.instanceMatrix.needsUpdate = true
      }
    this.containers.count = Math.min(boxes, 900)
    this.distant.count = Math.min(far, 900)
    this.blockers.count = all
    this.blockers.instanceMatrix.needsUpdate = true
    this.distant.instanceMatrix.needsUpdate = true
    if (this.distant.instanceColor) this.distant.instanceColor.needsUpdate = true
    this.pods.count = stones
    this.containers.instanceMatrix.needsUpdate = true
    if (this.containers.instanceColor) this.containers.instanceColor.needsUpdate = true
    this.pods.instanceMatrix.needsUpdate = true
    this.glow.geometry.dispose()
    this.glow.geometry = new THREE.BufferGeometry().setAttribute(
      'position',
      new THREE.Float32BufferAttribute(lamps, 3),
    )
  }

  obstaclesNear(distance: number): Obstacle[] {
    const index = Math.floor(distance / CHUNK_LENGTH)
    return [index - 1, index, index + 1, index + 2].flatMap(
      (i) => this.loaded.get(i)?.chunk.obstacles ?? [],
    )
  }

  indoorAt(distance: number): number {
    const zone = (d: number) =>
      this.loaded.get(Math.floor(d / CHUNK_LENGTH))?.chunk.zone === 'shed' ? 1 : 0
    return (zone(distance - 4) + zone(distance) + zone(distance + 5) + zone(distance + 10)) / 4
  }

  update(distance: number, time: number, night: number, indoor: number, budget = 1) {
    const index = Math.floor(distance / CHUNK_LENGTH)
    let changed = false
    for (const [key, entry] of this.loaded) {
      if (key >= index - 1 && key <= index + this.ahead) continue
      this.root.remove(entry.group)
      for (const carrier of entry.carriers)
        (carrier.group.children[1] as THREE.Mesh).geometry.dispose()
      this.loaded.delete(key)
      changed = true
    }
    for (let key = index - 1; key <= index + this.ahead && budget > 0; key++) {
      if (this.loaded.has(key)) continue
      this.loaded.set(key, this.create(key))
      budget--
      changed = true
    }
    if (changed) this.refresh(index)

    let nuts = 0
    const special = { magnet: 0, helmet: 0 }
    const matrix = new THREE.Matrix4()
    const turn = new THREE.Quaternion()
    const up = new THREE.Vector3(0, 1, 0)
    const place = new THREE.Vector3()
    const size = new THREE.Vector3()
    for (const entry of this.loaded.values()) {
      for (const { obstacle, group } of entry.carriers) {
        const now = span(obstacle, distance)
        group.position.z = -(now.start + now.end) / 2
      }
      for (const { item, taken } of entry.pickups) {
        if (taken || item.at < distance - 4 || item.at > distance + 130) continue
        turn.setFromAxisAngle(up, time * 2.6 + item.at * 0.35)
        place.set(
          item.lane * LANE_WIDTH,
          item.height + Math.sin(time * 3 + item.at) * 0.05,
          -item.at,
        )
        const mesh = item.kind === 'nut' ? this.nuts : this.pickupMeshes[item.kind]
        const slot = item.kind === 'nut' ? nuts++ : special[item.kind]++
        if (slot < mesh.instanceMatrix.count)
          mesh.setMatrixAt(
            slot,
            matrix.compose(place, turn, size.setScalar(item.kind === 'nut' ? 1 : 1.5)),
          )
      }
    }
    this.nuts.count = Math.min(nuts, 260)
    this.nuts.instanceMatrix.needsUpdate = true
    for (const kind of ['magnet', 'helmet'] as const) {
      this.pickupMeshes[kind].count = Math.min(special[kind], 8)
      this.pickupMeshes[kind].instanceMatrix.needsUpdate = true
    }

    const lit = Math.max(night, indoor * 0.75, 0.22)
    this.lampHead.color.copy(LAMP_COLOR).multiplyScalar(2 + lit * 14)
    this.glowMaterial.color.copy(LAMP_COLOR).multiplyScalar(lit * 1.1)
    this.skylight.color.setRGB(0.8, 0.9, 1).multiplyScalar(night > 0.5 ? 0.05 : 2.6)
    this.shaft.uniforms.uColor?.value
      .setRGB(0.5, 0.6, 0.75)
      .multiplyScalar(night > 0.5 ? 0.012 : 0.085)
    const near = [...this.loaded.values()]
      .flatMap((entry) => entry.lamps)
      .filter((lamp) => -lamp.z > distance - 8)
      .sort((a, b) => b.z - a.z)
    this.lights.forEach((light, i) => {
      const lamp = near[i]
      light.intensity = lamp ? (lamp.y > 10 ? 900 : 330) * Math.max(night, indoor * 0.9) : 0
      if (lamp) light.position.copy(lamp)
    })
    this.skyline.position.set(-40, 0, -distance - 620)
  }
}

export const nightAt = (distance: number) => isNight(Math.floor(distance / CHUNK_LENGTH))
export { CONTAINER_LENGTH }
