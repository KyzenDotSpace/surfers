import * as THREE from 'three'

export const sunDirection = new THREE.Vector3(0.296, 0.2, -0.955).normalize()

export const air = {
  uSunDirection: { value: sunDirection },
  uSunGlow: { value: new THREE.Color(1.5, 0.72, 0.32) },
  uHaze: { value: new THREE.Color(0.3, 0.33, 0.38) },
  uDensity: { value: 0.0062 },
  uIndoor: { value: 0 },
  uTime: { value: 0 },
}

export const airUniforms = `
uniform vec3 uSunDirection;
uniform vec3 uSunGlow;
uniform vec3 uHaze;
uniform float uDensity;
uniform float uIndoor;
uniform float uTime;
`

export const airFunction = `
vec3 throughAir(vec3 color, vec3 world, vec3 eye) {
  vec3 ray = world - eye;
  float reach = length(ray);
  vec3 toward = ray / max(reach, 0.001);
  float rise = ray.y;
  float fall = 0.035;
  float layer = exp(-max(eye.y, 0.0) * fall);
  float optical = abs(rise) > 0.01 ? (1.0 - exp(-rise * fall)) / (rise * fall) : 1.0;
  float amount = 1.0 - exp(-reach * uDensity * layer * clamp(optical, 0.0, 4.0));
  float facing = max(dot(toward, uSunDirection), 0.0);
  vec3 haze = uHaze + uSunGlow * (0.55 * pow(facing, 5.0) + 0.9 * pow(facing, 40.0)) * (1.0 - uIndoor);
  return mix(color, haze, amount);
}
`

export const noiseFunctions = `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float smoothNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float layeredNoise(vec2 p) {
  return smoothNoise(p) * 0.55 + smoothNoise(p * 2.13 + 7.1) * 0.29 + smoothNoise(p * 4.41 + 3.7) * 0.16;
}
`

type Patch = (shader: THREE.WebGLProgramParametersWithUniforms) => void

export function inAir<T extends THREE.Material>(material: T, key = 'air', patch?: Patch): T {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, air)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAirWorld;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 airWorld = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
        airWorld = instanceMatrix * airWorld;
        #endif
        vAirWorld = (modelMatrix * airWorld).xyz;`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec3 vAirWorld;\n${airUniforms}${airFunction}${noiseFunctions}`,
      )
      .replace(
        '#include <opaque_fragment>',
        `#include <opaque_fragment>
        gl_FragColor.rgb = throughAir(gl_FragColor.rgb, vAirWorld, cameraPosition);`,
      )
    patch?.(shader)
  }
  material.customProgramCacheKey = () => key
  return material
}
