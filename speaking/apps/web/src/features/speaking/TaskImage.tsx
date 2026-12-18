import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@speakingwise/ui';
import { taskMediaSource } from '../../lib/task-media';

export function TaskImage({ src, alt }: { src: string; alt: string }) {
  const { t } = useTranslation();
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    let release = () => undefined as void;
    setUrl(''); setFailed(false);
    void taskMediaSource(src).then(source => { if (!active) source.release(); else { release = source.release; setUrl(source.url); } }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; release(); };
  }, [src, revision]);
  if (failed) return <div role="alert" className="flex flex-wrap items-center gap-3 text-danger"><p>{t('common.error')}</p><Button variant="outline" onClick={() => setRevision(value => value + 1)}>{t('common.retry')}</Button></div>;
  if (!url) return <p role="status" className="text-sm text-ink-soft">{t('common.loading')}</p>;
  return <img src={url} alt={alt} onError={() => setFailed(true)} className="mx-auto max-h-[min(42dvh,24rem)] w-full rounded-lg object-contain" />;
}
