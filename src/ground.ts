import * as THREE from 'three'
import asphaltSurface from './assets/textures/asphalt-arm.webp'
import asphaltColor from './assets/textures/asphalt-color.webp'
import asphaltNormal from './assets/textures/asphalt-normal.webp'
import { air, airFunction, airUniforms, inAir, noiseFunctions } from './atmosphere.ts'
import { type Sky, skyFunction } from './sky.ts'
import { surface } from './textures.ts'

export const HIDDEN_FROM_REFLECTION = 1

export class Reflection {
  readonly target: THREE.WebGLRenderTarget
  readonly matrix = { value: new THREE.Matrix4() }
  readonly texture: { value: THREE.Texture }
  private readonly camera = new THREE.PerspectiveCamera()

  constructor(height: number) {
    this.target = new THREE.WebGLRenderTarget(height * 2, height, {
      type: THREE.HalfFloatType,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
    })
    this.texture = { value: this.target.texture }
  }

  resize(width: number, height: number) {
    this.target.setSize(Math.max(64, Math.round(width)), Math.max(64, Math.round(height)))
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, eye: THREE.PerspectiveCamera) {
    const camera = this.camera
    camera.copy(eye, false)
    camera.layers.set(0)
    eye.updateMatrixWorld()
    const flip = new THREE.Matrix4().makeScale(1, -1, 1)
    const world = flip.clone().multiply(eye.matrixWorld).multiply(flip)
    camera.matrixAutoUpdate = false
    camera.matrix.copy(world)
    camera.matrixWorld.copy(world)
    camera.matrixWorldInverse.copy(world).invert()
    camera.matrixWorldAutoUpdate = false
    this.matrix.value
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(eye.projectionMatrix)
      .multiply(camera.matrixWorldInverse)
    camera.projectionMatrix.copy(eye.projectionMatrix)
    camera.projectionMatrixInverse.copy(eye.projectionMatrixInverse)
    renderer.shadowMap.needsUpdate = true
    renderer.setRenderTarget(this.target)
    renderer.clear()
    renderer.render(scene, camera)
    renderer.setRenderTarget(null)
  }
}

export function createGroundMaterial(reflection: Reflection) {
  const material = new THREE.MeshStandardMaterial({
    map: surface(asphaltColor, true),
    normalMap: surface(asphaltNormal),
    roughnessMap: surface(asphaltSurface),
    roughness: 1,
  })
  material.normalScale.set(0.9, 0.9)
  return inAir(material, 'ground', (shader) => {
    shader.uniforms.uMirror = reflection.texture
    shader.uniforms.uMirrorMatrix = reflection.matrix
    shader.fragmentShader = shader.fragmentShader
      .replace(
        'void main() {',
        `uniform sampler2D uMirror;
        uniform mat4 uMirrorMatrix;
        float puddle;
        float damp;
        vec2 ripple;
        vec2 ringAt(vec2 p, float scale, float phase) {
          vec2 cell = floor(p * scale);
          vec2 inside = fract(p * scale) - 0.5;
          float roll = hash21(cell + phase);
          float age = fract(uTime * 1.3 + roll * 7.0);
          vec2 offset = inside - (vec2(hash21(cell + 3.1), hash21(cell + 8.7)) - 0.5) * 0.5;
          float reach = length(offset);
          float ring = sin((reach - age * 0.42) * 52.0) * smoothstep(0.07, 0.0, abs(reach - age * 0.42));
          return offset / max(reach, 0.01) * ring * (1.0 - age);
        }
        void main() {`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        vec2 floorAt = vAirWorld.xz;
        float broad = layeredNoise(floorAt * vec2(0.24, 0.1));
        float fine = layeredNoise(floorAt * 1.7);
        puddle = smoothstep(0.5, 0.6, broad + (fine - 0.5) * 0.13) * (1.0 - uIndoor * 0.55);
        damp = mix(0.55 + 0.4 * fine, 1.0, puddle);
        ripple = (ringAt(floorAt, 1.4, 0.0) + ringAt(floorAt + 5.3, 2.1, 4.0)) * (1.0 - uIndoor);
        float grime = layeredNoise(floorAt * vec2(0.9, 0.12) + 20.0);
        diffuseColor.rgb *= 0.55 + 0.55 * grime;
        vec2 joint = abs(fract(floorAt / vec2(8.7, 7.5) + vec2(0.5, 0.0)) - 0.5) * vec2(8.7, 7.5);
        float seam = 1.0 - smoothstep(0.012, 0.035, min(joint.x, joint.y));
        diffuseColor.rgb *= 1.0 - 0.7 * seam;
        float wear = smoothstep(0.3, 0.62, layeredNoise(floorAt * 3.1) + 0.12);
        float laneLine = 1.0 - smoothstep(0.055, 0.07, abs(abs(floorAt.x) - 1.45));
        laneLine *= step(fract(floorAt.y / 6.0), 0.55);
        float edgeLine = 1.0 - smoothstep(0.07, 0.085, abs(abs(floorAt.x) - 4.75));
        float bay = mod(floorAt.y, 60.0);
        float hatch = step(fract((abs(floorAt.x) * 1.0 + floorAt.y) * 0.8), 0.42);
        hatch *= step(4.9, abs(floorAt.x)) * step(abs(floorAt.x), 5.75) * step(bay, 18.0);
        float yellow = max(edgeLine, hatch * 0.85);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.6, 0.55), laneLine * wear * 0.8);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72, 0.42, 0.035), yellow * wear * 0.85);
        float track = smoothstep(0.24, 0.1, abs(abs(abs(floorAt.x) - 1.45) - 0.95));
        diffuseColor.rgb *= 1.0 - 0.32 * track * grime;
        diffuseColor.rgb *= mix(1.0, 0.42, damp);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor * mix(0.75, 0.36, damp), 0.035, puddle);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `vec3 flatNormal = normal;
        #include <normal_fragment_maps>
        normal = normalize(mix(normal, flatNormal, 0.35 + 0.63 * puddle));
        normal = normalize(normal + (viewMatrix * vec4(ripple.x, 0.0, ripple.y, 0.0)).xyz * 0.16 * puddle);`,
      )
      .replace(
        '#include <lights_fragment_maps>',
        `#include <lights_fragment_maps>
        vec4 mirrorAt = uMirrorMatrix * vec4(vAirWorld, 1.0);
        vec3 tilt = inverseTransformDirection(normal, viewMatrix);
        float reach = length(vAirWorld - cameraPosition);
        vec2 mirrorUv = mirrorAt.xy / mirrorAt.w + tilt.xz * vec2(0.09, 0.16) / (1.0 + reach * 0.04);
        float blur = material.roughness * 7.5;
        vec3 mirrored = vec3(0.0);
        float spread = material.roughness * 0.05;
        mirrored += textureLod(uMirror, mirrorUv, blur).rgb * 0.4;
        mirrored += textureLod(uMirror, mirrorUv + vec2(0.0, spread), blur).rgb * 0.2;
        mirrored += textureLod(uMirror, mirrorUv - vec2(0.0, spread), blur).rgb * 0.2;
        mirrored += textureLod(uMirror, mirrorUv + vec2(0.0, spread * 2.2), blur).rgb * 0.1;
        mirrored += textureLod(uMirror, mirrorUv - vec2(0.0, spread * 2.2), blur).rgb * 0.1;
        radiance = mirrored;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `outgoingLight = min(outgoingLight, vec3(3.5));
        #include <opaque_fragment>`,
      )
  })
}

export function createSea(sky: Sky) {
  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(1600, 1600, 1, 1).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms: { ...sky.uniforms, ...air },
      vertexShader: `
        varying vec3 vWorld;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.0);
          vWorld = world.xyz;
          gl_Position = projectionMatrix * viewMatrix * world;
        }`,
      fragmentShader: `
        varying vec3 vWorld;
        ${skyFunction}
        ${airUniforms}
        ${airFunction}
        ${noiseFunctions}
        float swell(vec2 p) {
          float t = uTime;
          float height = 0.0;
          height += sin(dot(p, vec2(0.21, 0.31)) + t * 0.9) * 0.22;
          height += sin(dot(p, vec2(-0.43, 0.27)) + t * 1.2) * 0.12;
          height += (layeredNoise(p * 0.45 + vec2(t * 0.3, t * 0.16)) - 0.5) * 0.7;
          height += (layeredNoise(p * 1.7 - vec2(t * 0.42, -t * 0.27)) - 0.5) * 0.2;
          return height;
        }
        void main() {
          float reach = length(vWorld - cameraPosition);
          float calm = 1.0 / (1.0 + reach * 0.013);
          vec2 p = vWorld.xz;
          float e = 0.09 + reach * 0.004;
          float h = swell(p);
          vec3 normal = normalize(vec3(
            (h - swell(p + vec2(e, 0.0))) / e * calm,
            1.0,
            (h - swell(p + vec2(0.0, e))) / e * calm
          ));
          vec3 look = normalize(vWorld - cameraPosition);
          vec3 bounce = reflect(look, normal);
          bounce.y = abs(bounce.y);
          float fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(-look, normal), 0.0), 5.0);
          vec3 deep = mix(vec3(0.012, 0.035, 0.042), vec3(0.002, 0.006, 0.01), uBlend);
          vec3 color = mix(deep + vec3(0.01, 0.03, 0.028) * max(h, 0.0) * (1.0 - uBlend), skyColor(bounce), fresnel);
          float glint = pow(max(dot(bounce, uSunDirection), 0.0), 420.0);
          color += uSunGlow * glint * 9.0;
          float foam = smoothstep(0.3, 0.52, h + layeredNoise(p * 5.0) * 0.16) * 0.2 * (1.0 - uBlend * 0.9);
          color = mix(color, vec3(0.5, 0.53, 0.55), foam * calm);
          gl_FragColor = vec4(throughAir(color, vWorld, cameraPosition), 1.0);
        }`,
    }),
  )
  sea.position.y = -2.8
  sea.layers.set(HIDDEN_FROM_REFLECTION)
  sea.frustumCulled = false
  return sea
}
