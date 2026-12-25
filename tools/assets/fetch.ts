import { mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'

type Entry = { url: string; include?: Record<string, { url: string }> }
type Files = Record<string, Record<string, Record<string, Entry>>>

const out = process.argv[2]
if (!out) throw new Error('Usage: bun tools/assets/fetch.ts <directory>')

const headers = { 'User-Agent': 'asset-fetch/1.0' }
const skies = ['industrial_sunset_puresky', 'qwantani_night_puresky']
const surfaces = [
  'container_side',
  'rusty_painted_metal',
  'asphalt_02',
  'concrete_floor',
  'damaged_concrete_floor_02',
  'metal_plate',
  'rusty_metal_02',
]
const props = [
  'concrete_road_barrier',
  'concrete_road_barrier_02',
  'Barrel_01',
  'wooden_crate_01',
  'lifebuoy',
  'old_tyre',
  'flood_lights',
  'hanging_industrial_lamp',
  'modular_chainlink_fence',
]

const jobs: [string, string][] = []
const list = async (id: string): Promise<Files> => {
  const response = await fetch(`https://api.polyhaven.com/files/${id}`, { headers })
  if (!response.ok) throw new Error(`${id}: ${response.status}`)
  return response.json() as Promise<Files>
}

await Promise.all([
  ...skies.map(async (id) => {
    const entry = (await list(id)).hdri?.['4k']?.hdr
    if (!entry) throw new Error(`${id}: no 4k sky`)
    jobs.push([entry.url, join('skies', `${id}.hdr`)])
  }),
  ...surfaces.map(async (id) => {
    const files = await list(id)
    for (const map of ['Diffuse', 'nor_gl', 'arm']) {
      const entry = files[map]?.['2k']?.jpg
      if (!entry) throw new Error(`${id}: no ${map}`)
      jobs.push([entry.url, join('surfaces', id, `${map}.jpg`)])
    }
  }),
  ...props.map(async (id) => {
    const entry = (await list(id)).gltf?.['1k']?.gltf
    if (!entry) throw new Error(`${id}: no model`)
    jobs.push([entry.url, join('props', id, `${id}.gltf`)])
    for (const [path, file] of Object.entries(entry.include ?? {})) {
      jobs.push([file.url, join('props', id, path)])
    }
  }),
])

const download = async () => {
  for (let job = jobs.pop(); job; job = jobs.pop()) {
    const [url, path] = job
    const target = join(out, path)
    if (await Bun.file(target).exists()) continue
    const response = await fetch(url, { headers })
    if (!response.ok) throw new Error(`${url}: ${response.status}`)
    await mkdir(dirname(target), { recursive: true })
    await Bun.write(target, await response.arrayBuffer())
  }
}
await Promise.all(Array.from({ length: 10 }, download))
