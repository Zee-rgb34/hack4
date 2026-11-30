import 'dotenv/config';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const headTTSPort = Number(process.env.HEADTTS_PORT || 8882);
const headTTSServerURL = new URL(
  process.env.HEADTTS_SERVER_URL || `http://127.0.0.1:${headTTSPort}`
);
const localHosts = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
const effectivePort = Number(
  headTTSServerURL.port || (headTTSServerURL.protocol === 'https:' ? 443 : 80)
);
const startLocalHeadTTS =
  localHosts.has(headTTSServerURL.hostname) && effectivePort === headTTSPort;

let stopping = false;
const children = [];

function spawnChild(name, args) {
  const child = spawn(process.execPath, args, {
    cwd: projectRoot,
    env: process.env,
    stdio: 'inherit',
  });
  children.push({ name, child });
  child.once('error', (error) => {
    console.error(`${name} process failed to start: ${error.message}`);
    if (name === 'VisualLearn') stopChildren(1, 'SIGTERM');
  });
  return child;
}

function stopChildren(exitCode, signal) {
  if (stopping) return;
  stopping = true;
  process.exitCode = exitCode;
  for (const { child } of children) {
    if (child.exitCode === null && !child.killed) child.kill(signal);
  }
}

if (startLocalHeadTTS) {
  const headTTS = spawnChild('HeadTTS', [path.join(projectRoot, 'scripts/start-headtts.mjs')]);
  headTTS.once('exit', (code, signal) => {
    if (!stopping) {
      console.error(
        `HeadTTS server exited${signal ? ` after ${signal}` : ` with code ${code ?? 'unknown'}`}.`
      );
      console.error('The app will remain available; narration will report an error until HeadTTS is available.');
    }
  });
}

const app = spawnChild('VisualLearn', [
  path.join(projectRoot, 'node_modules', 'tsx', 'dist', 'cli.mjs'),
  path.join(projectRoot, 'server.ts'),
]);
app.once('exit', (code, signal) => {
  if (!stopping) {
    stopChildren(code ?? 1, signal || 'SIGTERM');
  }
});

process.once('SIGINT', () => stopChildren(0, 'SIGINT'));
process.once('SIGTERM', () => stopChildren(0, 'SIGTERM'));
