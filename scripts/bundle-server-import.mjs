import { globSync } from 'node:fs'; import { resolve } from 'node:path'; import { pathToFileURL } from 'node:url';
const { build } = await import(pathToFileURL(resolve(globSync('node_modules/.pnpm/esbuild*/node_modules/esbuild/lib/main.js').sort().at(-1))).href);
const r = await build({ entryPoints: ['lib/server-import.ts'], bundle: true, platform: 'node', format: 'esm', target: 'node20', outfile: process.argv[2], metafile: true, logLevel: 'warning',
  alias: { 'cloudflare:workers': './scripts/testing/release-env.ts', 'next/headers': './scripts/testing/release-headers.ts', 'next/navigation': './scripts/testing/release-navigation.ts' } });
console.log('inputs', Object.keys(r.metafile.inputs).length, Object.keys(r.metafile.inputs).filter(k => /react|cloudflare|next/.test(k)).slice(0, 10));
