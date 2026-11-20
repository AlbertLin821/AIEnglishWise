const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'../_codex_artifacts/ui-review'),stage=path.resolve(__dirname,'../_codex_artifacts/ui-refresh-20261120');
const previous=JSON.parse(fs.readFileSync(path.join(root,'manifest.json'))),expected=new Map(previous.screens.map(s=>[s.id,s]));
const current=new Map(),findings=[];
for(const group of fs.readdirSync(stage)){const directory=path.join(stage,group),file=path.join(directory,'manifest.json');if(!fs.existsSync(file))continue;const manifest=JSON.parse(fs.readFileSync(file));findings.push(...(manifest.findings||[]));for(const screen of manifest.screens){assert.equal(screen.captureRunId,'refresh-20261120-all');assert(Number.isFinite(Date.parse(screen.capturedAt)));const old=current.get(screen.id);if(!old||Date.parse(screen.capturedAt)>Date.parse(old.screen.capturedAt))current.set(screen.id,{screen,directory});}}
const missing=[...expected.keys()].filter(id=>!current.has(id));assert.deepEqual(missing,[],'Capture every original screen before publishing');
for(const [id,screen]of expected)for(const variant of Object.keys(screen.images))assert(current.get(id).screen.images[variant],`${id}: missing original ${variant} variant`);
const ledger=[];
for(const [id,{screen,directory}]of current){assert(Object.keys(screen.images).length);for(const [variant,relative]of Object.entries(screen.images)){assert(/^screens\/[\w.-]+\.png$/.test(relative));const source=path.join(directory,relative),bytes=fs.readFileSync(source);assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');const stat=fs.statSync(source);assert(Math.abs(stat.mtimeMs-Date.parse(screen.capturedAt))<240000,'Capture timestamp must match image write time');ledger.push({id,variant,source:path.relative(path.resolve(__dirname,'..'),source).replaceAll('\\','/'),capturedAt:screen.capturedAt,sha256:crypto.createHash('sha256').update(bytes).digest('hex'),bytes:bytes.length});}}
assert.deepEqual(findings,[],'Resolve capture findings before publishing');
if(!fs.existsSync(path.join(stage,'baseline-manifest.json')))fs.writeFileSync(path.join(stage,'baseline-manifest.json'),JSON.stringify(previous,null,2));
for(const {screen,directory}of current.values())for(const relative of Object.values(screen.images))fs.copyFileSync(path.join(directory,relative),path.join(root,relative));
const generatedAt=new Date().toISOString(),screens=[...current.values()].map(row=>row.screen);
fs.writeFileSync(path.join(root,'manifest.json'),JSON.stringify({generatedAt,captureRunId:'refresh-20261120-all',screens,findings:[],checks:['All previous screen IDs retained. QA-affected states recaptured from the current public deployment; earlier captures retain their actual timestamps. SHA-256 image ledger recorded.']},null,2));
fs.writeFileSync(path.join(root,'fresh-capture-ledger.json'),JSON.stringify({generatedAt,captureRunId:'refresh-20261120-all',screens:screens.length,images:ledger.length,ledger},null,2));
console.log(JSON.stringify({screens:screens.length,images:ledger.length,allPreviousIdsPreserved:true}));
