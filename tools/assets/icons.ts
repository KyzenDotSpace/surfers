import sharp from 'sharp'

const icon = await Bun.file('public/icon.svg').bytes()
for (const [name, size, inset] of [
  ['icon-192', 192, 0],
  ['icon-512', 512, 0],
  ['apple-touch-icon', 180, 0],
  ['icon-maskable', 512, 52],
] as const) {
  await sharp(icon, { density: 300 })
    .resize(size - inset * 2, size - inset * 2)
    .extend({ top: inset, bottom: inset, left: inset, right: inset, background: '#10202b' })
    .png()
    .toFile(`public/${name}.png`)
}
