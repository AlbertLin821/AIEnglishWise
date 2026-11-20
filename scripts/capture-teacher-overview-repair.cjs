process.env.UI_REVIEW_RESUME='1';
process.env.UI_REVIEW_URL='http://127.0.0.1:5192';
const {chromium}=require('../client/node_modules/playwright');
const r=require('./capture-ui-review.cjs');
async function main(){const browser=await chromium.launch({channel:'chrome',headless:true});try{const page=await browser.newPage();await r.teacherLogin(page,'teacher@writewise.example','TeacherDemo123!');await page.getByText('目前作答人數',{exact:true}).waitFor();await r.snap(page,'31-teacher-overview','教師角色總覽（權限差異）','寫作管理端','重新擷取載入完成後的教師儀表板，僅顯示授權班級功能。');}finally{r.persist();await browser.close();}}main().catch(e=>{console.error(e);process.exitCode=1;});
