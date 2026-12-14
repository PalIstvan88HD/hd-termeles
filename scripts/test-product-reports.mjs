import {spawnSync} from 'node:child_process';
import {mkdirSync,rmSync} from 'node:fs';
mkdirSync('outputs/checks',{recursive:true});const target='outputs/checks/product-report-tests.mjs';
try{for(const [command,args] of [[process.execPath,[(await import('node:fs')).globSync('node_modules/.pnpm/esbuild@*/node_modules/esbuild/bin/esbuild').sort().at(-1),'scripts/test-product-reports.ts','--bundle','--platform=node','--format=esm','--outfile='+target]],[process.execPath,[target]]]){const r=spawnSync(command,args,{stdio:'inherit'});if(r.status!==0){process.exitCode=r.status??1;break}}}finally{rmSync(target,{force:true})}
