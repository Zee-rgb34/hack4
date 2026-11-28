declare module '@met4citizen/headtts' {
  export interface HeadTTSMessage {
    type: 'audio' | 'error';
    data?: {
      audio?: AudioBuffer;
      error?: string;
      words?: string[];
      wtimes?: number[];
      wdurations?: number[];
    };
  }

  export class HeadTTS {
    constructor(settings?: Record<string, unknown>);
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
}
