const fs = require('node:fs');
const path = require('node:path');
const ts = require('../server/node_modules/typescript');
const root = path.resolve(__dirname, '..');
function files(directory) { return fs.readdirSync(directory,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?files(path.join(directory,entry.name)):/\.ts$/.test(entry.name)&&!/(spec|test)\.ts$/.test(entry.name)?[path.join(directory,entry.name)]:[]); }
function decorators(node) { return ts.canHaveDecorators(node)?(ts.getDecorators(node)??[]).map(decorator=>decorator.expression).filter(ts.isCallExpression):[]; }
function named(node,name) { return decorators(node).find(call=>call.expression.getText()===name); }
function values(call) { return call?.arguments.map(arg=>ts.isStringLiteralLike(arg)?arg.text:arg.getText())??[]; }
function scope(platform,route,verb) {
 if(platform==='Writing') {
  if(route.includes('/uploads/questions'))return '登入身分；目前可讀考卷或自己的／原授權班級之歷史快照。私人 no-store。';
  if(route.includes('/questions')||route.includes('/question-materials'))return verb==='GET'?'可讀考卷；學生教材須整卷交卷且為本人場次。':'教師須能管理試卷的所有所屬班級；學生無修改權。';
  if(route.includes('/writing')||route.includes('/scoring'))return '作答場次 classId、本人學生或所屬教師；AI 設定及版本凍結。修改分析限教師／管理員。';
  if(route.includes('/classes'))return '活動班級授權；建立、指派老師限管理員。刪除保留歷程。';
  if(route.includes('/students'))return '本人或所屬班級教師；場次 classId 隔離，歸屬不明舊資料不推定跨班授權。';
  if(route.includes('/exams'))return '讀取限授權班級；寫入須授權全部班級；複製僅管理員指定目標；學生開始須本人有效班級。';
  return '依列出的角色 guard 與各服務的身分／驗證碼／管理員檢查。';
 }
 if(route.includes('teaching/exams'))return '教師只管理自己活動班級的私有題庫；共用題庫與跨目標複製限管理員。';
 if(route.includes('teaching'))return 'TEACHER／ADMIN；教師限自己的班級。建立班級、指派教師、調整角色限 ADMIN。';
 if(route.includes('attempt-ai'))return '本人練習的額外 AI；教師／管理員只讀授權班級與追加覆核。原分數不可覆寫。';
 if(route.includes('discussions'))return '回合操作限本人有效錄音；歷史／音檔限本人、原班級教師或管理員；測驗不重播。';
 if(route.includes('recording-runs'))return '本人授權、計次與冪等事件；額度設定限 ADMIN；中斷覆核限所屬教師／管理員。';
 if(route.includes('task-assets')||route.includes('learning-materials'))return '私有題庫班級授權；學生範例／解析於提交後開放；舊場次依快照。';
 if(route.includes('recordings')||route.includes('sessions')||route.includes('attempts'))return '本人資料；教師歷程查詢走指定班級授權端點；測驗整卷交卷後才評分。';
 if(route.includes('exams'))return '匿名只讀共用題庫；已登入另依自己的班級發布授權過濾。';
 return '公開驗證或已登入本人設定；教師開通與帳號管理另於服務內驗證 ADMIN。';
}
const rows=[];
for(const [platform,base] of [['Writing','server/src'],['Speaking','speaking/apps/api/src']])for(const file of files(path.join(root,base))){
 const source=ts.createSourceFile(file,fs.readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true);
 function visit(node){
  if(ts.isClassDeclaration(node)&&named(node,'Controller')){
   const prefix=values(named(node,'Controller'))[0]??'';
   for(const method of node.members){
    const route=decorators(method).find(call=>['Get','Post','Put','Patch','Delete','Options','Head'].includes(call.expression.getText()));if(!route)continue;
    const verb=route.expression.getText().toUpperCase(),url='/'+[prefix,values(route)[0]??''].filter(Boolean).join('/');
    const roles=values(named(method,'Roles')??named(node,'Roles'));
    if(roles.some(role=>!['admin','teacher','student','ADMIN','TEACHER','STUDENT'].includes(role)))throw new Error(`Unexpected role at ${file}:${method.pos}`);
    const guards=[...values(named(node,'UseGuards')),...values(named(method,'UseGuards'))];
    const protection=guards.some(guard=>guard.includes('OptionalJwt'))?'可匿名，資料依登入身分過濾':guards.some(guard=>guard.includes('JwtAuth'))?'JWT 必填':'公開驗證／服務檢查';
    const line=source.getLineAndCharacterOfPosition(method.getStart()).line+1;
    rows.push({platform,verb,route:url,roles:roles.map(role=>role.toLowerCase()).join(' / ')||'服務層判斷',protection,scope:scope(platform,url,verb),source:path.relative(root,file).replaceAll('\\','/'),line});
   }
  }
  ts.forEachChild(node,visit);
 }visit(source);
}
rows.sort((a,b)=>a.platform.localeCompare(b.platform)||a.route.localeCompare(b.route)||a.verb.localeCompare(b.verb));
const output=path.join(root,'docs/outwise-permission-matrix-2026-11-20.md');
const intro='# OutWise AI 端點與權限矩陣\n\n由 TypeScript 裝飾器產生，涵蓋三種帳號角色。這是程式入口盤點，不是執行測試通過聲明。`服務層判斷` 表示該端點在 service 驗證本人、班級或管理員權限，不能當成所有登入者均可操作。歷史資料沿用原班級授權；活動管理使用未刪除班級。學校／資料夾標籤不授權。\n\n';
const header='| 平台 | 方法與路由 | 宣告角色 | 驗證 | 資料範圍 | 程式位置 |\n|---|---|---|---|---|---|\n';
fs.writeFileSync(output,intro+header+rows.map(row=>`| ${row.platform} | \`${row.verb} ${row.route}\` | ${row.roles} | ${row.protection} | ${row.scope} | ${row.source}:${row.line} |`).join('\n')+'\n');
fs.writeFileSync(path.join(root,'_codex_artifacts/outwise-permission-routes.json'),JSON.stringify(rows,null,2));
console.log(JSON.stringify({routes:rows.length,writing:rows.filter(row=>row.platform==='Writing').length,speaking:rows.filter(row=>row.platform==='Speaking').length,output}));
