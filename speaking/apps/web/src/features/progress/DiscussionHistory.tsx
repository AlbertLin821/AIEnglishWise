import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button, ErrorState, LoadingState } from '@speakingwise/ui';
import { api } from '../../lib/api';
import { useSession } from '../../lib/session';
import type { DiscussionRound } from '../speaking/DynamicDiscussion';
function PrivateAudio({ path }: { path: string }) {
  const { t }=useTranslation();const [url,setUrl]=useState<string|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(false);
  useEffect(()=>()=>{if(url)URL.revokeObjectURL(url);},[url]);
  async function load(){setBusy(true);setError(false);try{setUrl(URL.createObjectURL(await api.blob(path)));}catch{setError(true);}finally{setBusy(false);}}
  return <div>{url?<audio controls className="w-full" src={url} onError={()=>setError(true)}/>:<Button variant="outline" disabled={busy} onClick={()=>void load()}>{t('speak.playback')}</Button>}{error&&<p role="alert">{t('progress.audioError')} <Button variant="outline" disabled={busy} onClick={()=>void load()}>{t('common.retry')}</Button></p>}</div>;
}
export function DiscussionHistory({ attemptId }: { attemptId: string }) {
  const {t}=useTranslation(),userId=useSession(state=>state.user?.id);
  const [open,setOpen]=useState(false);
  const query=useQuery({queryKey:['discussion-history',userId,attemptId],queryFn:()=>api.get<{rounds:DiscussionRound[]}>(`/discussions/attempts/${attemptId}`),enabled:open});
  return <details onToggle={event=>setOpen(event.currentTarget.open)}><summary className="cursor-pointer py-3 font-medium">{t('discussion.history')}</summary>
    {query.isPending&&open&&<LoadingState label={t('common.loading')}/>}{query.isError&&<ErrorState title={t('common.error')} retryLabel={t('common.retry')} onRetry={()=>void query.refetch()}/>}
    {query.data&&!query.data.rounds.length&&<p className="text-sm text-ink-soft">{t('discussion.empty')}</p>}
    <ol className="flex flex-col gap-5">{query.data?.rounds.map(row=><li key={row.id} className="flex flex-col gap-3 border-t border-line pt-3">{row.studentAudioUrl&&<><h4 className="font-medium">{t('discussion.student')}</h4><p lang="en" className="whitespace-pre-wrap">{row.studentText||t('speak.transcriptEmpty')}</p><PrivateAudio path={`/discussions/rounds/${row.id}/audio/student`}/></>}{row.question&&<><h4 className="font-medium">{t('discussion.examiner')}</h4><p lang="en">{row.question}</p>{row.examinerAudioUrl&&<PrivateAudio path={`/discussions/rounds/${row.id}/audio/examiner`}/>}<p className="text-xs text-ink-soft">{t(row.source==='ai'?'discussion.ai':row.source==='teacher_opening'?'discussion.opening':'discussion.backup')}{row.model?` / ${row.model} / ${row.promptVersion}`:''}</p></>}</li>)}</ol>
  </details>;
}
