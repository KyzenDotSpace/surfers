import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import steelNormal from './assets/textures/peeling-normal.webp'
import rustColor from './assets/textures/rust-color.webp'
import { inAir } from './atmosphere.ts'
import { surface } from './textures.ts'
import { CONTAINER_HEIGHT, CONTAINER_LENGTH, random } from './track.ts'

export class Build {
  private readonly parts: THREE.BufferGeometry[] = []

  add(geometry: THREE.BufferGeometry, color: number, shade = 1) {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry
    flat.deleteAttribute('uv')
    const tint = new THREE.Color(color).multiplyScalar(shade)
    const count = flat.getAttribute('position').count
    const colors = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) tint.toArray(colors, i * 3)
    flat.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    this.parts.push(flat)
    return this
  }

  box(size: [number, number, number], at: [number, number, number], color: number, turn = 0) {
    const geometry = new THREE.BoxGeometry(...size)
    if (turn) geometry.rotateX(turn)
    return this.add(geometry.translate(...at), color)
  }

  tube(
    from: [number, number, number],
    to: [number, number, number],
    radius: number,
    color: number,
  ) {
    const a = new THREE.Vector3(...from)
    const b = new THREE.Vector3(...to)
    const way = b.clone().sub(a)
    const geometry = new THREE.CylinderGeometry(radius, radius, way.length(), 10)
    geometry.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        way.clone().normalize(),
      ),
    )
    const middle = a.add(b).multiplyScalar(0.5)
    return this.add(geometry.translate(middle.x, middle.y, middle.z), color)
  }

  girder(
    from: [number, number, number],
    to: [number, number, number],
    width: number,
    color: number,
  ) {
    const a = new THREE.Vector3(...from)
    const b = new THREE.Vector3(...to)
    const way = b.clone().sub(a)
    const geometry = new THREE.BoxGeometry(width, way.length(), width)
    geometry.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        way.clone().normalize(),
      ),
    )
    const middle = a.add(b).multiplyScalar(0.5)
    return this.add(geometry.translate(middle.x, middle.y, middle.z), color)
  }

  done(): THREE.BufferGeometry {
    const merged = mergeGeometries(this.parts)
    if (!merged) throw new Error('Could not merge geometry')
    merged.computeBoundingSphere()
    return merged
  }
}

const BRANDS = [
  'VESTERLY',
  'KESTREL',
  'TIDEMARK',
  'OSTARA',
  'PELAGO',
  'SABLE BAY',
  'LUMEN',
  'CORVANE',
]

function lettering(): THREE.Texture {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 2048
  const pen = canvas.getContext('2d')
  if (!pen) throw new Error('Canvas is unavailable')
  pen.fillStyle = '#000'
  pen.fillRect(0, 0, 1024, 2048)
  pen.fillStyle = '#fff'
  pen.textBaseline = 'middle'
  const roll = random(9)
  BRANDS.forEach((brand, row) => {
    const top = row * 256
    pen.font = `${row % 3 === 0 ? 'italic ' : ''}800 150px "Barlow Condensed", sans-serif`
    const wide = pen.measureText(brand).width
    pen.save()
    pen.translate(20, top + 92)
    pen.scale(Math.min(1.35, 640 / wide), 1)
    pen.fillText(brand, 0, 0)
    pen.restore()
    pen.font = '600 50px "Barlow Condensed", sans-serif'
    const code = brand.replace(/[^A-Z]/g, '').slice(0, 3)
    pen.fillText(
      `${code}U ${100000 + Math.floor(roll() * 899999)} ${Math.floor(roll() * 9)}`,
      700,
      top + 40,
    )
    pen.font = '600 34px "Barlow Condensed", sans-serif'
    pen.fillText('45G1', 700, top + 90)
    pen.fillText('MAX 30480 KG', 700, top + 130)
    pen.fillRect(20, top + 190, 640, 10)
  })
  const texture = new THREE.CanvasTexture(canvas)
  texture.anisotropy = 8
  return texture
}

export function steelMaterial(kind: 'plain' | 'container', roughness = 0.46) {
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness,
    metalness: 0.08,
  })
  const rust = { value: surface(rustColor, true) }
  const grain = { value: surface(steelNormal) }
  const letters = { value: kind === 'container' ? lettering() : null }
  return inAir(material, `steel-${kind}`, (shader) => {
    shader.uniforms.uRust = rust
    shader.uniforms.uGrain = grain
    if (kind === 'container') shader.uniforms.uLetters = letters
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vLocal;\nvarying vec3 vFacing;\nvarying float vSeed;\nvarying vec3 vPanel;\nvarying float vDip;',
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vLocal = position;
        vFacing = normal;
        vec3 home = modelMatrix[3].xyz;
        #ifdef USE_INSTANCING
        home = instanceMatrix[3].xyz;
        #endif
        vSeed = fract(sin(dot(floor(home * 3.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        vec3 panel = normal;
        if (abs(normal.y) > 0.5) panel = vec3(0.0, sign(normal.y), 0.0);
        else if (abs(position.x) > 1.13 && abs(normal.x) > 0.3) panel = vec3(sign(normal.x), 0.0, 0.0);
        else if (abs(normal.z) > 0.5) panel = vec3(0.0, 0.0, sign(normal.z));
        #ifdef USE_INSTANCING
        panel = mat3(instanceMatrix) * panel;
        #endif
        vPanel = normalMatrix * panel;
        vDip = color.r;`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vLocal;
        varying vec3 vFacing;
        varying float vSeed;
        varying vec3 vPanel;
        varying float vDip;
        float merged;
        uniform sampler2D uRust;
        uniform sampler2D uGrain;
        ${kind === 'container' ? 'uniform sampler2D uLetters;' : ''}
        float corroded;
        float soaked;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 facing = abs(vFacing);
        ${
          kind === 'container'
            ? `
        vec3 sight = normalize(vViewPosition);
        float slant = max(abs(dot(sight, normalize(vPanel))), 0.04);
        merged = smoothstep(0.03, 0.12, length(vViewPosition) * length(dFdx(sight)) / slant);
        diffuseColor.rgb *= mix(1.0, 0.72 / max(vDip, 0.3), merged);`
            : 'merged = 0.0;'
        }
        vec2 sheet = facing.y > 0.7 ? vLocal.xz : (facing.x > facing.z ? vLocal.zy : vLocal.xy);
        vec2 shifted = sheet + vSeed * 37.0;
        ${
          kind === 'container'
            ? `
        if (facing.x > 0.3 && abs(vLocal.x) > ${(1.219 - 0.075).toFixed(3)}) {
          float along = vLocal.x > 0.0 ? -vLocal.z : vLocal.z;
          vec2 mark = vec2((along + 5.4) / 10.8, (vLocal.y - 0.42) / 1.9);
          if (mark.x > 0.0 && mark.x < 1.0 && mark.y > 0.0 && mark.y < 1.0) {
            float row = floor(vSeed * 7.999);
            float ink = texture2D(uLetters, vec2(mark.x, 1.0 - (row + 1.0 - mark.y) / 8.0)).r;
            ink *= smoothstep(0.24, 0.42, layeredNoise(shifted * 2.6));
            vec3 paint = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)) > 0.32 ? vec3(0.03, 0.06, 0.12) : vec3(0.72, 0.72, 0.68);
            diffuseColor.rgb = mix(diffuseColor.rgb, paint, ink * 0.9);
          }
        }`
            : ''
        }
        float patches = layeredNoise(shifted * 0.55);
        float specks = layeredNoise(shifted * 5.3);
        float runs = layeredNoise(vec2(shifted.x * 6.0, shifted.y * 0.32));
        diffuseColor.rgb *= 0.74 + 0.42 * patches;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.333))), 0.12 + 0.16 * vSeed);
        diffuseColor.rgb *= 1.0 - 0.42 * smoothstep(0.5, 0.78, runs) * step(facing.y, 0.7);
        float low = ${kind === 'container' ? 'smoothstep(0.55, 0.0, vLocal.y) * 0.12 + smoothstep(2.3, 2.59, vLocal.y) * 0.08' : '0.0'};
        corroded = smoothstep(0.66, 0.74, patches * 0.45 + specks * 0.4 + runs * 0.15 + low + vSeed * 0.07);
        vec3 oxide = texture2D(uRust, shifted * 0.42).rgb * vec3(0.62, 0.4, 0.28);
        diffuseColor.rgb = mix(diffuseColor.rgb, oxide, corroded * 0.92);
        soaked = facing.y > 0.7 ? smoothstep(0.42, 0.56, layeredNoise(vAirWorld.xz * vec2(0.7, 0.3))) : 0.0;
        soaked *= 1.0 - uIndoor;
        diffuseColor.rgb *= 1.0 - 0.45 * soaked;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor * (0.72 + 0.5 * specks), 0.86, corroded);
        roughnessFactor = mix(roughnessFactor, max(roughnessFactor, 0.8), merged);
        roughnessFactor = mix(roughnessFactor, 0.09, soaked);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        vec3 leaning = normalize(normalize(vPanel) + normalize(vViewPosition) * 0.13);
        normal = normalize(mix(normal, leaning, merged));
        vec3 bumps = texture2D(uGrain, shifted * 0.6).xyz * 2.0 - 1.0;
        normal = normalize(normal + vec3(bumps.xy, 0.0) * 0.12 * (1.0 - soaked));`,
      )
  })
}

export function containerGeometry(
  length = CONTAINER_LENGTH,
  detailed = true,
): THREE.BufferGeometry {
  const build = new Build()
  const width = 2.438
  const height = CONTAINER_HEIGHT
  const half = length / 2
  const side = width / 2
  const white = 0xffffff

  const corrugated = (
    from: number,
    to: number,
    place: (along: number, across: number, depth: number) => [number, number, number],
    low: number,
    high: number,
    depth: number,
    pitch: number,
    flip: boolean,
  ) => {
    const waves = Math.round((to - from) / (detailed ? pitch : pitch * 2))
    const stride = (to - from) / waves
    const line: [number, number][] = []
    for (let i = 0; i < waves; i++) {
      const at = from + i * stride
      line.push(
        [at, 0],
        [at + stride * 0.3, 0],
        [at + stride * 0.5, depth],
        [at + stride * 0.8, depth],
      )
    }
    line.push([to, 0])
    const positions: number[] = []
    const colors: number[] = []
    for (let i = 0; i < line.length - 1; i++) {
      const [a, da] = line[i] as [number, number]
      const [b, db] = line[i + 1] as [number, number]
      const corners = [place(a, low, da), place(b, low, db), place(b, high, db), place(a, high, da)]
      const shades = [da, db, db, da].map((d) => 1 - 0.38 * (d / depth))
      for (const k of flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) {
        positions.push(...(corners[k] as [number, number, number]))
        const shade = shades[k] as number
        colors.push(shade, shade, shade)
      }
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geometry.computeVertexNormals()
    build.add(geometry, white)
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  }

  const inner = half - 0.12
  corrugated(
    -inner,
    inner,
    (z, y, d) => [side - 0.012 - d, y, z],
    0.16,
    height - 0.1,
    0.045,
    0.278,
    true,
  )
  corrugated(
    -inner,
    inner,
    (z, y, d) => [-side + 0.012 + d, y, z],
    0.16,
    height - 0.1,
    0.045,
    0.278,
    false,
  )
  corrugated(
    -inner,
    inner,
    (z, x, d) => [x, height - 0.015 - d, z],
    -side + 0.05,
    side - 0.05,
    0.022,
    0.36,
    false,
  )
  corrugated(
    -side + 0.12,
    side - 0.12,
    (x, y, d) => [x, y, -half + 0.03 + d],
    0.16,
    height - 0.1,
    0.045,
    0.25,
    true,
  )

  for (const x of [-1, 1]) {
    build.box([0.07, 0.16, length - 0.2], [x * (side - 0.035), 0.08, 0], white)
    build.box([0.07, 0.09, length - 0.2], [x * (side - 0.035), height - 0.055, 0], white)
    for (const z of [-1, 1]) {
      build.box(
        [0.13, height - 0.2, 0.13],
        [x * (side - 0.065), height / 2, z * (half - 0.065)],
        white,
      )
      for (const y of [0.06, height - 0.055])
        build.box([0.18, 0.12, 0.19], [x * (side - 0.088), y, z * (half - 0.092)], 0xb8b8b8)
    }
    build.box([1.06, height - 0.36, 0.05], [x * 0.55, height / 2, half - 0.05], white)
    if (!detailed) continue
    for (const bar of [0.24, 0.82]) {
      build.tube(
        [x * bar, 0.12, half + 0.005],
        [x * bar, height - 0.12, half + 0.005],
        0.019,
        0xc4c6c6,
      )
      build.box([0.05, 0.05, 0.05], [x * bar, 0.4, half + 0.005], 0x9a9a9a)
      build.box([0.05, 0.05, 0.05], [x * bar, height - 0.4, half + 0.005], 0x9a9a9a)
      build.box([0.3, 0.035, 0.03], [x * (bar - 0.08), 1.12, half + 0.025], 0xb0b0b0)
    }
    for (const y of [0.5, 1.0, 1.6, 2.1])
      build.box([0.1, 0.09, 0.05], [x * (side - 0.1), y, half - 0.01], 0xd0d0d0)
  }
  build.box([0.02, height - 0.34, 0.03], [0, height / 2, half - 0.03], 0x181818)
  build.box([width - 0.1, 0.13, 0.1], [0, 0.08, half - 0.05], white)
  build.box([width - 0.1, 0.11, 0.1], [0, height - 0.06, half - 0.05], white)
  build.box([width - 0.1, 0.13, 0.1], [0, 0.08, -half + 0.05], white)
  build.box([width - 0.1, 0.11, 0.1], [0, height - 0.06, -half + 0.05], white)
  build.box([width - 0.1, 0.03, length - 0.1], [0, 0.13, 0], 0x333333)
  return build.done()
}

export function towerMaterial(night: { value: number }) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 })
  return inAir(material, 'tower', (shader) => {
    shader.uniforms.uBlend = night
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vLocal;\nvarying vec3 vFacing;',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvLocal = position;\nvFacing = normal;',
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vLocal;\nvarying vec3 vFacing;\nuniform float uBlend;',
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        vec2 wall = vec2(abs(vFacing.x) > 0.5 ? vLocal.z : vLocal.x, vLocal.y) / vec2(1.9, 3.1);
        vec2 room = floor(wall);
        vec2 pane = fract(wall);
        float glass = step(0.16, pane.x) * step(pane.x, 0.84) * step(0.24, pane.y) * step(pane.y, 0.8);
        glass *= step(abs(vFacing.y), 0.5);
        float block = hash21(floor(vLocal.xz / 40.0));
        float used = step(0.62 + block * 0.2, hash21(room + block * 91.0));
        vec3 glow = mix(vec3(1.0, 0.62, 0.3), vec3(0.75, 0.86, 1.0), step(0.72, hash21(room * 1.7 + 4.0)));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.09, 0.12, 0.15), glass);
        totalEmissiveRadiance += glow * glass * used * (0.05 + 1.5 * uBlend) * (0.4 + hash21(room + 9.0));`,
      )
  })
}
