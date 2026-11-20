process.env.UI_REVIEW_RESUME='1';
const {chromium}=require('../client/node_modules/playwright');
const r=require('./capture-ui-review.cjs');
async function main(){const browser=await chromium.launch({channel:'chrome',headless:true});try{const page=await browser.newPage();await r.teacherLogin(page);
 for(const [url,button,modes,id,title] of [['teachers',/匯入教師帳號/,[['excel',/Excel/i],['text',/文字|text/i]],'24-account-import','教師帳號匯入'],[`questions?examId=${r.fixture.examId}`,/匯入選擇題/,[['word',/Word/i]],'25-question-import','題目匯入']])for(const [mode,label]of modes){await page.goto(r.base+'/teacher/'+url);await r.settle(page);await page.getByRole('button',{name:button}).click();await page.getByRole('dialog').getByRole('button',{name:label}).click();await r.snap(page,id+'-'+mode,title+'：'+mode,'寫作管理端彈窗');}
}finally{r.persist();await browser.close();}}main().catch(e=>{console.error(e);process.exitCode=1;});
