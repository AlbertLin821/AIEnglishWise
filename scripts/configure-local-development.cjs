const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const file = path.join(root, 'server/.env');
const database = 'postgresql://speakingwise:speakingwise@127.0.0.1:5432/writewise_ui_development';
const values = { DATABASE_URL: database, DIRECT_URL: database, DB_URL: database, PORT: '3000', CORS_ORIGINS: 'http://localhost:5173,http://127.0.0.1:5173,http://localhost:5196,http://127.0.0.1:5196,http://localhost:5192,http://127.0.0.1:5192' };
let text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
const backup = path.join(root, '.secrets/server-before-local-development.env');
fs.mkdirSync(path.dirname(backup), { recursive: true });
if (!fs.existsSync(backup)) fs.writeFileSync(backup, text, 'utf8');
for (const [key, value] of Object.entries(values)) {
  const pattern = new RegExp(`^${key}=.*$`, 'm');
  const line = `${key}="${value}"`;
  text = pattern.test(text) ? text.replace(pattern, line) : `${text.trimEnd()}\n${line}\n`;
}
fs.writeFileSync(file, text, 'utf8');
console.log('Configured the separate local development database and frontend origins. Existing secrets preserved; previous environment backed up under .secrets.');
