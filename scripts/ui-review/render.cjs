const fs=require('node:fs'),path=require('node:path');
const {journeys}=require('./journeys.cjs');
const safe=value=>JSON.stringify(value).replace(/</g,'\\u003c');
module.exports=function render({screens,offline=false,reviewJourneys=journeys,packageId,offlineNotesKey,leftReview=false}){
 let html=fs.readFileSync(path.join(__dirname,'shell.html'),'utf8');
 let extraCss='';
 if(leftReview){
  const panel=html.match(/<aside class="review-panel">[\s\S]*?<\/aside>/)[0];
  html=html.replace(panel,'').replace('</details></aside>', '</details>'+panel.replace('<aside','<div').replace('</aside>','</div>')+'</aside>')
   .replace('右側填寫評語','左側填寫評語')
   .replace('Writing 與 Speaking 帳號分開，各有以下三種角色。','Writing 與 Speaking 各有學生、老師及管理員介面。管理員可在兩個平台間直接切換。')
   .replace(/<details class="capture-info">[\s\S]*?<\/details>/, '<div hidden><span id="screen-id"></span><span id="note"></span><div id="issues" hidden></div></div>')
   .replace(/<details class="return-info">[\s\S]*?<\/details>/, '<div hidden><input id="reviewer" type="hidden"><span id="return-instructions"></span></div>');
  extraCss=`
  @media(min-width:731px){.workspace{grid-template-columns:340px minmax(0,1fr);max-width:none}.workspace>.navigation{grid-row:auto;display:flex;flex-direction:column;overflow:auto;position:static;max-height:none}.review-panel{border-left:0;border-top:1px solid var(--line)}.review{display:block}.stage{height:calc(100dvh - 385px)}.screen-list{max-height:260px;overflow:auto}.focus-mode .workspace{grid-template-columns:minmax(0,1fr)}}
  .review-panel{padding:16px}.review-panel textarea{min-height:130px;width:100%}.review-panel #review-target{margin-bottom:12px}
  @media(min-width:731px){.workspace>.navigation>*{flex-shrink:0}.workspace>.navigation>.review-panel{order:-1;border-top:0;border-bottom:1px solid var(--line)}}
  `;
 }
 const config={offline,packageId:`2026-11-20-full-refresh-${screens.length}`,offlineNotesKey:offlineNotesKey||'outwise-offline-review-2026-11-20-full-refresh-251',journeys:reviewJourneys};
 if(packageId) config.packageId=packageId;
 const initial=screens.find(screen=>screen.id==='00-outwise-home')||screens[0];
 return html.replace('src="screens/00-outwise-home-desktop.png"',()=>`src="${initial.images.desktop||Object.values(initial.images)[0]}"`).replace('/* REVIEW_CSS */',()=>fs.readFileSync(path.join(__dirname,'viewer.css'),'utf8')+extraCss)
 .replace('/* REVIEW_DATA */',()=>`const config=${safe(config)};\nconst screens=${safe(screens)};`)
 .replace('/* REVIEW_JS */',()=>fs.readFileSync(path.join(__dirname,'viewer.js'),'utf8'))
 .replace('<!-- REVIEW_TITLE -->',offline?'OutWise AI 離線介面審查':'OutWise AI 介面審查');
};
