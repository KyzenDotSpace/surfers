import * as THREE from 'three'

const loader = new THREE.TextureLoader()
const pending: Promise<unknown>[] = []

export function surface(url: string, color = false): THREE.Texture {
  let settle: () => void = () => {}
  pending.push(
    new Promise<void>((resolve) => {
      settle = resolve
    }),
  )
  const texture = loader.load(url, settle, undefined, settle)
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 8
  if (color) texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

export const surfacesReady = () => Promise.all(pending)
