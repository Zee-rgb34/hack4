export const HEADTTS_VOICES = [
  { id: 'af_bella', label: 'Bella · American English · Female' },
  { id: 'af_heart', label: 'Heart · American English · Female' },
  { id: 'af_sarah', label: 'Sarah · American English · Female' },
  { id: 'am_michael', label: 'Michael · American English · Male' },
  { id: 'am_fenrir', label: 'Fenrir · American English · Male' },
  { id: 'bf_emma', label: 'Emma · British English · Female' },
  { id: 'bf_isabella', label: 'Isabella · British English · Female' },
  { id: 'bm_george', label: 'George · British English · Male' },
  { id: 'bm_lewis', label: 'Lewis · British English · Male' },
] as const;

export type HeadTTSVoiceId = (typeof HEADTTS_VOICES)[number]['id'];

export const DEFAULT_HEADTTS_VOICE: HeadTTSVoiceId = 'af_bella';
