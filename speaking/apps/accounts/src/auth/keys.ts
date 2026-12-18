/** PEM keys arrive on one env line with "\n" escaped. */
export function normalizePem(pem: string): string {
  return pem.includes('\\n') ? pem.replace(/\\n/g, '\n') : pem;
}

export interface AuthKeys {
  privateKey: string;
  publicKey: string;
}

export function loadKeys(env: Record<string, string | undefined> = process.env): AuthKeys {
  const privateKey = env.ACCOUNTS_JWT_PRIVATE_KEY;
  const publicKey = env.ACCOUNTS_JWT_PUBLIC_KEY;
  if (!privateKey || !publicKey) throw new Error('ACCOUNTS_JWT_PRIVATE_KEY and ACCOUNTS_JWT_PUBLIC_KEY are required');
  return { privateKey: normalizePem(privateKey), publicKey: normalizePem(publicKey) };
}
