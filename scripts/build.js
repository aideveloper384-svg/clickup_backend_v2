'use strict';

// Two-phase Next.js build for hosts with limited memory.
// `scripts/build.js` is the implementation behind `npm run build`.

const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const NEXT_BIN = path.join(ROOT, 'node_modules', 'next', 'dist', 'bin', 'next');

function run(label, args, env) {
  const result = spawnSync(process.execPath, ['--max-old-space-size=1024', NEXT_BIN, ...args], {
    cwd: ROOT,
    env: { ...process.env, ...env },
    stdio: 'inherit',
  });

  if (result.error) {
    console.error(`${label} could not start: ${result.error.message}`);
    process.exit(1);
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

// Compile with one worker thread (child workers run out of memory here).
run('Compilation', ['build', '--experimental-build-mode=compile'], {
  NEXT_BUILD_PHASE: 'compile',
});

// Static generation must use child processes: Next passes functions to its
// generation workers, which structured-clone cannot serialize across threads.
run('Static generation', ['build', '--experimental-build-mode=generate'], {
  NEXT_BUILD_PHASE: 'generate',
});
