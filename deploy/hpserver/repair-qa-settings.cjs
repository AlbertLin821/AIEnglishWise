const fs = require('node:fs'), assert = require('node:assert/strict');
const f = JSON.parse(fs.readFileSync('/tmp/outwise-qa-writing.json', 'utf8'));
const { PrismaClient } = require('/app/server/node_modules/@prisma/client');
const { PrismaPg } = require('/app/server/node_modules/@prisma/adapter-pg');
const { Pool } = require('/app/server/node_modules/pg');
const pool = new Pool({connectionString:process.env.DATABASE_URL}), db = new PrismaClient({adapter:new PrismaPg(pool)});
(async()=>{try {for(const exam of Object.values(f.exams)){const row=await db.exam.findUniqueOrThrow({where:{id:exam.id}});assert.equal(row.createdBy,f.teacher.id);assert(row.title.startsWith(f.tag+'-'));await db.exam.update({where:{id:row.id},data:{aiSettings:{revisionLimit:3,scoreLimit:3,revisionPrompts:['','',''],revisionTopics:['both','both','both'],scorePrompt:'',feedbackLanguage:'en',feedbackLanguagePolicy:'teacher'}}});}console.log('Only the three isolated QA exams received complete AI settings.');}finally{await db.$disconnect();await pool.end();}})().catch(e=>{console.error(e.message);process.exitCode=1;});
