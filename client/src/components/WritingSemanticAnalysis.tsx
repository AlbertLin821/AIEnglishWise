import { useEffect, useState } from 'react';
import api from '../api';
import { isAxiosError } from 'axios';
type Draft={key:string;content:string};
interface Analysis {id:string;fromKey:string;toKey:string;fromContent:string;toContent:string;locale:'en'|'zh-TW';status:string;model:string|null;embeddingModel:string|null;promptVersion:string;createdAt:string;result:{alignmentMethod:string;changes:Array<{id:number;beforeIndex:number|null;afterIndex:number|null;similarity:number|null;category:'surface'|'deep'|'pragmatics';confidence:number;evidenceBefore:string;evidenceAfter:string;explanation:string}>}|null}
const copy={
 'zh-TW':{title:'AI 修改分類分析',noCredits:'AI 次數已用完，請聯絡管理員加值。你仍可查看已保存的分析。',help:'比較已存稿件的表層、內容結構與語用修改。段落由向量相似度配對，再由模型分類；配對可能錯誤，請對照原稿。模型信心尚未校準，此分析不代表學習成效或研究效度。',analyze:'分析所選兩稿',load:'載入既有分析',loading:'正在分析，請保留本頁。',error:'無法取得分析。請確認服務設定後重試，原稿不受影響。',empty:'尚無分析紀錄。',retry:'重試原分析',failed:'服務未完成，沒有分析結果。',pending:'請求處理中或等待恢復，請稍後查詢原請求。',surface:'表層／保留原意',deep:'內容／結構',pragmatics:'語用／語篇連貫',confidence:'模型自評信心（未校準）',similarity:'段落餘弦相似度（非品質分數）',before:'前稿依據',after:'後稿依據',download:'下載分析 JSON',none:'無文字變動可分類。',frozen:'分析採用請求當時保存的稿件，請展開核對。',drafts:'分析使用的兩稿',paragraph:'段落'},
 en:{title:'AI revision classification',noCredits:'You have used all your AI credits. Contact your administrator for a top-up. Saved analyses are still available.',help:'Compare surface, content/structure and pragmatic changes in saved drafts. Embedding similarity pairs paragraphs, then a model classifies changes. Pairings can be wrong; check both drafts. Confidence is uncalibrated. This is not a measure of learning gains or research validity.',analyze:'Analyze selected drafts',load:'Load saved analyses',loading:'Analyzing. Keep this page open.',error:'Analysis unavailable. Check service settings and retry. Original drafts are retained.',empty:'No analyses saved.',retry:'Retry original analysis',failed:'Service failed; no analysis result.',pending:'Request is processing or awaiting recovery. Check the same request later.',surface:'Surface / meaning-preserving',deep:'Content / structure',pragmatics:'Pragmatics / discourse cohesion',confidence:'Model confidence (uncalibrated)',similarity:'Paragraph cosine similarity (not quality)',before:'Earlier draft evidence',after:'Later draft evidence',download:'Download analysis JSON',none:'No text changes to classify.',frozen:'This analysis uses drafts saved when requested. Expand to check them.',drafts:'Drafts used in this analysis',paragraph:'Paragraph'}
};
export function WritingSemanticAnalysis({sessionId,questionId,before,after,locale}:{sessionId:number;questionId:number;before:Draft|undefined;after:Draft|undefined;locale:'en'|'zh-TW'}){
 const t=copy[locale],path=`/writing/sessions/${sessionId}/questions/${questionId}/analysis`;
 const [rows,setRows]=useState<Analysis[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState<'error' | 'noCredits' | null>(null),[loaded,setLoaded]=useState(false);
 useEffect(()=>{setRows([]);setLoaded(false);setError(null);},[sessionId,questionId]);
 async function load(){setBusy(true);setError(null);try{const {data}=await api.get<Analysis[]>(path);setRows(data);setLoaded(true);}catch{setError('error');}finally{setBusy(false);}}
 async function analyze(old?:Analysis){
  if(!old&&(!before||!after))return;setBusy(true);setError(null);
  try{
   let requestId=old?.id;
   const body={fromKey:old?.fromKey??before!.key,toKey:old?.toKey??after!.key,locale:old?.locale??locale};
   if(!requestId){const bytes=new TextEncoder().encode(JSON.stringify([sessionId,questionId,body,before!.content,after!.content]));const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(value=>value.toString(16).padStart(2,'0')).join('');const key=`writing-analysis:${digest}`;requestId=localStorage.getItem(key)??crypto.randomUUID();localStorage.setItem(key,requestId);}
   await api.post(path,{...body,requestId});const {data}=await api.get<Analysis[]>(path);setRows(data);setLoaded(true);
  }catch(caught){
    setError(isAxiosError(caught) && caught.response?.data?.code === 'AI_CREDITS_EXHAUSTED' ? 'noCredits' : 'error');
    try{const {data}=await api.get<Analysis[]>(path);setRows(data);setLoaded(true);}catch{/* Keep saved drafts visible when the service is offline. */}}
  finally{setBusy(false);}
 }
 function download(row:Analysis){const url=URL.createObjectURL(new Blob([JSON.stringify(row,null,2)],{type:'application/json;charset=utf-8'}));const anchor=document.createElement('a');anchor.href=url;anchor.download=`AIEnglishWise-writing-analysis-${row.id}.json`;anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 return <section className="writing-semantic-analysis"><h5>{t.title}</h5><p>{t.help}</p><div className="writing-version-actions"><button type="button" className="btn btn-secondary" disabled={busy||!before||!after||before.key===after.key} onClick={()=>void analyze()}>{t.analyze}</button><button type="button" className="btn btn-secondary" disabled={busy} onClick={()=>void load()}>{t.load}</button></div>{busy&&<p role="status">{t.loading}</p>}{error&&<p role="alert">{t[error]}</p>}{loaded&&!rows.length&&<p>{t.empty}</p>}
 {rows.map(row=><article key={row.id}><h6>{new Date(row.createdAt).toLocaleString(locale)} / {row.fromKey} → {row.toKey}</h6>{row.status!=='complete'&&<><p role="status">{row.status==='failed'?t.failed:t.pending}</p><button type="button" className="btn btn-secondary" disabled={busy} onClick={()=>void analyze(row)}>{t.retry}</button></>}
 {row.result&&<><p>{row.model} / {row.embeddingModel} / {row.promptVersion}</p>{!row.result.changes.length&&<p>{t.none}</p>}<ol>{row.result.changes.map(change=><li key={change.id}><h6>{t[change.category]} ({t.paragraph} {change.beforeIndex===null?'∅':change.beforeIndex+1} → {change.afterIndex===null?'∅':change.afterIndex+1})</h6><p>{t.confidence}: {Math.round(change.confidence*100)}%{change.similarity!==null?` / ${t.similarity}: ${change.similarity.toFixed(3)}`:''}</p><p>{t.before}</p><blockquote lang="en">{change.evidenceBefore||'∅'}</blockquote><p>{t.after}</p><blockquote lang="en">{change.evidenceAfter||'∅'}</blockquote><p>{change.explanation}</p></li>)}</ol><button type="button" className="btn btn-secondary" onClick={()=>download(row)}>{t.download}</button></>}
 <p>{t.frozen}</p><details><summary>{t.drafts}</summary><div className="writing-version-grid"><pre lang="en">{row.fromContent}</pre><pre lang="en">{row.toContent}</pre></div></details></article>)}
 </section>;
}
