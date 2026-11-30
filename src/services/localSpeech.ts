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
  audio: Blob;
  wordTimings: SpeechWordTiming[];
  timingSource: 'headtts' | 'estimated';
}

export interface GeneratedSpeechSegment {
  index: number;
  text: string;
  audio: Blob;
  wordTimings: SpeechWordTiming[];
}

export type LocalSpeechErrorKind =
  | 'browser-compatibility'
  | 'server-unavailable'
  | 'voice-loading'
  | 'model-loading'
  | 'timeout'
  | 'invalid-response'
  | 'synthesis';

export class LocalSpeechError extends Error {
  constructor(
    readonly kind: LocalSpeechErrorKind,
    message: string,
    detail?: string
  ) {
    super(detail ? `${message} (${detail})` : message);
    this.name = 'LocalSpeechError';
  }
}

interface HeadTTSSegment {
  audio: string;
  words: string[];
  wtimes: number[];
  wdurations: number[];
}

interface HeadTTSResponse {
  engine?: string;
  segments?: HeadTTSSegment[];
  code?: string;
  error?: string;
}

interface WavSegment {
  data: Uint8Array;
  channels: number;
  sampleRate: number;
  bitsPerSample: number;
}

const REQUEST_TIMEOUT_MS = 10 * 60 * 1000;
const RETRY_DELAY_MS = 750;
const PAUSE_BETWEEN_SEGMENTS_SECONDS = 0.18;
const inFlightSynthesis = new Map<string, Promise<GeneratedLocalSpeech>>();

function getErrorDetail(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function errorFromResponse(response: HeadTTSResponse, status: number): LocalSpeechError {
  const message = response.error || `HeadTTS returned HTTP ${status}.`;
  if (response.code === 'VOICE_DOWNLOAD_FAILED' || response.code === 'VOICE_CACHE_FAILED') {
    return new LocalSpeechError('voice-loading', 'The selected HeadTTS voice could not be loaded.', message);
  }
  if (response.code === 'HEADTTS_VOICE_FAILED') {
    return new LocalSpeechError('voice-loading', 'The selected HeadTTS voice could not be loaded.', message);
  }
  if (response.code === 'HEADTTS_MODEL_LOADING') {
    return new LocalSpeechError(
      'model-loading',
      'The HeadTTS model could not be loaded. Check Hugging Face access and the inference-server logs.',
      message
    );
  }
  if (response.code === 'HEADTTS_TIMEOUT') {
    return new LocalSpeechError('timeout', 'HeadTTS took too long to generate this narration.', message);
  }
  if (response.code === 'HEADTTS_INVALID_RESPONSE') {
    return new LocalSpeechError('invalid-response', 'HeadTTS returned an invalid response.', message);
  }
  if (
    response.code === 'HEADTTS_UNAVAILABLE' ||
    response.code === 'HEADTTS_BUSY' ||
    response.code === 'SPEECH_RATE_LIMIT'
  ) {
    return new LocalSpeechError('server-unavailable', 'The HeadTTS server is unavailable.', message);
  }
  return new LocalSpeechError('synthesis', 'HeadTTS could not synthesize this narration.', message);
}

async function requestNarration(text: string, voice: string): Promise<HeadTTSResponse> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch('/api/speech/synthesize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, voice }),
        signal: controller.signal,
      });
      let payload: HeadTTSResponse;
      try {
        payload = (await response.json()) as HeadTTSResponse;
      } catch (error) {
        throw new LocalSpeechError(
          'invalid-response',
          'The narration server returned unreadable data.',
          getErrorDetail(error)
        );
      }
      if (!response.ok || payload.error) {
        throw errorFromResponse(payload, response.status);
      }
      return payload;
    } catch (error) {
      if (error instanceof LocalSpeechError) throw error;
      if (attempt === 0 && error instanceof TypeError) {
        await new Promise((resolve) => window.setTimeout(resolve, RETRY_DELAY_MS));
        continue;
      }
      if (controller.signal.aborted) {
        throw new LocalSpeechError(
          'timeout',
          'The narration request timed out. Check that the HeadTTS service is running and try again.',
          getErrorDetail(error)
        );
      }
      throw new LocalSpeechError(
        'server-unavailable',
        'Could not reach the HeadTTS narration server.',
        getErrorDetail(error)
      );
    } finally {
      window.clearTimeout(timeout);
    }
  }
  throw new LocalSpeechError('server-unavailable', 'Could not reach the HeadTTS narration server.');
}

function decodeWav(base64Audio: string): WavSegment {
  let binary: string;
  try {
    binary = atob(base64Audio);
  } catch (error) {
    throw new LocalSpeechError(
      'invalid-response',
      'HeadTTS returned audio that could not be decoded.',
      getErrorDetail(error)
    );
  }
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  const view = new DataView(bytes.buffer);
  if (
    bytes.length < 44 ||
    view.getUint32(0, false) !== 0x52494646 ||
    view.getUint32(8, false) !== 0x57415645
  ) {
    throw new LocalSpeechError('invalid-response', 'HeadTTS returned an invalid WAV audio file.');
  }

  let channels = 0;
  let sampleRate = 0;
  let bitsPerSample = 0;
  let audioData: Uint8Array | null = null;
  for (let offset = 12; offset + 8 <= bytes.length; ) {
    const chunkSize = view.getUint32(offset + 4, true);
    const chunkStart = offset + 8;
    const chunkEnd = chunkStart + chunkSize;
    if (chunkEnd > bytes.length) break;
    const chunkId = view.getUint32(offset, false);
    if (chunkId === 0x666d7420 && chunkSize >= 16) {
      if (view.getUint16(chunkStart, true) !== 1) {
        throw new LocalSpeechError('invalid-response', 'HeadTTS returned unsupported WAV audio.');
      }
      channels = view.getUint16(chunkStart + 2, true);
      sampleRate = view.getUint32(chunkStart + 4, true);
      bitsPerSample = view.getUint16(chunkStart + 14, true);
    } else if (chunkId === 0x64617461) {
      audioData = bytes.slice(chunkStart, chunkEnd);
    }
    offset = chunkEnd + (chunkSize % 2);
  }

  if (!audioData || channels < 1 || sampleRate < 1 || bitsPerSample !== 16) {
    throw new LocalSpeechError(
      'invalid-response',
      'HeadTTS returned WAV audio in an unsupported format.'
    );
  }
  return { data: audioData, channels, sampleRate, bitsPerSample };
}

function wavSegmentToBlob(segment: WavSegment): Blob {
  const blockAlign = segment.channels * (segment.bitsPerSample / 8);
  const output = new ArrayBuffer(44 + segment.data.length);
  const view = new DataView(output);
  const writeString = (offset: number, value: string) => {
    for (let index = 0; index < value.length; index += 1) {
      view.setUint8(offset + index, value.charCodeAt(index));
    }
  };
  writeString(0, 'RIFF');
  view.setUint32(4, 36 + segment.data.length, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, segment.channels, true);
  view.setUint32(24, segment.sampleRate, true);
  view.setUint32(28, segment.sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, segment.bitsPerSample, true);
  writeString(36, 'data');
  view.setUint32(40, segment.data.length, true);
  new Uint8Array(output, 44).set(segment.data);
  return new Blob([output], { type: 'audio/wav' });
}

function normalizeWord(word: string): string {
  return word.toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

function estimateWordTimings(text: string, duration: number): SpeechWordTiming[] {
  const tokens = [...text.matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu)];
  if (tokens.length === 0 || !Number.isFinite(duration) || duration <= 0) return [];

  const weights = tokens.map((token) =>
    Math.max(1, (token[0].toLowerCase().match(/[aeiouy]+/g) ?? []).length)
  );
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  const gap = tokens.length > 1 ? (duration * 0.08) / (tokens.length - 1) : 0;
  const spokenDuration = duration - gap * (tokens.length - 1);
  let cursor = 0;

  return tokens.map((token, index) => {
    const start = cursor;
    const end = start + (spokenDuration * weights[index]) / totalWeight;
    cursor = end + gap;
    return {
      charStart: token.index,
      charEnd: token.index + token[0].length,
      start,
      end,
    };
  });
}

function combineWavSegments(segments: HeadTTSSegment[], text: string): GeneratedLocalSpeech {
  if (segments.length === 0) {
    throw new LocalSpeechError('invalid-response', 'HeadTTS returned no audio for this narration.');
  }

  const decoded = segments.map((segment) => decodeWav(segment.audio));
  const first = decoded[0];
  if (
    decoded.some(
      (segment) =>
        segment.channels !== first.channels ||
        segment.sampleRate !== first.sampleRate ||
        segment.bitsPerSample !== first.bitsPerSample
    )
  ) {
    throw new LocalSpeechError(
      'invalid-response',
      'HeadTTS returned audio segments in incompatible formats.'
    );
  }

  const blockAlign = first.channels * (first.bitsPerSample / 8);
  const silenceLength =
    segments.length > 1
      ? Math.round(first.sampleRate * PAUSE_BETWEEN_SEGMENTS_SECONDS) * blockAlign
      : 0;
  const audioDataLength =
    decoded.reduce((total, segment) => total + segment.data.length, 0) +
    silenceLength * (segments.length - 1);
  const output = new ArrayBuffer(44 + audioDataLength);
  const view = new DataView(output);
  const writeString = (offset: number, value: string) => {
    for (let index = 0; index < value.length; index += 1) {
      view.setUint8(offset + index, value.charCodeAt(index));
    }
  };
  writeString(0, 'RIFF');
  view.setUint32(4, 36 + audioDataLength, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, first.channels, true);
  view.setUint32(24, first.sampleRate, true);
  view.setUint32(28, first.sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, first.bitsPerSample, true);
  writeString(36, 'data');
  view.setUint32(40, audioDataLength, true);

  const narrationTokens = [...text.matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu)];
  const wordTimings: SpeechWordTiming[] = [];
  let tokenCursor = 0;
  let outputOffset = 44;
  let timeOffset = 0;

  for (let segmentIndex = 0; segmentIndex < segments.length; segmentIndex += 1) {
    const segment = segments[segmentIndex];
    const audio = decoded[segmentIndex];
    new Uint8Array(output, outputOffset, audio.data.length).set(audio.data);

    for (let index = 0; index < segment.words.length; index += 1) {
      const targetWord = normalizeWord(segment.words[index]);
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
      const startMs = segment.wtimes[index];
      const durationMs = segment.wdurations[index];
      if (typeof startMs === 'number' && typeof durationMs === 'number') {
        wordTimings.push({
          charStart: token.index,
          charEnd: token.index + token[0].length,
          start: timeOffset + startMs / 1000,
          end: timeOffset + (startMs + durationMs) / 1000,
        });
      }
      tokenCursor = matchedToken + 1;
    }

    outputOffset += audio.data.length + (segmentIndex < segments.length - 1 ? silenceLength : 0);
    timeOffset += audio.data.length / (first.sampleRate * blockAlign);
    if (segmentIndex < segments.length - 1) {
      timeOffset += PAUSE_BETWEEN_SEGMENTS_SECONDS;
    }
  }

  const duration = audioDataLength / (first.sampleRate * blockAlign);
  const hasCompleteWordTimings =
    wordTimings.length === narrationTokens.length &&
    narrationTokens.every((token, index) => wordTimings[index]?.charStart === token.index);
  return {
    audio: new Blob([output], { type: 'audio/wav' }),
    wordTimings: hasCompleteWordTimings
      ? wordTimings
      : estimateWordTimings(text, duration),
    timingSource: hasCompleteWordTimings ? 'headtts' : 'estimated',
  };
}

export function synthesizeLocalSpeech(
  text: string,
  voice: string,
  onProgress?: (progress: LocalSpeechProgress | null) => void
): Promise<GeneratedLocalSpeech> {
  const key = `${voice}:${text}`;
  const existing = inFlightSynthesis.get(key);
  if (existing) return existing;

  onProgress?.(null);
  const task = requestNarration(text, voice).then((response) => {
    if (!Array.isArray(response.segments)) {
      throw new LocalSpeechError(
        'invalid-response',
        'The narration server did not return generated audio.'
      );
    }
    return combineWavSegments(response.segments, text);
  });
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

export async function synthesizeLocalSpeechStream(
  text: string,
  voice: string,
  onSegment: (segment: GeneratedSpeechSegment) => void,
  onDone?: () => void
): Promise<void> {
  const response = await fetch('/api/speech/synthesize-stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, voice }),
  });
  if (!response.ok) {
    let payload: HeadTTSResponse | null = null;
    try {
      payload = (await response.json()) as HeadTTSResponse;
    } catch {
      payload = null;
    }
    throw payload
      ? errorFromResponse(payload, response.status)
      : new LocalSpeechError('server-unavailable', 'Could not start streaming narration.');
  }
  if (!response.body) {
    throw new LocalSpeechError('invalid-response', 'The narration stream is not supported.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let charCursor = 0;

  while (true) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const events = buffer.split('\n\n');
    buffer = events.pop() ?? '';

    for (const eventBlock of events) {
      let eventName = 'message';
      let data = '';
      for (const line of eventBlock.split('\n')) {
        if (line.startsWith('event: ')) eventName = line.slice(7);
        if (line.startsWith('data: ')) data += line.slice(6);
      }
      if (!data) continue;

      let payload: Record<string, unknown>;
      try {
        payload = JSON.parse(data) as Record<string, unknown>;
      } catch {
        throw new LocalSpeechError('invalid-response', 'The narration stream returned invalid data.');
      }

      if (eventName === 'error') {
        throw new LocalSpeechError(
          'synthesis',
          typeof payload.error === 'string' ? payload.error : 'HeadTTS could not synthesize this narration.'
        );
      }
      if (eventName === 'done') {
        onDone?.();
        continue;
      }
      if (eventName !== 'segment') continue;

      const index = typeof payload.index === 'number' ? payload.index : 0;
      const segmentText = typeof payload.text === 'string' ? payload.text : '';
      const base64 = typeof payload.audio === 'string' ? payload.audio : '';
      if (!base64) continue;
      const decoded = decodeWav(base64);
      const blob = wavSegmentToBlob(decoded);
      const segmentWordTimings: SpeechWordTiming[] = [];
      const relativeStart = charCursor + Math.max(0, text.indexOf(segmentText, charCursor));
      charCursor = Math.max(charCursor, relativeStart + segmentText.length);
      const normalizedSegmentWords = Array.isArray(payload.words)
        ? payload.words.filter((word): word is string => typeof word === 'string')
        : [];
      const starts = Array.isArray(payload.wtimes)
        ? payload.wtimes.filter((time): time is number => typeof time === 'number')
        : [];
      const durations = Array.isArray(payload.wdurations)
        ? payload.wdurations.filter((duration): duration is number => typeof duration === 'number')
        : [];
      const segmentTokens = [...segmentText.matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu)];

      for (let wordIndex = 0; wordIndex < normalizedSegmentWords.length; wordIndex += 1) {
        const target = normalizeWord(normalizedSegmentWords[wordIndex]);
        const token = segmentTokens.find((candidate) => normalizeWord(candidate[0]) === target);
        if (!token) continue;
        if (typeof starts[wordIndex] !== 'number' || typeof durations[wordIndex] !== 'number') continue;
        segmentWordTimings.push({
          charStart: relativeStart + token.index,
          charEnd: relativeStart + token.index + token[0].length,
          start: starts[wordIndex] / 1000,
          end: (starts[wordIndex] + durations[wordIndex]) / 1000,
        });
      }

      onSegment({
        index,
        text: segmentText,
        audio: blob,
        wordTimings: segmentWordTimings,
      });
    }

    if (done) break;
  }
  onDone?.();
}
