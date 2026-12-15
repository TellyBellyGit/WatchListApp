import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {prepareIndicators,discoverIndicators} from './prepare-indicators.mjs';
const root=path.dirname(fileURLToPath(import.meta.url));
const dir=await fs.mkdtemp(path.join(os.tmpdir(),'chartlab-lite-test-'));
try{
 for(const file of ['chart.html','signal-sources.js','indicators','examples'])await fs.cp(path.join(root,file),path.join(dir,file),{recursive:true});
 const base=await prepareIndicators(dir);assert.deepEqual(base.items.map(x=>x.id),['rangeplot','trendlock','trendstructure']);
 const demo=await fs.readFile(path.join(dir,'examples/sma-demo.js'),'utf8');await fs.writeFile(path.join(dir,'indicators/sma-demo.js'),demo);
 const added=await prepareIndicators(dir);assert.equal(added.items.length,4);assert.match(added.html,/sma-demo\.js\?v=/);
 await fs.writeFile(path.join(dir,'indicators/duplicate.js'),demo);await assert.rejects(discoverIndicators(dir),/Duplicate indicator id/);await fs.unlink(path.join(dir,'indicators/duplicate.js'));
 await fs.unlink(path.join(dir,'indicators/sma-demo.js'));const removed=await prepareIndicators(dir);assert.equal(removed.items.length,3);assert.doesNotMatch(removed.html,/sma-demo\.js/);
 console.log('PASS: original indicator calculations and presentation smoke tests, discovery, install, duplicate rejection, removal.');
}finally{await fs.rm(dir,{recursive:true,force:true});}
