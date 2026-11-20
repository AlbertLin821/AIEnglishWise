import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { taskUnits } from '../packages/shared/dist/index.js';
const require = createRequire(new URL('../apps/api/package.json', import.meta.url));
const { PrismaClient } = require('@prisma/client');
const root = fileURLToPath(new URL('../', import.meta.url));
const directory = path.join(root, 'apps/web/public/assets/audio');
const metadataDirectory = path.join(root, '../_codex_artifacts/question-audio');
await mkdir(directory, { recursive: true });
await mkdir(metadataDirectory, { recursive: true });
const prisma = new PrismaClient();
const speech = [];
const manifest = {};
const taskAudio = new Map();
function audio(text) {
  const name = `${createHash('sha256').update(text).digest('hex').slice(0, 24)}.wav`;
  const target = path.join(directory, name);
  if (!existsSync(target) && !speech.some((item) => item.target === target)) speech.push({ text, target });
  return `/speaking/assets/audio/${name}`;
}
try {
  const tasks = await prisma.task.findMany();
  for (const task of tasks) {
    const units = taskUnits(task);
    const entries = units.map((unit) => ({ index: unit.index, url: audio(unit.prompt), segments: unit.prompt.split(/(?<=[.!?])\s+|\s*\/\s*/).filter(Boolean).map((text) => ({ text, url: audio(text) })) }));
    taskAudio.set(task.id, entries);
    units.forEach((unit, index) => { manifest[unit.prompt] = entries[index]; });
  }
  if (speech.length && process.platform !== 'win32') throw new Error('Generate local speech assets on Windows or provide prerecorded audio in the task editor.');
  const input = path.join(metadataDirectory, 'speech-input.json');
  await writeFile(input, JSON.stringify(speech), 'utf8');
  const powershell = `$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Speech; $synth = New-Object System.Speech.Synthesis.SpeechSynthesizer; $synth.SelectVoice('Microsoft Zira Desktop'); $synth.Rate = -1; $items = Get-Content -Raw -LiteralPath '${input.replaceAll("'", "''")}' | ConvertFrom-Json; foreach ($item in $items) { $synth.SetOutputToWaveFile($item.target); $synth.Speak($item.text); $synth.SetOutputToNull() }; $synth.Dispose()`;
  if (speech.length) { const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(powershell, 'utf16le').toString('base64')], { encoding: 'utf8' }); if (result.status !== 0) throw new Error(result.stderr || result.stdout); }
  for (const task of tasks) await prisma.task.update({ where: { id: task.id }, data: { content: { ...task.content, audio: taskAudio.get(task.id) } } });
  await writeFile(path.join(metadataDirectory, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  console.log(`Generated ${speech.length} English audio files for ${tasks.length} tasks.`);
} finally { await prisma.$disconnect(); }
