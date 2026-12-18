const fs=require('node:fs'),path=require('node:path');
const dotenv=require('../server/node_modules/dotenv');
const writing=dotenv.parse(fs.readFileSync('server/.env')),speaking=dotenv.parse(fs.readFileSync('speaking/.env'));
const keys=['AI_PROVIDER','NKUST_AI_API_KEY','NKUST_AI_BASE_URL','NKUST_AI_MODEL','NKUST_TRANSCRIPTION_MODEL','OPENAI_API_KEY','OPENAI_BASE_URL','OPENAI_MODEL','AI_MODEL','OPENAI_TRANSCRIPTION_MODEL','GEMINI_API_KEY','GEMINI_MODEL','DISCUSSION_MODEL','OPENAI_TTS_API_KEY','OPENAI_TTS_BASE_URL','OPENAI_TTS_MODEL','OPENAI_TTS_VOICE','GEMINI_TTS_MODEL','GEMINI_TTS_VOICE','WRITING_ANALYSIS_MODEL','WRITING_EMBEDDING_MODEL','OPENAI_EMBEDDING_API_KEY','OPENAI_EMBEDDING_BASE_URL','SMTP_HOST','SMTP_PORT','SMTP_SECURE','SMTP_USER','SMTP_PASS','MAIL_FROM_EMAIL','MAIL_FROM_NAME'];
const shared=new Set(keys.filter(key=>!key.startsWith('SMTP_')&&!key.startsWith('MAIL_')&&!key.startsWith('WRITING_')));
const writingKeys = ['CHINESE_AI_API_KEY', 'CHINESE_AI_BASE_URL', 'CHINESE_AI_MODEL', 'NKUST_VISION_MODEL'];
const directory=path.resolve('.secrets/hpserver-service-env');fs.mkdirSync(directory,{recursive:true});
const summary={};
const configured=value=>Boolean(value?.trim()&&!['...','sk-...','your-api-key','YOUR_API_KEY'].includes(value.trim()));
for(const [name,source]of [['writing',writing],['speaking',speaking]]){
 const values={};
 for(const key of (name==='writing' ? [...keys,...writingKeys] : keys)){let value=source[key];if(name==='speaking'&&shared.has(key)&&!configured(value))value=writing[key];if(configured(value))values[key]=value;}
 if(name==='speaking'&&!values.OPENAI_MODEL&&writing.AI_MODEL)values.OPENAI_MODEL=writing.AI_MODEL;
 for(const [key,value]of Object.entries(values)){if(/[\r\n\0]/.test(value))throw Error('Unsupported multiline service setting: '+key);}
 const target=path.join(directory,name+'.env');fs.writeFileSync(target,Object.entries(values).map(([key,value])=>key+'='+value).join('\n')+'\n',{mode:0o600});
 summary[name]={configuredKeys:Object.keys(values),copiedInfrastructureSecrets:false,smtpReady:Boolean(values.SMTP_USER&&values.SMTP_PASS)};
}
fs.writeFileSync(path.join(directory,'summary.json'),JSON.stringify(summary,null,2));console.log(JSON.stringify(summary,null,2));
