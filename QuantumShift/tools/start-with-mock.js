const { spawn } = require('node:child_process');

const MOCK_ENDPOINT = 'http://127.0.0.1:5791';

function startProcess(command, args, options = {}) {
  return spawn(command, args, {
    stdio: 'inherit',
    shell: true,
    ...options,
  });
}

function terminateProcess(child) {
  if (!child || child.killed) {
    return;
  }

  try {
    child.kill();
  } catch (_error) {
    // Ignore process-kill errors during shutdown.
  }
}

const mockProcess = startProcess('npm', ['run', 'injector:mock']);
const appProcess = startProcess('npm', ['start'], {
  env: {
    ...process.env,
    QUANTUMSHIFT_INJECTOR_ENDPOINT: MOCK_ENDPOINT,
  },
});

let isShuttingDown = false;

function shutdown(code) {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;
  terminateProcess(appProcess);
  terminateProcess(mockProcess);
  process.exit(code);
}

mockProcess.on('exit', (code) => {
  if (!isShuttingDown && code !== 0) {
    console.error('Mock backend exited with code ' + code + '.');
    shutdown(code || 1);
  }
});

appProcess.on('exit', (code) => {
  shutdown(code || 0);
});

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
