import type { PortfolioData } from '@speakingwise/shared';
import { api } from './api';

export async function loadPortfolio(path: string): Promise<PortfolioData> {
  const data = await api.get<PortfolioData>(path);
  const images = new Map<string, Promise<string>>();
  for (const item of data.items) for (const section of item.sections) {
    const image = section.image;
    if (!image?.url.startsWith('/speaking/api/task-assets/')) continue;
    const original = image.url;
    if (!images.has(original)) images.set(original, api.blob(original.slice('/speaking/api'.length)).then(blob => new Promise<string>((resolve, reject) => {
      const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error('Image could not be read')); reader.readAsDataURL(blob);
    })));
    image.url = await images.get(original)!;
  }
  return data;
}
