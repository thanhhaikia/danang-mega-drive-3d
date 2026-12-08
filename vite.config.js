import { defineConfig } from 'vite';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

// Short commit SHA: from git, or from the .build-sha file shipped in source archives without .git
function shortSha() {
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    try {
      return readFileSync(new URL('./.build-sha', import.meta.url), 'utf8').trim();
    } catch {
      return 'nogit';
    }
  }
}

export default defineConfig({
  base: './', // the static build can be served from any folder
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __APP_SHA__: JSON.stringify(shortSha()),
  },
});
