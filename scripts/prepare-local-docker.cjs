const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { parseEnv } = require('node:util');
const root = path.resolve(__dirname, '..');
fs.mkdirSync(path.join(root, '.secrets'), { recursive: true });
for (const [name, source] of [['writing', 'server/.env'], ['speaking', 'speaking/.env']]) {
  const values = parseEnv(fs.readFileSync(path.join(root, source), 'utf8'));
  const lines = Object.entries(values).map(([key, value]) => {
    if (/[\r\n]/.test(value)) throw new Error(`Multiline environment variable requires explicit configuration: ${key}`);
    return `${key}=${value}`;
  });
  fs.writeFileSync(path.join(root, `.secrets/local-docker-${name}.env`), lines.join('\n') + '\n');
}
const secret = () => randomBytes(24).toString('hex');
const envFile = path.join(root, 'deploy/local/.env');
if (!fs.existsSync(envFile)) {
  const values = { DB_PASSWORD: secret(), STORAGE_PASSWORD: secret(), WRITING_JWT_SECRET: secret(), SPEAKING_JWT_SECRET: secret() };
  fs.writeFileSync(envFile, Object.entries(values).map(([key, value]) => `${key}=${value}`).join('\n') + '\n');
}
const credentialsFile = path.join(root, '.secrets/local-docker-accounts.json');
fs.mkdirSync(path.dirname(credentialsFile), { recursive: true });
if (!fs.existsSync(credentialsFile)) {
  const credentials = {
    writing: { admin: { email: 'admin@writing.outwise.local', password: 'LocalDev123!' }, teacher: { email: 'teacher@writing.outwise.local', password: 'LocalDev123!' }, student: { studentId: 'OW1001', password: 'Aa12345!' } },
    speaking: { admin: { email: 'admin@speaking.outwise.local', password: 'LocalDev123!' }, teacher: { email: 'teacher@speaking.outwise.local', password: 'LocalDev123!' }, student: { email: 'student@speaking.outwise.local', password: 'Aa12345!' } },
  };
  fs.writeFileSync(credentialsFile, JSON.stringify(credentials, null, 2));
}
console.log('Local Docker configuration prepared. Existing secrets and accounts were preserved.');
