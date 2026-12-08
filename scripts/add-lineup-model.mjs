// Usage: npm run add-model -- <lineup-id> <path/to/model.glb> ["Author / source URL / license"]
// Compresses the GLB (meshopt + WebP, 1K textures, simplify) into public/models/lineup/<id>.glb
// and registers the id in the manifest so the game swaps the placeholder body for it.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { VN_LINEUP } from '../src/vehicle/vietnamLineup.js';

const [id, input, credit] = process.argv.slice(2);
// Scooters are built in code; every car (plus the base Kia K5 and the K200 truck) can take a GLB
const carIds = ['kia', ...VN_LINEUP.filter((s) => !s.isScooter).map((s) => s.id)];
if (!id || !input || !carIds.includes(id)) {
  console.error(`Usage: npm run add-model -- <id> <model.glb> ["credit"]\nIds: ${carIds.join(', ')}`);
  process.exit(1);
}
const out = `public/models/lineup/${id}.glb`;
execFileSync(
  'npx',
  ['--yes', '@gltf-transform/cli@4', 'optimize', input, out, '--compress', 'meshopt', '--texture-compress', 'webp', '--texture-size', '1024', '--simplify-error', '0.001'],
  { stdio: 'inherit' }
);
const manifestPath = 'public/models/lineup/manifest.json';
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
manifest.available = [...new Set([...(manifest.available || []), id])].sort();
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
if (credit) appendFileSync('public/ASSETS_CREDITS.md', `| \`models/lineup/${id}.glb\` | ${credit} |\n`);
console.log(`Added ${out}`);
