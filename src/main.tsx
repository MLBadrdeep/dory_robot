/**
 * Client composition root: wires infrastructure adapters to the UI.
 * No configuration lives here; the assistant profile comes from the server (.env).
 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import type { ClientDeps } from './application/ports.ts';
import { MicCapture } from './infrastructure/audio/micCapture.ts';
import { PcmAudioPlayer } from './infrastructure/audio/pcmAudioPlayer.ts';
import { createGeminiLiveConnector } from './infrastructure/gemini/geminiLiveConnector.ts';
import { createAssistantApi } from './infrastructure/http/assistantApi.ts';
import { App } from './ui/App.tsx';
import './index.css';

const deps: ClientDeps = {
  api: createAssistantApi(),
  connector: createGeminiLiveConnector(),
  createAudioOutput: (sampleRate, onPlaybackStateChange) =>
    new PcmAudioPlayer({ sampleRate, onPlaybackStateChange }),
  createAudioInput: (sampleRate, onAudioChunk, onError) =>
    new MicCapture({ sampleRate, onAudioChunk, onError }),
};

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root container #root not found.');
}

createRoot(rootElement).render(
  <StrictMode>
    <App deps={deps} />
  </StrictMode>,
);
