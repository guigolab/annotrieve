/** The portal answers on three domains with the same paths (checked for both APIs). */
const PORTAL_HOSTS = ['genome.crg.es', 'genome.crg.eu', 'genome.crg.cat']

/**
 * Puts the API's addresses where a reader sees them first. The title's version is the one in the URL
 * (`v0`, `v1`), not the spec file's own number (1.0.0, 1.1.0), which readers took for the API version.
 */
export function withBase(spec: any, base: string): any {
  const last = base.split('/').filter(Boolean).pop() ?? ''
  const version = /^v\d+$/.test(last) ? last : spec.info?.version // a custom base may have no version part
  const host = PORTAL_HOSTS.find((h) => base.includes(`//${h}/`))
  const bases = host ? PORTAL_HOSTS.map((h) => base.replace(host, h)) : [base]
  const intro =
    `**Base URL${bases.length > 1 ? 's (same API on each domain)' : ''}:**\n\n` +
    bases.map((b) => `- \`${b}\``).join('\n') +
    `\n\nEvery path below is added to a base URL, for example \`${bases[0]}${Object.keys(spec.paths ?? {})[0] ?? ''}\`.\n\n`
  return {
    ...spec,
    servers: bases.map((url) => ({ url })),
    info: { ...spec.info, version, description: intro + (spec.info?.description ?? '') },
  }
}
