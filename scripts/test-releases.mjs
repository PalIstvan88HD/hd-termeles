import {spawnSync} from 'node:child_process';
import {mkdirSync,rmSync} from 'node:fs';
mkdirSync('outputs/checks',{recursive:true});mkdirSync('tmp/pdfs',{recursive:true});
const target='outputs/checks/release-tests.mjs';
try{for(const [command,args] of [[process.execPath,[(await import('node:fs')).globSync('node_modules/.pnpm/esbuild@*/node_modules/esbuild/bin/esbuild').sort().at(-1),'scripts/test-releases.ts','--bundle','--platform=node','--format=esm','--alias:cloudflare:workers=./scripts/testing/release-env.ts','--alias:next/headers=./scripts/testing/release-headers.ts','--alias:next/navigation=./scripts/testing/release-navigation.ts','--outfile='+target]],[process.execPath,[target]]]){const r=spawnSync(command,args,{stdio:'inherit'});if(r.status!==0)process.exitCode=r.status??1;if(process.exitCode)break}}finally{rmSync(target,{force:true})}
