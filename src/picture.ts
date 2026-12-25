import { N8AOPostPass } from 'n8ao'
import {
  BlendFunction,
  BloomEffect,
  Effect,
  EffectAttribute,
  EffectComposer,
  EffectPass,
  NoiseEffect,
  RenderPass,
  SMAAEffect,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from 'postprocessing'
import * as THREE from 'three'

class Rush extends Effect {
  constructor() {
    super(
      'Rush',
      `uniform float amount;
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        vec2 away = uv - vec2(0.5, 0.56);
        float edge = smoothstep(0.16, 0.72, length(away * vec2(1.0, 0.85)));
        vec4 sum = inputColor;
        float jitter = fract(sin(dot(uv, vec2(12.9898, 78.233))) * 43758.5453);
        for (int i = 1; i < 9; i++) {
          float t = (float(i) - jitter) / 8.0;
          sum += texture2D(inputBuffer, uv - away * t * amount * edge);
        }
        outputColor = sum / 9.0;
      }`,
      {
        attributes: EffectAttribute.CONVOLUTION,
        uniforms: new Map([['amount', new THREE.Uniform(0)]]),
      },
    )
  }
}

class Grade extends Effect {
  constructor() {
    super(
      'Grade',
      `void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        vec3 c = clamp(inputColor.rgb, 0.0, 1.0);
        c = mix(c, c * c * (3.0 - 2.0 * c), 0.42);
        float light = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = mix(vec3(light), c, 1.16);
        c += mix(vec3(-0.006, 0.004, 0.014), vec3(0.016, 0.004, -0.014), smoothstep(0.1, 0.8, light));
        outputColor = vec4(c, inputColor.a);
      }`,
      { blendFunction: BlendFunction.SET },
    )
  }
}

export class Picture {
  private readonly composer: EffectComposer
  private readonly rush = new Rush()

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    fine: boolean,
  ) {
    this.composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType })
    this.composer.addPass(new RenderPass(scene, camera))
    if (fine) {
      const shade = new N8AOPostPass(scene, camera, 1, 1)
      shade.configuration.aoRadius = 1.6
      shade.configuration.distanceFalloff = 1
      shade.configuration.intensity = 3
      shade.configuration.halfRes = true
      shade.configuration.gammaCorrection = false
      shade.setQualityMode('Low')
      this.composer.addPass(shade)
    }
    this.composer.addPass(new EffectPass(camera, this.rush))
    const grain = new NoiseEffect({ blendFunction: BlendFunction.OVERLAY, premultiply: false })
    grain.blendMode.opacity.value = 0.09
    this.composer.addPass(
      new EffectPass(
        camera,
        new BloomEffect({
          mipmapBlur: true,
          luminanceThreshold: 1.1,
          luminanceSmoothing: 0.5,
          intensity: 0.75,
          radius: 0.76,
        }),
        new ToneMappingEffect({ mode: ToneMappingMode.AGX }),
        new Grade(),
        new VignetteEffect({ offset: 0.24, darkness: 0.52 }),
        grain,
      ),
    )
    this.composer.addPass(new EffectPass(camera, new SMAAEffect()))
  }

  resize(width: number, height: number) {
    this.composer.setSize(width, height)
  }

  render(delta: number, rush: number) {
    const amount = this.rush.uniforms.get('amount')
    if (amount) amount.value = rush
    this.composer.render(delta)
  }
}
