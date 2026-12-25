import * as THREE from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import duskLight from './assets/textures/dusk.hdr?url'
import nightLight from './assets/textures/night.hdr?url'
import skyDusk from './assets/textures/sky-dusk.webp'
import skyNight from './assets/textures/sky-night.webp'
import { air, sunDirection } from './atmosphere.ts'

const DUSK_EXPOSURE = 0.4458
const NIGHT_EXPOSURE = 0.7372

export interface Sky {
  dome: THREE.Mesh
  sun: THREE.DirectionalLight
  uniforms: {
    uDusk: { value: THREE.Texture }
    uNight: { value: THREE.Texture }
    uBlend: { value: number }
  }
  setNight(night: boolean): void
  update(camera: THREE.Vector3, focus: number, indoor: number, delta: number): void
}

const hazeDusk = new THREE.Color(0.34, 0.36, 0.41)
const hazeNight = new THREE.Color(0.018, 0.026, 0.04)
const hazeShed = new THREE.Color(0.07, 0.055, 0.04)
const glowDusk = new THREE.Color(1.25, 0.66, 0.32)
const glowNight = new THREE.Color(0.02, 0.035, 0.05)

export async function createSky(renderer: THREE.WebGLRenderer, scene: THREE.Scene): Promise<Sky> {
  const textures = new THREE.TextureLoader()
  const light = new HDRLoader()
  const [dusk, night, duskEnvironment, nightEnvironment] = await Promise.all([
    textures.loadAsync(skyDusk),
    textures.loadAsync(skyNight),
    light.loadAsync(duskLight),
    light.loadAsync(nightLight),
  ])
  for (const texture of [dusk, night]) {
    texture.generateMipmaps = false
    texture.minFilter = THREE.LinearFilter
    texture.wrapS = THREE.RepeatWrapping
  }
  const generator = new THREE.PMREMGenerator(renderer)
  const environments = [duskEnvironment, nightEnvironment].map((texture) => {
    texture.mapping = THREE.EquirectangularReflectionMapping
    const target = generator.fromEquirectangular(texture)
    texture.dispose()
    return target.texture
  })
  generator.dispose()

  const uniforms = { uDusk: { value: dusk }, uNight: { value: night }, uBlend: { value: 0 } }
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(900, 48, 32),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { ...uniforms, ...air },
      vertexShader: `
        varying vec3 vRay;
        void main() {
          vRay = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        varying vec3 vRay;
        ${skyFunction}
        uniform vec3 uSunDirection;
        uniform vec3 uSunGlow;
        uniform vec3 uHaze;
        void main() {
          vec3 ray = normalize(vRay);
          vec3 color = skyColor(ray);
          float facing = max(dot(ray, uSunDirection), 0.0);
          vec3 haze = uHaze + uSunGlow * (0.55 * pow(facing, 5.0) + 0.9 * pow(facing, 40.0));
          color = mix(color, haze, 0.86 * exp(-max(ray.y, 0.0) * 9.0));
          gl_FragColor = vec4(color, 1.0);
        }`,
    }),
  )
  dome.renderOrder = -10
  dome.frustumCulled = false
  scene.add(dome)

  const sun = new THREE.DirectionalLight(0xffb070, 5)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.045
  sun.shadow.radius = 3
  const reach = sun.shadow.camera
  reach.left = -26
  reach.right = 26
  reach.top = 30
  reach.bottom = -30
  reach.near = 1
  reach.far = 240
  scene.add(sun, sun.target)

  let target = 0
  const texel = 60 / 2048
  return {
    dome,
    sun,
    uniforms,
    setNight(value) {
      target = value ? 1 : 0
    },
    update(camera, focus, indoor, delta) {
      const blend = uniforms.uBlend
      blend.value += Math.max(-delta * 0.6, Math.min(delta * 0.6, target - blend.value))
      const outside = 1 - indoor
      scene.environment = environments[blend.value > 0.5 ? 1 : 0] ?? null
      const dim = Math.abs(blend.value - 0.5) * 2
      const strength =
        blend.value > 0.5 ? NIGHT_EXPOSURE * 0.11 * dim : DUSK_EXPOSURE * 1.15 * (0.25 + 0.75 * dim)
      scene.environmentIntensity = strength * (0.16 + 0.84 * outside)
      sun.intensity = (6.2 * (1 - blend.value) + 0.12 * blend.value) * (0.02 + 0.98 * outside)
      sun.color.setRGB(1, 0.69 + blend.value * 0.15, 0.42 + blend.value * 0.55)
      air.uIndoor.value = indoor
      air.uHaze.value.copy(hazeDusk).lerp(hazeNight, blend.value).lerp(hazeShed, indoor)
      air.uSunGlow.value.copy(glowDusk).lerp(glowNight, blend.value)
      air.uDensity.value = 0.0062 + blend.value * 0.002 + indoor * 0.003
      dome.position.copy(camera)
      const z = Math.round((-focus - 16) / texel) * texel
      sun.target.position.set(0, 0, z)
      sun.position.copy(sunDirection).multiplyScalar(130).add(sun.target.position)
    },
  }
}

export const skyFunction = `
uniform sampler2D uDusk;
uniform sampler2D uNight;
uniform float uBlend;
vec3 skyColor(vec3 ray) {
  float across = atan(ray.z, ray.x) / 6.2831853 + 0.5;
  float down = (0.5 - asin(clamp(ray.y, -0.08, 1.0)) / 3.1415927) * 2048.0 / 1088.0;
  vec2 at = vec2(across, 1.0 - min(down, 0.985));
  vec3 dusk = texture2D(uDusk, at).rgb;
  vec3 night = texture2D(uNight, at).rgb;
  dusk = pow(dusk, vec3(2.0));
  night = pow(night, vec3(2.0));
  dusk = min(dusk / max(1.0 - dusk, 0.02), vec3(14.0));
  night = min(night / max(1.0 - night, 0.02), vec3(4.0));
  night = pow(night, vec3(1.7)) * vec3(0.1, 0.13, 0.2);
  return mix(dusk, night, uBlend);
}
`
