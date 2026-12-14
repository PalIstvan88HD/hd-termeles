import {globSync,mkdirSync,rmSync} from 'node:fs';
import {resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
const {build}=await import((await import('node:url')).pathToFileURL(resolve(globSync('node_modules/.pnpm/esbuild*/node_modules/esbuild/lib/main.js').sort().at(-1))).href);
const target='outputs/checks/machine-norm-form-tests.mjs';mkdirSync('outputs/checks',{recursive:true});
try{await build({entryPoints:['scripts/test-machine-norm-form.ts'],bundle:true,external:['react','react/jsx-runtime','lucide-react'],platform:'node',format:'esm',outfile:target,alias:{'cloudflare:workers':'./scripts/testing/release-env.ts','next/headers':'./scripts/testing/release-headers.ts','next/navigation':'./scripts/testing/release-navigation.ts'},plugins:[{name:'profile-hook-scheduler',setup(b){b.onResolve({filter:/^react$/},args=>/[\\/]app[\\/](employee-photos|employee-group-board|machine-team-norms)\.tsx$/.test(args.importer)?{path:resolve('scripts/testing/profile-hook-host.ts')}:undefined)}}]});const r=spawnSync(process.execPath,[target],{stdio:'inherit'});process.exitCode=r.status??1}finally{rmSync(target,{force:true})}
