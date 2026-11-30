import 'dotenv/config';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const headTTSModule = require.resolve('@met4citizen/headtts');
const headTTSPackageRoot = path.resolve(path.dirname(headTTSModule), '..');
const dataDirectory = path.resolve(
  projectRoot,
  process.env.HEADTTS_DATA_DIR || '.cache/headtts'
);
const voiceDirectory = path.join(dataDirectory, 'voices');
const port = Number(process.env.HEADTTS_PORT || 8882);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('HEADTTS_PORT must be an integer between 1 and 65535.');
}

// Tunable from .env so speed can be tested without editing code.
const threads = Math.max(1, Math.floor(Number(process.env.HEADTTS_THREADS) || 1));
const dtype = process.env.HEADTTS_DTYPE || 'q8'; // fp32, fp16, q8, q4, q4f16
console.log(`HeadTTS settings: threads=${threads}, dtype=${dtype}`);

await mkdir(voiceDirectory, { recursive: true });

const config = {
  server: {
    port,
    certFile: null,
    keyFile: null,
    websocket: false,
    rest: true,
    connectionTimeout: 20000,
    corsOrigin: null,
  },
  tts: {
    threads,
    transformersModule: '@huggingface/transformers',
    model: 'onnx-community/Kokoro-82M-v1.0-ONNX-timestamped',
    dtype,
    device: 'cpu',
    styleDim: 256,
    frameRate: 40,
    audioSampleRate: 24000,
    languages: ['en-us'],
    dictionaryPath: path.join(headTTSPackageRoot, 'dictionaries'),
    voicePath: voiceDirectory,
    voices: [],
    deltaStart: -10,
    deltaEnd: 10,
    defaults: {
      voice: 'af_bella',
      language: 'en-us',
      speed: 0.9,
      audioEncoding: 'wav',
    },
  },
  trace: 0,
};

const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'visuallearn-headtts-'));
const configPath = path.join(temporaryDirectory, 'headtts-node.json');
await writeFile(configPath, JSON.stringify(config), 'utf8');

process.chdir(headTTSPackageRoot);
process.argv.push('--config', configPath);

try {
  await import(pathToFileURL(path.join(headTTSPackageRoot, 'modules/headtts-node.mjs')).href);
} finally {
  await rm(temporaryDirectory, { recursive: true, force: true });
}