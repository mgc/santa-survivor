import { writeFile } from 'node:fs/promises'
import { garland } from '../src/tree-wire.ts'

const points = garland().bulbs.map((p) => p.toArray())
await writeFile('.work/bulbs.json', JSON.stringify(points))
