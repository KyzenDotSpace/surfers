import * as THREE from 'three'

const COUNT = 700

export class Spray {
  readonly points: THREE.Points
  private readonly places = new Float32Array(COUNT * 3)
  private readonly speeds = new Float32Array(COUNT * 3)
  private readonly ages = new Float32Array(COUNT).fill(9)
  private readonly floors = new Float32Array(COUNT)
  private readonly material: THREE.ShaderMaterial
  private next = 0

  constructor() {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(this.places, 3))
    geometry.setAttribute('age', new THREE.BufferAttribute(this.ages, 1))
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uLight: { value: 1 }, uTall: { value: 720 } },
      vertexShader: `
        attribute float age;
        uniform float uTall;
        varying float vFade;
        void main() {
          vec4 eye = viewMatrix * vec4(position, 1.0);
          vFade = 1.0 - smoothstep(0.1, 0.42, age);
          gl_Position = projectionMatrix * eye;
          gl_PointSize = age > 0.42 ? 0.0 : uTall * (0.007 + age * 0.03) / -eye.z;
        }`,
      fragmentShader: `
        uniform float uLight;
        varying float vFade;
        void main() {
          float soft = smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5));
          gl_FragColor = vec4(vec3(0.62, 0.66, 0.7) * uLight, soft * vFade * 0.3);
        }`,
    })
    this.points = new THREE.Points(geometry, this.material)
    this.points.frustumCulled = false
    this.points.layers.set(1)
  }

  burst(x: number, y: number, z: number, amount: number, speed: number) {
    for (let i = 0; i < amount; i++) {
      const slot = this.next++ % COUNT
      const turn = Math.random() * Math.PI * 2
      const force = 0.5 + Math.random() * 1.5
      this.places.set([x + Math.cos(turn) * 0.13, y + 0.04, z + Math.sin(turn) * 0.13], slot * 3)
      this.speeds.set(
        [Math.cos(turn) * force, 0.9 + Math.random() * 1.7, Math.sin(turn) * force - speed * 0.35],
        slot * 3,
      )
      this.ages[slot] = 0
      this.floors[slot] = y
    }
  }

  update(delta: number, light: number) {
    for (let i = 0; i < COUNT; i++) {
      const age = this.ages[i] as number
      if (age > 1) continue
      this.ages[i] = age + delta
      const at = i * 3
      this.speeds[at + 1] = (this.speeds[at + 1] as number) - 9.8 * delta
      for (let axis = 0; axis < 3; axis++)
        this.places[at + axis] =
          (this.places[at + axis] as number) + (this.speeds[at + axis] as number) * delta
      if ((this.places[at + 1] as number) < (this.floors[i] as number)) this.ages[i] = 9
    }
    this.points.geometry.getAttribute('position').needsUpdate = true
    this.points.geometry.getAttribute('age').needsUpdate = true
    if (this.material.uniforms.uLight) this.material.uniforms.uLight.value = light
    if (this.material.uniforms.uTall)
      this.material.uniforms.uTall.value = innerHeight * devicePixelRatio
  }
}
