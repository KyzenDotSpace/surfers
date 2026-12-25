import * as THREE from 'three'
import courierUrl from './assets/courier.glb?url'
import { inAir } from './atmosphere.ts'
import type { Player } from './player.ts'
import { LANE_WIDTH } from './track.ts'
import { prepareLoader } from './world.ts'

type Clip = 'Run' | 'Leap' | 'Slide' | 'Fall' | 'Stand'

export class Runner {
  readonly root = new THREE.Group()
  private mixer: THREE.AnimationMixer | null = null
  private readonly clips = new Map<string, THREE.AnimationAction>()
  private current: Clip | null = null
  private lean = 0
  private thrown = 0

  async load() {
    const { scene, animations } = await prepareLoader().loadAsync(courierUrl)
    scene.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return
      node.castShadow = true
      node.receiveShadow = true
      node.frustumCulled = false
      const material = node.material as THREE.MeshStandardMaterial
      material.metalness = 0
      if (material.name === 'Coat') material.roughness = 0.34
      if (material.name === 'Hair') {
        material.alphaTest = 0.45
        material.transparent = false
        material.depthWrite = true
        material.side = THREE.DoubleSide
      }
      inAir(material)
    })
    scene.rotation.y = Math.PI
    this.root.add(scene)
    this.mixer = new THREE.AnimationMixer(scene)
    for (const clip of animations) this.clips.set(clip.name, this.mixer.clipAction(clip))
    for (const once of ['Leap', 'Fall']) {
      const action = this.clips.get(once)
      action?.setLoop(THREE.LoopOnce, 1)
      if (action) action.clampWhenFinished = true
    }
    this.play('Stand', 0)
  }

  private play(name: Clip, fade: number) {
    if (this.current === name) return
    const next = this.clips.get(name)
    if (!next) throw new Error(`Missing clip ${name}`)
    next.reset().setEffectiveWeight(1).fadeIn(fade).play()
    if (this.current) this.clips.get(this.current)?.fadeOut(fade)
    this.current = name
  }

  update(player: Player, delta: number, running: boolean) {
    if (!this.mixer) return
    if (player.dead) this.play('Fall', 0.08)
    else if (!running) this.play('Stand', 0.25)
    else if (!player.grounded) this.play('Leap', 0.1)
    else if (player.sliding > 0) this.play('Slide', 0.09)
    else this.play('Run', 0.12)
    this.clips.get('Run')?.setEffectiveTimeScale(0.62 + player.speed * 0.045)
    this.clips.get('Leap')?.setEffectiveTimeScale(0.8)
    this.mixer.update(delta)
    const drift = running && !player.dead ? player.lane * LANE_WIDTH - player.x : 0
    this.lean += (THREE.MathUtils.clamp(drift, -1.6, 1.6) - this.lean) * Math.min(1, delta * 14)
    this.thrown = player.dead ? Math.min(1, this.thrown + delta * 2) : 0
    const back = 1 - (1 - this.thrown) ** 3
    const hop = Math.sin(this.thrown * Math.PI) * 0.28
    this.root.position.set(player.x, player.y + hop, -player.distance + back * 1.5)
    this.root.rotation.set(
      running && player.grounded && player.sliding <= 0 ? -0.09 : 0,
      -this.lean * 0.24,
      -this.lean * 0.17,
    )
    if (player.stagger > 4.4) this.root.rotation.z += Math.sin(player.stagger * 26) * 0.12
  }
}
