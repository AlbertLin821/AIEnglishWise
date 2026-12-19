// Makes the redesign preview reachable at http://127.0.0.1:5296/ when Docker's published port is not.
// On this machine WSL runs in mirrored networking mode and Windows cannot reach ports that Docker
// publishes on localhost, so each browser connection is piped into the web container through
// `docker exec` instead. Keep this running while you use the preview: node scripts/redesign-relay.cjs
const net = require('node:net');
const { spawn } = require('node:child_process');
// Use --local for the integrated site instead of the isolated redesign preview.
const local = process.argv.includes('--local');
const port = local ? 5496 : Number(process.env.REDESIGN_PORT || 5296);
const container = local ? 'aienglishwise-local-writing-web-1' : 'aienglishwise-redesign-writing-web-1';
const inside = "const s=require('net').connect(5196,'127.0.0.1');process.stdin.pipe(s);s.pipe(process.stdout);"
  + "s.on('error',()=>process.exit(1));s.on('close',()=>process.exit(0));";
const server = net.createServer(socket => {
  const child = spawn('docker', ['exec', '-i', container, 'node', '-e', inside], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
  socket.pipe(child.stdin);
  child.stdout.pipe(socket);
  const close = () => { socket.destroy(); child.kill(); };
  socket.on('error', close);
  socket.on('close', close);
  child.on('error', close);
  child.on('exit', () => socket.end());
  child.stdin.on('error', () => {});
});
server.on('error', error => { console.error(error.message); process.exitCode = 1; });
server.listen(port, '127.0.0.1', () => console.log(`Local preview relay ready: http://127.0.0.1:${port}/`));
