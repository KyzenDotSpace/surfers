import '@fontsource/barlow-condensed/600.css'
import '@fontsource/barlow-condensed/700.css'
import '@fontsource/barlow-condensed/800.css'
import './style.css'
import { registerSW } from 'virtual:pwa-register'
import * as THREE from 'three'
import { air, inAir } from './atmosphere.ts'
import { createSea, Reflection } from './ground.ts'
import { Picture } from './picture.ts'
import { choose } from './pilot.ts'
import { type Action, createPlayer, press, step } from './player.ts'
import { Runner } from './runner.ts'
import { createSky } from './sky.ts'
import { Sound } from './sound.ts'
import { Spray } from './spray.ts'
import { drone as droneShape } from './structures.ts'
import { surfacesReady } from './textures.ts'
import { CHUNK_LENGTH, LANE_WIDTH, ZONE_CHUNKS } from './track.ts'
import { nightAt, World } from './world.ts'

type Screen = 'loading' | 'ready' | 'running' | 'paused' | 'over'

const find = <T extends HTMLElement>(id: string) => {
  const element = document.getElementById(id)
  if (!element) throw new Error(`Missing #${id}`)
  return element as T
}
const query = new URLSearchParams(location.search)
const touch = matchMedia('(pointer: coarse)').matches
const fine = query.get('quality') ? query.get('quality') !== 'low' : !touch
const best = { value: Number(localStorage.getItem('best') ?? 0) }

const renderer = new THREE.WebGLRenderer({
  canvas: find<HTMLCanvasElement>('view'),
  antialias: false,
  powerPreference: 'high-performance',
})
renderer.shadowMap.enabled = true
renderer.shadowMap.autoUpdate = false
renderer.shadowMap.type = THREE.PCFShadowMap
renderer.info.autoReset = false
const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 1100)
camera.layers.enable(1)
const reflection = new Reflection(360)
const sound = new Sound()
const runner = new Runner()

let screen: Screen = 'loading'
let player = createPlayer()
let nuts = 0
let chain = 0
let magnet = 0
let elapsed = 0
let shake = 0
let height = 0
let scale = Number(query.get('scale')) || Math.min(devicePixelRatio, fine ? 1.5 : 1.1)

const show = (next: Screen) => {
  screen = next
  document.body.dataset.screen = next
}

await document.fonts.load('800 150px "Barlow Condensed"')
const sky = await createSky(renderer, scene)
const world = new World(reflection, fine ? 5 : 3, sky.uniforms.uBlend)
const sea = createSea(sky)
scene.add(world.root, runner.root, sea)

const drone = new THREE.Group()
const droneBody = new THREE.Mesh(
  droneShape(),
  inAir(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 })),
)
const beam = new THREE.SpotLight(0xdfeaff, 0, 40, 0.3, 0.5, 1.2)
drone.add(droneBody, beam, beam.target)
scene.add(drone)

const drops = fine ? 2600 : 900
const rain = new THREE.LineSegments(
  new THREE.BufferGeometry(),
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: air.uTime,
      uIndoor: air.uIndoor,
      uEye: { value: new THREE.Vector3() },
      uSpeed: { value: 0 },
      uLight: { value: 1 },
    },
    vertexShader: `
      attribute float tail;
      uniform float uTime; uniform vec3 uEye; uniform float uSpeed;
      varying float vFade;
      void main() {
        vec3 box = vec3(26.0, 16.0, 34.0);
        vec3 at = position * box;
        at.y -= uTime * 15.0;
        at.x += uTime * 1.6;
        at = mod(at - uEye, box) - box * vec3(0.5, 0.35, 0.82) + uEye;
        at += tail * vec3(-0.045, 0.42, -uSpeed * 0.012);
        vFade = (1.0 - tail) * smoothstep(0.4, 3.0, distance(at, uEye));
        gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
      }`,
    fragmentShader:
      'uniform float uLight; uniform float uIndoor; varying float vFade; void main() { gl_FragColor = vec4(vec3(0.42, 0.47, 0.54) * uLight, vFade * 0.3 * (1.0 - uIndoor)); }',
  }),
)
const points = new Float32Array(drops * 6)
const tails = new Float32Array(drops * 2)
for (let i = 0; i < drops; i++) {
  const spot = [Math.random(), Math.random(), Math.random()]
  points.set(spot, i * 6)
  points.set(spot, i * 6 + 3)
  tails[i * 2 + 1] = 1
}
rain.geometry.setAttribute('position', new THREE.BufferAttribute(points, 3))
rain.geometry.setAttribute('tail', new THREE.BufferAttribute(tails, 1))
rain.frustumCulled = false
rain.layers.set(1)
scene.add(rain)

const spray = new Spray()
scene.add(spray.points)

const picture = new Picture(renderer, scene, camera, fine)

const resize = () => {
  const { innerWidth: width, innerHeight: tall } = window
  renderer.setPixelRatio(scale)
  picture.resize(width, tall)
  reflection.resize(width * scale * (fine ? 0.5 : 0.33), tall * scale * (fine ? 0.5 : 0.33))
  camera.aspect = width / tall
  camera.updateProjectionMatrix()
}
window.addEventListener('resize', resize)
resize()

const begin = (distance = 0) => {
  player = createPlayer()
  player.distance = distance
  nuts = 0
  chain = 0
  magnet = 0
  height = 0
  world.reset(Number(query.get('seed') ?? Math.floor(Math.random() * 1e6)))
  world.update(distance, 0, 0, 0, 99)
}

const prepareZones = async () => {
  const stage = new THREE.WebGLRenderTarget(64, 64, { type: THREE.HalfFloatType })
  world.reset(5)
  for (let zone = 0; zone < 4; zone++) {
    const distance = zone * ZONE_CHUNKS * CHUNK_LENGTH
    world.update(distance, 0, 0, 0, 99)
    camera.position.set(0, 4, 6 - distance)
    camera.lookAt(0, 1, -distance - 30)
    sky.update(camera.position, distance, 0, 0)
    renderer.setRenderTarget(stage)
    await renderer.compileAsync(scene, camera)
    renderer.shadowMap.needsUpdate = true
    renderer.render(scene, camera)
  }
  renderer.setRenderTarget(null)
  stage.dispose()
}

const launch = () => {
  if (screen === 'loading') return
  sound.start()
  if (screen === 'over') begin()
  show('running')
}

const pause = () => {
  if (screen !== 'running') return
  sound.pause()
  find('title').textContent = 'Paused'
  find('line').textContent = `${Math.floor(player.distance)} m`
  find('go').textContent = 'Resume'
  show('paused')
}

const finish = () => {
  const metres = Math.floor(player.distance)
  const record = metres > best.value
  if (record) {
    best.value = metres
    localStorage.setItem('best', String(metres))
  }
  setTimeout(() => {
    find('title').textContent = `${metres} m`
    find('line').textContent = record
      ? `Your best run yet, with ${nuts} nuts`
      : `${nuts} nuts. Your best is ${best.value} m`
    find('go').textContent = 'Run again'
    show('over')
  }, 900)
}

const act = (action: Action) => {
  if (screen === 'running') press(player, action)
}
const keys: Record<string, Action> = {
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  ArrowUp: 'jump',
  KeyW: 'jump',
  Space: 'jump',
  ArrowDown: 'slide',
  KeyS: 'slide',
}
window.addEventListener('keydown', (event) => {
  if (event.repeat) return
  if (event.code === 'KeyP' || event.code === 'Escape') {
    if (screen === 'paused') launch()
    else pause()
    return
  }
  if (screen !== 'running' && (event.code === 'Space' || event.code === 'Enter')) {
    event.preventDefault()
    launch()
    return
  }
  const action = keys[event.code]
  if (!action) return
  event.preventDefault()
  act(action)
})
let swipe: { x: number; y: number } | null = null
window.addEventListener('pointerdown', (event) => {
  swipe = { x: event.clientX, y: event.clientY }
})
window.addEventListener('pointermove', (event) => {
  if (!swipe) return
  const x = event.clientX - swipe.x
  const y = event.clientY - swipe.y
  if (Math.max(Math.abs(x), Math.abs(y)) < 28) return
  swipe = null
  if (Math.abs(x) > Math.abs(y)) act(x < 0 ? 'left' : 'right')
  else act(y < 0 ? 'jump' : 'slide')
})
window.addEventListener('pointerup', () => {
  swipe = null
})
find('go').addEventListener('click', launch)
find('pause').addEventListener('click', pause)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause()
})

const collect = () => {
  for (const entry of world.loaded.values()) {
    for (const pickup of entry.pickups) {
      if (pickup.taken) continue
      const { item } = pickup
      const ahead = item.at - player.distance
      if (ahead < -1 || ahead > 9) continue
      const pull = magnet > 0 && item.kind === 'nut' && ahead < 7
      const near =
        Math.abs(item.lane * LANE_WIDTH - player.x) < 1.1 &&
        Math.abs(item.height - player.y - 0.9) < 1.25
      if (!pull && !(near && Math.abs(ahead) < 0.8)) continue
      pickup.taken = true
      if (item.kind === 'nut') {
        nuts++
        sound.nut(chain++)
      } else {
        sound.power()
        if (item.kind === 'magnet') magnet = 9
        else player.helmet = true
      }
    }
  }
}

const view = new THREE.Vector3()
let slow = 0
let calm = 0
let last = performance.now()
let thinking = 0
let indoorNow = 0

const frame = (now: number) => {
  const real = Math.min((now - last) / 1000, 0.25)
  last = now
  const delta = Math.min(real, 0.05)
  const running = screen === 'running'
  if (screen !== 'paused') elapsed += delta
  air.uTime.value = elapsed

  if (running && !player.dead) {
    if (import.meta.env.DEV && query.has('ghost')) player.grace = 1
    if (import.meta.env.DEV && query.has('pilot')) {
      thinking -= delta
      if (thinking <= 0) {
        thinking = 0.1
        const action = choose(player, world.obstaclesNear(player.distance), null, 6)
        if (action && action !== 'stuck') press(player, action)
      }
    }
    const steps = Math.max(1, Math.ceil(delta * 60))
    for (let i = 0; i < steps; i++)
      step(player, world.obstaclesNear(player.distance), delta / steps, (event) => {
        sound.event(event)
        if (event === 'land') spray.burst(player.x, player.y, -player.distance, 44, player.speed)
        if (event === 'crash' || event === 'stumble' || event === 'shield') shake = 1
        if (event === 'crash') finish()
      })
    collect()
    magnet = Math.max(0, magnet - delta)
    const strode = sound.update(
      delta,
      player.speed,
      player.grounded && player.sliding <= 0,
      player.y > 1,
    )
    const wet = indoorNow < 0.5
    if (strode && wet) spray.burst(player.x, player.y, -player.distance, 16, player.speed)
    if (player.sliding > 0 && player.grounded && wet)
      spray.burst(player.x, player.y, -player.distance - 0.3, 8, player.speed)
  }

  const indoor = world.indoorAt(player.distance)
  indoorNow = indoor
  spray.update(delta, 1 - sky.uniforms.uBlend.value * 0.75)
  sky.setNight(nightAt(player.distance))
  sky.update(camera.position, player.distance, indoor, delta)
  world.update(player.distance, elapsed, sky.uniforms.uBlend.value, indoor)
  if (screen !== 'paused') runner.update(player, delta, running)

  shake = Math.max(0, shake - delta * 2.4)
  height += (player.y - height) * Math.min(1, delta * 6)
  const idle = screen === 'ready'
  const tall = camera.aspect < 1
  const ease = idle ? 1 : Math.min(1, delta * (running ? 9 : 2.5))
  if (idle) view.set(1.9 + Math.sin(elapsed * 0.2) * 0.25, 1.25, 3.7)
  else if (player.dead) view.set(player.x * 0.9, height + 2.9, 4.6)
  else view.set(player.x * 0.72, height + (tall ? 2.95 : 2.85), 4.9)
  camera.position.x += (view.x - camera.position.x) * ease
  camera.position.y += (view.y - camera.position.y) * ease
  camera.position.z =
    -player.distance + THREE.MathUtils.lerp(camera.position.z + player.distance, view.z, ease)
  const jolt = shake * shake * 0.16
  camera.position.x += (Math.random() - 0.5) * jolt
  camera.position.y += (Math.random() - 0.5) * jolt
  camera.lookAt(
    player.x * (idle ? 0 : 0.8) - (idle ? 0.9 : 0),
    height + (idle ? 1.3 : player.dead ? 0.6 : 1.25),
    -player.distance - (idle ? 2 : player.dead ? 0.5 : 7),
  )
  const wide = (tall ? 66 : 56) + (running ? (player.speed - 12) * 0.75 : 0)
  if (Math.abs(camera.fov - wide) > 0.05) {
    camera.fov += (wide - camera.fov) * Math.min(1, delta * 3)
    camera.updateProjectionMatrix()
  }

  const hunted = player.stagger > 0 || player.dead
  droneBody.visible = hunted
  beam.intensity = hunted ? 260 : 0
  if (hunted) {
    drone.position.set(
      player.x + Math.sin(elapsed * 1.7) * 0.9 - 1.7,
      height + 3.3 + Math.sin(elapsed * 3) * 0.12,
      -player.distance + 0.6,
    )
    drone.rotation.set(-0.16, 0, Math.sin(elapsed * 1.7) * 0.14)
    beam.position.set(0, -0.2, -0.3)
    beam.target.position.set(1.7, -3.4, -2.2)
  }

  sea.position.x = 0
  sea.position.z = -player.distance
  const rainy = rain.material.uniforms
  rainy.uEye?.value.copy(camera.position)
  if (rainy.uSpeed) rainy.uSpeed.value = running ? player.speed : 0
  if (rainy.uLight) rainy.uLight.value = 1 - sky.uniforms.uBlend.value * 0.6

  renderer.info.reset()
  scene.updateMatrixWorld()
  reflection.render(renderer, scene, camera)
  picture.render(delta, running && !player.dead ? 0.02 + player.speed * 0.0028 : 0)

  find('nuts').textContent = String(nuts)
  find('metres').textContent = `${Math.floor(player.distance)} m`
  find('status').textContent =
    magnet > 0
      ? `Magnet ${Math.ceil(magnet)}`
      : player.helmet
        ? 'Hard hat on'
        : player.stagger > 0 && running
          ? 'Security drone is on you'
          : ''

  if (real > 1 / 45) slow += real
  else slow = Math.max(0, slow - real)
  calm += real
  if (!query.has('still') && slow > 1.2 && calm > 3 && scale > 0.7) {
    scale *= 0.86
    slow = 0
    calm = 0
    resize()
  }
}

await Promise.all([world.load(), runner.load(), surfacesReady()])
await prepareZones()
begin(import.meta.env.DEV ? Number(query.get('at') ?? 0) : 0)
find('line').textContent = best.value
  ? `Your best run is ${best.value} m`
  : 'Cross the port before the last ship sails'
find<HTMLButtonElement>('go').disabled = false
show('ready')
renderer.setAnimationLoop(frame)
if (import.meta.env.DEV)
  Object.assign(window, {
    surfers: {
      scene,
      programs: () => renderer.info.programs?.map(({ cacheKey }) => cacheKey) ?? [],
      launch,
      state: () => ({
        screen,
        player,
        nuts,
        scale,
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
      }),
    },
  })
else registerSW({ immediate: true })
