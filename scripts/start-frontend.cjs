const { spawn } = require('node:child_process');
const net = require('node:net');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const children = [];
let stopping = false;

function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill();
  process.exitCode = code;
}
function run(command, args, cwd, env = {}) {
  const child = spawn(command, args, {
    cwd, env: { ...process.env, ...env }, stdio: 'inherit', windowsHide: true,
  });
  children.push(child);
  child.on('error', error => { console.error(error.message); stop(1); });
  child.on('exit', code => { if (!stopping) stop(code || 1); });
}
function available(port) {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => server.close(resolve));
  });
}
function connected(port) {
  return new Promise(resolve => {
    const socket = net.connect({ port, host: '127.0.0.1' });
    socket.setTimeout(500);
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('error', () => resolve(false));
    socket.once('timeout', () => { socket.destroy(); resolve(false); });
  });
}
async function main() {
  await Promise.all([5196, 5174, 18199].map(available));
  run('ssh', ['-N', '-T', '-o', 'BatchMode=yes', '-o', 'ExitOnForwardFailure=yes',
    '-o', 'ServerAliveInterval=30', '-o', 'ServerAliveCountMax=3',
    '-L', '127.0.0.1:18199:127.0.0.1:18198', 'hpserver'], root);
  for (let attempt = 0; !await connected(18199); attempt++) {
    if (stopping || attempt >= 40) throw new Error('hpserver SSH connection did not become ready.');
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  const speaking = path.join(root, 'speaking/apps/web');
  const writing = path.join(root, 'client');
  run(process.execPath, [path.join(speaking, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1'], speaking,
    { VITE_API_BASE_URL: '/speaking/api' });
  run(process.execPath, [path.join(writing, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', '5196', '--strictPort'], writing,
    { VITE_API_URL: '/', SPEAKING_WEB_TARGET: 'http://127.0.0.1:5174', OUTWISE_BACKEND_TARGET: 'http://127.0.0.1:18199' });
  console.log('OutWise frontend: http://127.0.0.1:5196/');
  console.log('Local hot reload with normal sign-in. Data changes are saved to hpserver.');
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
main().catch(error => { console.error(error.message); stop(1); });
