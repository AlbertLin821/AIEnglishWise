import { api } from './api';

export async function taskMediaSource(url: string): Promise<{ url: string; release: () => void }> {
  if (!url.startsWith('/speaking/api/task-assets/')) return { url, release: () => undefined };
  const blobUrl = URL.createObjectURL(await api.blob(url.slice('/speaking/api'.length)));
  return { url: blobUrl, release: () => URL.revokeObjectURL(blobUrl) };
}
