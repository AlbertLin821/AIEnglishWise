import { useTranslation } from 'react-i18next';

export function RevisionText({ original, revised }: { original: string; revised: string }) {
  const { t } = useTranslation();
  if (original.trim() === revised.trim()) return <p className="mt-2">{t('cafp.noChange')}</p>;
  return <>
    <p className="mt-2">{t('cafp.original')}: <del lang="en">{original}</del></p>
    <p className="mt-1">{t('cafp.revised')}: {revised ? <ins lang="en">{revised}</ins> : <span>{t('cafp.deletePassage')}</span>}</p>
  </>;
}
