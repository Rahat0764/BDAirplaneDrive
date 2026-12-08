import { execFileSync } from 'node:child_process';
import { build } from 'vite';
import config from '../vite.config.mjs';

// The terrain dataset is procedural and deterministic (seed 20261208), so it
// is regenerated here instead of being stored as a binary in the repo. This
// keeps deployments byte-identical to local builds and avoids shipping a
// stale dataset if the generator ever changes.
execFileSync(process.execPath, ['./scripts/fetch-earth-dem.mjs'], {
  stdio: 'inherit',
});

await build({
  ...config,
  configFile: false,
});
