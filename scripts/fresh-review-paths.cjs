const fs = require('node:fs');
const path = require('node:path');
const workspace = path.resolve(__dirname, '..');
const output = path.resolve(process.env.OUTWISE_REVIEW_OUTPUT || path.join(workspace, '_codex_artifacts/ui-review'));
if (!output.startsWith(workspace + path.sep)) throw new Error('Review output must stay in the workspace');
fs.mkdirSync(path.join(output, 'screens'), { recursive: true });
const manifest = path.join(output, 'manifest.json');
if (!fs.existsSync(manifest)) fs.writeFileSync(manifest, JSON.stringify({ screens: [], findings: [], checks: [] }));
function metadata() {
  return { capturedAt: new Date().toISOString(), captureRunId: process.env.OUTWISE_CAPTURE_RUN || null, brandVersion: 'outwise-sections-v1' };
}
module.exports = { output, metadata };
