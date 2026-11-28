export interface SpeechWordTiming {
  charStart: number;
  charEnd: number;
  start: number;
  end: number;
}

export interface LocalSpeechProgress {
  loaded: number;
  total: number;
  lengthComputable: boolean;
}

export interface GeneratedLocalSpeech {
  audio: AudioBuffer;
  wordTimings: SpeechWordTiming[];
}

interface HeadTTSMessage {
  type: 'audio' | 'error';
  data?: {
    audio?: AudioBuffer;
    error?: string;
    words?: string[];
    wtimes?: number[];
    wdurations?: number[];
  };
}

interface HeadTTSClient {
  isConnected: boolean;
  settings: {
    audioCtx: AudioContext;
  };
  connect(
    settings: null,
    onprogress?: (event: ProgressEvent) => void,
    onerror?: (error: Error) => void
  ): Promise<void>;
  synthesize(
    input: {
      input: string;
      voice: string;
      language: 'en-us';
      speed: number;
      audioEncoding: 'wav';
    },
    onmessage: null,
    onerror: (error: Error) => void
  ): Promise<HeadTTSMessage[]>;
}

const HEADTTS_VERSION = '1.4.0';
const TRANSFORMERS_VERSION = '4.3.2';
const SENTENCE_PAUSE_SECONDS = 0.18;

let clientPromise: Promise<HeadTTSClient> | null = null;
let synthesisQueue: Promise<void> = Promise.resolve();
const inFlightSynthesis = new Map<string, Promise<GeneratedLocalSpeech>>();

function getHeadTTS(onProgress?: (progress: LocalSpeechProgress | null) => void) {
  if (!clientPromise) {
    const connection = (async () => {
      const { HeadTTS } = await import('@met4citizen/headtts');
      const client: HeadTTSClient = new HeadTTS({
        endpoints: ['webgpu', 'wasm'],
        model: 'onnx-community/Kokoro-82M-v1.0-ONNX-timestamped',
        dtypeWebgpu: 'q8',
        dtypeWasm: 'q4',
        languages: ['en-us'],
        voices: [],
        workerModule: `https://cdn.jsdelivr.net/npm/@met4citizen/headtts@${HEADTTS_VERSION}/modules/worker-tts.mjs`,
        transformersModule: `https://cdn.jsdelivr.net/npm/@huggingface/transformers@${TRANSFORMERS_VERSION}/dist/transformers.min.js`,
        dictionaryURL: `https://cdn.jsdelivr.net/npm/@met4citizen/headtts@${HEADTTS_VERSION}/dictionaries/`,
        voiceURL:
          'https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX-timestamped/resolve/main/voices',
        defaultVoice: 'af_bella',
        defaultLanguage: 'en-us',
        defaultSpeed: 1,
        defaultAudioEncoding: 'wav',
      });

      let connectionError: Error | null = null;
      await client.connect(
        null,
        (event) => {
          onProgress?.({
            loaded: event.loaded,
            total: event.total,
            lengthComputable: event.lengthComputable,
          });
        },
        (error) => {
          connectionError = error;
        }
      );
      if (!client.isConnected) {
        throw connectionError ?? new Error('HeadTTS could not connect to a speech backend.');
      }
      return client;
    })();

    clientPromise = connection.catch((error: unknown) => {
      clientPromise = null;
      throw error;
    });
  }
  return clientPromise;
}

function normalizeWord(word: string) {
  return word.toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

function combineAudio(
  messages: HeadTTSMessage[],
  text: string,
  audioContext: AudioContext
): GeneratedLocalSpeech {
  const chunks = messages.flatMap((message) => {
    if (message.type === 'error') {
      throw new Error(message.data?.error || 'Kokoro could not synthesize this narration.');
    }
    return message.type === 'audio' && message.data?.audio ? [message.data] : [];
  });

  if (chunks.length === 0) {
    throw new Error('Kokoro returned no audio for this narration.');
  }

  const firstAudio = chunks[0].audio!;
  const sampleRate = firstAudio.sampleRate;
  const channelCount = firstAudio.numberOfChannels;
  const pauseFrames = Math.round(sampleRate * SENTENCE_PAUSE_SECONDS);

  if (
    chunks.some(
      (chunk) =>
        chunk.audio!.sampleRate !== sampleRate || chunk.audio!.numberOfChannels !== channelCount
    )
  ) {
    throw new Error('Kokoro returned incompatible audio segments.');
  }

  const frameCount =
    chunks.reduce((total, chunk) => total + chunk.audio!.length, 0) +
    pauseFrames * Math.max(0, chunks.length - 1);
  const combinedAudio = audioContext.createBuffer(channelCount, frameCount, sampleRate);
  const narrationTokens = [...text.matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu)];
  const wordTimings: SpeechWordTiming[] = [];
  let tokenCursor = 0;
  let frameOffset = 0;

  for (const chunk of chunks) {
    const audio = chunk.audio!;
    for (let channel = 0; channel < channelCount; channel += 1) {
      combinedAudio
        .getChannelData(channel)
        .set(audio.getChannelData(channel), frameOffset);
    }

    const words = chunk.words ?? [];
    for (let index = 0; index < words.length; index += 1) {
      const targetWord = normalizeWord(words[index]);
      if (!targetWord) continue;

      let matchedToken = -1;
      for (let tokenIndex = tokenCursor; tokenIndex < narrationTokens.length; tokenIndex += 1) {
        if (normalizeWord(narrationTokens[tokenIndex][0]) === targetWord) {
          matchedToken = tokenIndex;
          break;
        }
      }
      if (matchedToken === -1) continue;

      const token = narrationTokens[matchedToken];
      const startMs = chunk.wtimes?.[index];
      const durationMs = chunk.wdurations?.[index];
      if (typeof startMs === 'number' && typeof durationMs === 'number') {
        const segmentOffset = frameOffset / sampleRate;
        wordTimings.push({
          charStart: token.index,
          charEnd: token.index + token[0].length,
          start: segmentOffset + startMs / 1000,
          end: segmentOffset + (startMs + durationMs) / 1000,
        });
      }
      tokenCursor = matchedToken + 1;
    }

    frameOffset += audio.length + pauseFrames;
  }

  return { audio: combinedAudio, wordTimings };
}

export function synthesizeLocalSpeech(
  text: string,
  voice: string,
  onProgress?: (progress: LocalSpeechProgress | null) => void
): Promise<GeneratedLocalSpeech> {
  const key = `${voice}:${text}`;
  const existing = inFlightSynthesis.get(key);
  if (existing) return existing;

  const task = synthesisQueue.then(async () => {
    const client = await getHeadTTS(onProgress);
    onProgress?.(null);
    const messages = await new Promise<HeadTTSMessage[]>((resolve, reject) => {
      void client
        .synthesize(
          {
            input: text,
            voice,
            language: 'en-us',
            speed: 1,
            audioEncoding: 'wav',
          },
          null,
          reject
        )
        .then(resolve, reject);
    });
    return combineAudio(messages, text, client.settings.audioCtx);
  });

  synthesisQueue = task.then(
    () => undefined,
    () => undefined
  );
  inFlightSynthesis.set(key, task);
  void task.then(
    () => {
      if (inFlightSynthesis.get(key) === task) inFlightSynthesis.delete(key);
    },
    () => {
      if (inFlightSynthesis.get(key) === task) inFlightSynthesis.delete(key);
    }
  );
  return task;
}

export function createWavBlob(audio: AudioBuffer): Blob {
  const channelCount = audio.numberOfChannels;
  const bytesPerSample = 2;
  const blockAlign = channelCount * bytesPerSample;
  const dataLength = audio.length * blockAlign;
  const buffer = new ArrayBuffer(44 + dataLength);
  const view = new DataView(buffer);

  const writeString = (offset: number, value: string) => {
    for (let index = 0; index < value.length; index += 1) {
      view.setUint8(offset + index, value.charCodeAt(index));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataLength, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channelCount, true);
  view.setUint32(24, audio.sampleRate, true);
  view.setUint32(28, audio.sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bytesPerSample * 8, true);
  writeString(36, 'data');
  view.setUint32(40, dataLength, true);

  const channels = Array.from({ length: channelCount }, (_, index) =>
    audio.getChannelData(index)
  );
  let offset = 44;
  for (let frame = 0; frame < audio.length; frame += 1) {
    for (let channel = 0; channel < channelCount; channel += 1) {
      const sample = Math.max(-1, Math.min(1, channels[channel][frame]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += bytesPerSample;
    }
  }

  return new Blob([buffer], { type: 'audio/wav' });
}
