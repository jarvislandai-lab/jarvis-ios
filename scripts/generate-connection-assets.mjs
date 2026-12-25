import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import * as simpleIcons from 'simple-icons'

const root = join(import.meta.dirname, '..')
const groups = JSON.parse(await readFile(join(root, 'src/services/connection-brands.json'), 'utf8'))
const icons = new Map(Object.values(simpleIcons).filter(item => item?.slug).map(item => [item.slug, item]))
const records = groups.flatMap(group => group.slugs.map(slug => {
  const icon = icons.get(slug)
  if (!icon) throw new Error(`No brand logo was found for catalog entry: ${slug}`)
  return {
    id: slug,
    name: icon.title,
    category: group.category,
    logo: `/integrations/logos/${slug}.svg`,
    logoSource: icon.source,
    officialWebsite: null,
    developerDocsUrl: null,
    authentication: 'No JARVIS connector implemented',
    capabilities: [],
    status: 'unsupported',
  }
}))
if (new Set(records.map(item => item.id)).size !== records.length) throw new Error('Integration catalog IDs must be unique.')
if (records.length < 100) throw new Error(`Expected at least 100 catalog entries, found ${records.length}.`)

const output = join(root, 'public/integrations/logos')
await mkdir(output, { recursive: true })
for (const item of records) {
  const icon = icons.get(item.id)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${icon?.viewBox?.[2] || 24} ${icon?.viewBox?.[3] || 24}" role="img"><title>${item.name.replaceAll('&', '&amp;').replaceAll('<', '&lt;')}</title><path fill="#${icon.hex}" d="${icon.path}"/></svg>\n`
  await writeFile(join(output, `${item.id}.svg`), svg, 'utf8')
}
await writeFile(join(root, 'src/services/connections-catalog.generated.json'), `${JSON.stringify(records, null, 2)}\n`, 'utf8')
console.log(`Generated ${records.length} local brand logo files and catalog records.`)
