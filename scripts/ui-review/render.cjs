const fs=require('node:fs'),path=require('node:path');
const {journeys}=require('./journeys.cjs');
const safe=value=>JSON.stringify(value).replace(/</g,'\\u003c');
module.exports=function render({screens,offline=false}){
 const html=fs.readFileSync(path.join(__dirname,'shell.html'),'utf8');
 const config={offline,packageId:`2026-11-20-full-refresh-${screens.length}`,offlineNotesKey:'outwise-offline-review-2026-11-20-full-refresh-251',journeys};
 const initial=screens.find(screen=>screen.id==='00-outwise-home')||screens[0];
 return html.replace('src="screens/00-outwise-home-desktop.png"',()=>`src="${initial.images.desktop||Object.values(initial.images)[0]}"`).replace('/* REVIEW_CSS */',()=>fs.readFileSync(path.join(__dirname,'viewer.css'),'utf8'))
 .replace('/* REVIEW_DATA */',()=>`const config=${safe(config)};\nconst screens=${safe(screens)};`)
 .replace('/* REVIEW_JS */',()=>fs.readFileSync(path.join(__dirname,'viewer.js'),'utf8'))
 .replace('<!-- REVIEW_TITLE -->',offline?'OutWise AI 離線介面審查':'OutWise AI 介面審查');
};
