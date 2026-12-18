export interface PortfolioItem {
  assessmentId?: string; assessmentTitle?: string;
  id: string; title: string; mode: string; startedAt: string | null; submittedAt: string | null; deleted?: boolean;
  sections: Array<{ title: string; prompt: string; image?: { url: string; alt: string }; dimensions?: Array<{ label: string; score: number; max: number }>; response: string; score: string; summary?: string; feedback: string; versions: Array<{ at: string; source: string; text: string }> }>;
}
export interface PortfolioData { identifier?: string; adaptive?: string; next?: string; summary?: string; name: string; platform: 'Speaking' | 'Writing'; generatedAt: string; items: PortfolioItem[] }
export const PORTFOLIO_LABELS = {
  'zh-TW': { title: '學習歷程', from: '開始日期', to: '結束日期', scope: '範圍', all: '全部', practice: '練習', exam: '測驗', load: '預覽歷程', print: '列印／儲存 PDF', empty: '此範圍沒有已提交的作答。', prompt: '題目', response: '作答／逐字稿', score: '分數', feedback: '評語', versions: '保存版次', started: '開始', submitted: '提交', deleted: '已刪除帳號／班級的保留歷程', hint: '預覽後，在瀏覽器列印目的地選擇「另存為 PDF」。文件含個人作答，請交給授權的收件人。' },
  en: { title: 'Learning portfolio', from: 'From date', to: 'To date', scope: 'Scope', all: 'All', practice: 'Practice', exam: 'Assessment', load: 'Preview portfolio', print: 'Print / save PDF', empty: 'No submitted responses in this range.', prompt: 'Question', response: 'Response / transcript', score: 'Score', feedback: 'Feedback', versions: 'Saved versions', started: 'Started', submitted: 'Submitted', deleted: 'Retained history of a deleted account / class', hint: 'After previewing, choose “Save as PDF” in your browser print dialog. Share this personal response document only with authorised recipients.' },
  vi: { title: 'Hồ sơ học tập', from: 'Từ ngày', to: 'Đến ngày', scope: 'Phạm vi', all: 'Tất cả', practice: 'Luyện tập', exam: 'Bài thi', load: 'Xem trước hồ sơ', print: 'In / lưu PDF', empty: 'Không có bài đã nộp trong phạm vi này.', prompt: 'Đề bài', response: 'Bài làm / bản chép lời', score: 'Điểm', feedback: 'Phản hồi', versions: 'Các phiên bản đã lưu', started: 'Bắt đầu', submitted: 'Đã nộp', deleted: 'Lịch sử được giữ lại của tài khoản / lớp đã xóa', hint: 'Sau khi xem trước, chọn “Lưu dưới dạng PDF” trong hộp thoại in. Chỉ chia sẻ tài liệu bài làm cá nhân với người được phép.' },
};
const escape = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);
export function portfolioDocument(data: PortfolioData, locale: keyof typeof PORTFOLIO_LABELS, assetBase = ''): string {
  const t = PORTFOLIO_LABELS[locale];
  const date = (value: string | null) => value ? new Date(value).toLocaleString(locale, { timeZone: 'Asia/Taipei' }) : '-';
  const block = (label: string, text: string) => `<h3>${escape(label)}</h3><p>${escape(text)}</p>`;
  const image = (value?: { url: string; alt: string }) => value && /^(https?:\/\/|\/(?!\/)|data:image\/(?:png|jpeg|webp);base64,)/.test(value.url) ? `<img src="${escape(value.url.startsWith('/') ? assetBase + value.url : value.url)}" alt="${escape(value.alt)}">` : '';
  const dimensions = (rows: PortfolioItem['sections'][number]['dimensions']) => rows?.length ? `<table><caption>${escape(t.score)}</caption><thead><tr><th scope="col">${locale === 'zh-TW' ? '維度' : locale === 'vi' ? 'Tiêu chí' : 'Dimension'}</th><th scope="col">${escape(t.score)}</th></tr></thead><tbody>${rows.map(row => `<tr><th scope="row">${escape(row.label)}</th><td>${escape(row.score)} / ${escape(row.max)}</td></tr>`).join('')}</tbody></table>` : '';
  const tr = (zh: string, en: string, vi: string) => locale === 'zh-TW' ? zh : locale === 'vi' ? vi : en;
  const labels: Record<string, string> = {
    complexity: tr('複雜度','Complexity','Độ phức tạp'), accuracy: tr('準確度','Accuracy','Độ chính xác'),
    fluency: tr('流暢度','Fluency','Độ trôi chảy'), pragmaticscohesion: tr('語用與連貫','Pragmatics and cohesion','Ngữ dụng và liên kết'),
    taskcompletion: tr('任務完成度','Task completion','Hoàn thành nhiệm vụ'),
    lexicalresource: tr('詞彙運用','Vocabulary','Từ vựng'),
    coherencecohesion: tr('組織與連貫','Coherence and cohesion','Mạch lạc và liên kết'),
    grammaticalrangeaccuracy: tr('文法多樣性與準確度','Grammar','Ngữ pháp'),
    grammaticalrangeandaccuracy: tr('文法多樣性與準確度','Grammar','Ngữ pháp'),
    task: tr('任務完成度','Task completion','Hoàn thành nhiệm vụ'), pragmatics: tr('語用適切性','Pragmatics','Ngữ dụng'),
  };
  const dimension = (s:string) => labels[s.toLowerCase().replace(/[^a-z]/g,'')] ?? s;
  const parts = data.items.flatMap(item => item.sections.map(s => {
    const m = /^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/.exec(s.score);
    const value = m && Number(m[2]) > 0 ? Number(m[1]) : null;
    return {item,s,value,max:Number(m?.[2] ?? 0)};
  }));
  const graded = parts.filter(x=>x.value!==null);
  const endpoints = data.adaptive ? parts : graded; const first = endpoints[0], last = endpoints.at(-1);
  const comparison = first && last && first!==last && first.max===last.max && last.value!==null && first.value!==null;
  const delta = comparison ? Number((last.value! - first.value!).toFixed(2)) : null;
  const signed = (n:number) => (n>0?'+':'')+n;
  const recent = last?.s.dimensions?.filter(d=>d.max>0).slice().sort((a,b)=>a.score/a.max-b.score/b.max) ?? [];
  const gains = recent.flatMap(d=>{
    const prev = first?.s.dimensions?.find(x=>x.label===d.label && x.max===d.max);
    return prev && d.score>prev.score ? [{...d,diff:Number((d.score-prev.score).toFixed(2))}] : [];
  }).sort((a,b)=>b.diff-a.diff);
  const best = gains[0], priority=recent[0];
  const headline = best
    ? `${dimension(best.label)}  +${best.diff} / ${best.max}`
    : recent.length ? `${dimension(recent.at(-1)!.label)}  ${recent.at(-1)!.score} / ${recent.at(-1)!.max}` : '';
  const latest = last?.s;
  // Speaking appends this attribution to the last paragraph of its feedback.
  const reportFeedback = (text: string) => data.platform === 'Speaking'
    ? text.replace(/(?:^|\r?\n\r?\n)Model: [^\r\n]*; Prompt: [^\r\n]*$/, '')
    : text;
  const latestFeedback = reportFeedback(latest?.feedback ?? '');
  const labelScore = (s:string) => s==='Not scored'?tr('尚未評分','Not scored','Chưa chấm'):s.split('\n')[0]!;
  const facts = (label:string,value:string) => `<div><small>${escape(label)}</small><strong>${escape(value)}</strong></div>`;
  const chart = parts.slice(-6).map(({item,s,value,max})=>`<li><span>${escape((data.adaptive ? item.title : item.assessmentTitle || item.title).slice(0,45))}${!data.adaptive && item.sections.length>1?' · '+escape(s.title):''}</span><i><b style="width:${value===null?0:Math.min(100,Math.max(0,100*value/max))}%"></b></i><em>${escape(value===null?labelScore(s.score):value+' / '+max)}</em></li>`).join('');
  const insight = (label:string,text:string) => text ? `<h3>${escape(label)}</h3><p>${escape(text)}</p>` : '';
  const overview = `<header><div class="brand">AIEnglishWise <span>${escape(data.platform)} · ${escape(date(data.generatedAt))}</span></div>
    <h1>${escape(t.title)}</h1><h2>${escape(data.name)}</h2>
    <p class="meta">${data.identifier?escape((data.platform==='Writing'?tr('學號','Student ID','Mã học sinh'):tr('口說帳號','Speaking account','Tài khoản'))+'  '+data.identifier):''}</p>
    ${data.adaptive?`<p>${escape(data.adaptive)}</p>`:''}
    <div class="stats">${facts(tr('作答紀錄','Responses','Bài làm'),String(parts.length))}${facts(tr('最近評分','Latest score','Điểm mới nhất'),last?(last.value===null?labelScore(last.s.score):last.value+' / '+last.max):'–')}${facts(tr('首末分差','Score change','Chênh lệch'),delta===null?tr('資料不足','N/A','Chưa đủ'):signed(delta))}</div>
    <h3>${tr('近期作答','Recent responses','Bài làm gần đây')}</h3><ol>${chart}</ol>
    <p class="meta">${tr('分差取首筆及末筆已評分作答。不同題目與難度的分數僅供參考。','First and latest graded responses. Different tasks may vary in difficulty.','So sánh hai bài đầu và cuối đã chấm. Độ khó có thể khác nhau.')}</p>
    ${insight(tr('學習總評','Overview','Tổng quan'),data.summary || latest?.summary || (locale==='zh-TW' ? latestFeedback.match(/[\u3400-\u9fff][^\n。！？]{8,}?[。！？]/gu)?.slice(0,2).join('') : '') || latestFeedback.split('\n\n')[0]?.slice(0,190) || '')}
    ${insight(best && !data.adaptive?tr('分差最大的提升項目','Largest increase','Mức tăng lớn nhất'):best?tr('進步最多','Largest gain','Tiến bộ nhất'):tr('最近表現較好的項目','Recent strength','Điểm mạnh'),headline)}
    ${insight(tr('下一步','Next step','Bước tiếp theo'),data.next || (priority ? dimension(priority.label)+' · '+priority.score+' / '+priority.max+'　'+tr('對照下方評語，選一句重新練習。','Review the feedback below and revise one sentence.','Đọc phản hồi và sửa một câu.') : ''))}
    </header>`;
  const details = data.items.map((item,i)=>`<article><div class="brand">${escape(data.name)} <span>${escape(data.platform)} · ${String(i+1).padStart(2,'0')} / ${data.items.length}</span></div>
    <h2>${escape(item.title.replace(' · Run ',tr(' · 場次 ',' · Run ',' · Lần ')))}</h2>
    <p class="meta">${escape(item.mode==='practice'||item.mode==='PRACTICE'?t.practice:t.exam)} · ${item.startedAt?t.started+' '+escape(date(item.startedAt)):''}　${t.submitted} ${escape(date(item.submittedAt))}</p>
    ${item.deleted?`<p>${escape(t.deleted)}</p>`:''}
    ${item.sections.map(s=>{
      const versions=s.versions.filter((v,j,a)=>v.text.trim() && v.text!==s.response && a.findIndex(x=>x.text===v.text)===j);
      const comments = reportFeedback(s.feedback);
      const feedback = comments === 'No feedback' ? tr('尚無評語','No feedback','Chưa có phản hồi') : comments;
      return `<section><h3 class="question">${escape(locale==='zh-TW'?s.title.replace('essay writing','短文寫作').replace('email writing','電子郵件寫作'):s.title)} <strong>${escape(labelScore(s.score))}</strong></h3>
      ${block(t.prompt,s.prompt)}${image(s.image)}
      <div class="response">${block(t.response,s.response)}</div>
      ${dimensions(s.dimensions?.map(d=>({...d,label:dimension(d.label)})))}
      ${block('AI · '+t.feedback,feedback)}
      ${versions.length?`<h3>${escape(t.versions)} · ${versions.length}</h3>${versions.map((v,k)=>`<div class="version"><p class="meta">${k+1}　${v.at?escape(date(v.at))+' · ':''}${escape(v.source)}</p><p>${escape(v.text)}</p></div>`).join('')}`:''}</section>`
    }).join('')}</article>`).join('');
  return `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(data.name)} · ${escape(t.title)}</title><style>
  @page{size:A4;margin:16mm 17mm}
  *{box-sizing:border-box;print-color-adjust:exact;-webkit-print-color-adjust:exact}
  body{color:#162e45;font:11pt/1.65 "Segoe UI","Microsoft JhengHei",sans-serif;overflow-wrap:anywhere;margin:0}
  .brand,.question{display:flex;justify-content:space-between;align-items:baseline;gap:1em;flex-wrap:wrap}
  .brand{color:#164c85;border-bottom:2px solid;padding-bottom:9px;font-weight:700;margin-bottom:22px;letter-spacing:.02em}
  .brand span,.meta,small{color:#50677a;font-size:9.5pt;font-weight:400}
  h1{font-size:26pt;margin:0 0 8px}h2{font-size:17pt;margin:0}h3{font-size:12pt;color:#165987;margin:18px 0 6px}
  h2,h3,.meta,.brand{break-after:avoid}p{margin:0 0 9px;white-space:pre-wrap;orphans:3;widows:3}
  .stats{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;background:#edf4fa;padding:16px 20px;margin:20px 0}
  .stats strong{display:block;color:#123f72;font-size:19pt;line-height:1.35;font-variant-numeric:tabular-nums}
  ol{list-style:none;padding:0;margin:8px 0 10px}li{display:grid;grid-template-columns:1.55fr 1fr 76px;gap:12px;font-size:10pt;align-items:center;padding:5px 0}
  em{text-align:right;font-style:normal;font-weight:bold}i,b{height:8px;display:block;background:#e4eef4}b{background:#187875}
  .response{border-left:3px solid #187875;background:#f2f8f7;padding:11px 16px;margin:14px 0}.response h3{margin:0 0 4px;color:#15645e}
  .question{font-size:13pt;color:#162e45;border-bottom:1px solid #b9cdda;padding:5px 0}.question strong{color:#15645e}
  article{break-before:page}section+section{break-before:page}
  img{max-width:100%;max-height:88mm;object-fit:contain}
  table{border-collapse:collapse;width:100%;break-inside:avoid;font-size:10pt}th,td{text-align:left;border-bottom:1px solid #dbe5ed;padding:4px 8px}thead{background:#edf4fa}td,th:last-child{text-align:right}caption{display:none}
  .version{border-top:1px solid #dbe5ed;padding-top:10px}
  @media screen{body{max-width:820px;padding:26px;margin:auto}article{margin-top:36px}.brand{padding-top:16px}}
  @media screen and (max-width:500px){body{padding:12px}.stats{padding:9px}.stats strong{font-size:14pt}li{grid-template-columns:1fr 65px}li i{display:none}}
  </style></head><body>${parts.length?overview+details:`<p>${escape(t.empty)}</p>`}</body></html>`;
}
