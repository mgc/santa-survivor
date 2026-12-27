// Run node scripts/app-icons.mjs to refresh the launcher art from the workshop toy.
import { readFile } from 'node:fs/promises'
import sharp from 'sharp'

const car = await readFile('public/car.svg', 'utf8')
for (const [file, size, scale] of [
  ['apple-touch-icon', 180, 1],
  ['icon-192', 192, 1],
  ['icon-512', 512, 1],
  ['icon-maskable', 512, 0.8],
]) {
  // Keep the full toy inside the central 80% diameter on masked launchers.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 512 512">
    <defs>
      <radialGradient id="sky" cy=".58" r=".64">
        <stop stop-color="#4db5ae"/><stop offset="1" stop-color="#0b2638"/>
      </radialGradient>
      <linearGradient id="snow" x2="0" y2="1">
        <stop stop-color="#fff6d9"/><stop offset="1" stop-color="#88c9df"/>
      </linearGradient>
      <path id="star" d="M0-20 4-4 18 0 4 4 0 20-4 4-18 0-4-4Z" fill="#ffe69e"/>
      <path id="fir" d="M0-190 44-108 24-114 64-42 38-52 86 26H-86L-38-52-64-42-24-114-44-108Z"/>
    </defs>
    <path fill="url(#sky)" d="M0 0H512V512H0Z"/>
    <g fill="#0e3847">
      <use href="#fir" transform="translate(10 364) scale(1.45)"/>
      <use href="#fir" transform="translate(496 378) scale(1.22)"/>
    </g>
    <path fill="url(#snow)" d="M0 337Q140 370 259 353T512 328V512H0Z"/>
    <use href="#star" x="98" y="112"/><use href="#star" x="421" y="149"/>
    <g fill="#e0fbff">
      <circle cx="48" cy="56" r="6"/><circle cx="147" cy="176" r="7"/>
      <circle cx="462" cy="71" r="7"/><circle cx="376" cy="80" r="4"/>
      <circle cx="70" cy="212" r="5"/><circle cx="417" cy="218" r="6"/>
    </g>
    <g transform="translate(256 256) scale(${scale}) translate(-256 -256)">
      <ellipse fill="#407496" opacity=".55" cx="256" cy="421" rx="202" ry="22"/>
      <g stroke="#542915" stroke-width="7" stroke-linejoin="round">
        <path d="M256 113C131 109 222 14 256 113C290 14 381 109 256 113Z" fill="#ffbd29"/>
        <rect x="193" y="113" width="126" height="89" rx="8" fill="#358557"/>
        <rect x="183" y="111" width="146" height="30" rx="7" fill="#78c776"/>
        <path fill="#ffca43" d="M241 111H271V201H241Z"/>
      </g>
      ${car.replace('<svg ', '<svg x="41" y="173" width="430" height="270" ')}
    </g>
  </svg>`
  await sharp(Buffer.from(svg))
    .resize(size)
    .removeAlpha()
    .png()
    .toFile('public/' + file + '.png')
}
