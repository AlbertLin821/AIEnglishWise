import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(new URL('../apps/api/package.json', import.meta.url));
require('dotenv').config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const base = 'http://localhost:3000/api';
const email = `history-check-${randomUUID()}@example.test`;
let fixtureId;

async function request(path, token, init = {}) {
  return fetch(`${base}${path}`, {
    ...init,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
}

try {
  const registration = await request('/auth/register', null, {
    method: 'POST',
    body: JSON.stringify({ email, password: randomUUID(), name: 'History QA', locale: 'en' }),
  });
  assert.equal(registration.status, 201);
  const fixture = await registration.json();
  fixtureId = fixture.user.id;

  const empty = await request('/attempts?take=5&skip=0', fixture.accessToken);
  assert.equal(empty.status, 200);
  assert.deepEqual(await empty.json(), { items: [], total: 0, take: 5, skip: 0 });
  console.log('PASS: new account has empty history');

  const invalid = await request('/attempts?take=500&skip=-1', fixture.accessToken);
  assert.equal(invalid.status, 400);
  assert.equal((await request('/attempts')).status, 401);
  console.log('PASS: pagination validation and authentication');

  const login = await request('/auth/login', null, {
    method: 'POST',
    body: JSON.stringify({
      email: process.env.TEST_EMAIL ?? 'student@speakingwise.ai',
      password: process.env.TEST_PASSWORD ?? 'speakingwise2026',
    }),
  });
  assert.equal(login.status, 200);
  const owner = await login.json();
  const history = await (await request('/attempts?take=1', owner.accessToken)).json();
  assert.ok(history.total > 0, 'Seed account needs at least one uploaded recording');
  assert.equal(history.items.length, 1);
  const item = history.items[0];

  assert.equal((await request(`/attempts/${item.id}`, owner.accessToken)).status, 200);
  assert.equal((await request(`/attempts/${item.id}`, fixture.accessToken)).status, 404);
  const recordingId = item.recordings[0].id;
  assert.equal(
    (await request(`/recordings/${recordingId}/audio`, fixture.accessToken)).status,
    404,
  );
  assert.equal((await request(`/recordings/${recordingId}/audio`)).status, 401);
  const audio = await request(`/recordings/${recordingId}/audio`, owner.accessToken);
  assert.equal(audio.status, 200);
  assert.ok(audio.headers.get('content-type').startsWith('audio/'));
  assert.ok((await audio.arrayBuffer()).byteLength > 0);
  console.log('PASS: own details/audio work; other users cannot read them');

  const materials = await (await request('/exams/materials?locale=vi')).json();
  assert.ok(materials.length > 0);
  assert.ok(
    materials.every((item) => item.hints.every((hint) => ['vi', 'en'].includes(hint.locale))),
  );
  console.log('PASS: materials use requested language or explicit English fallback');
} finally {
  if (fixtureId) {
    const fixture = await prisma.user.findUnique({
      where: { id: fixtureId },
      select: { email: true },
    });
    if (fixture?.email === email) await prisma.user.delete({ where: { id: fixtureId } });
  }
  await prisma.$disconnect();
}
