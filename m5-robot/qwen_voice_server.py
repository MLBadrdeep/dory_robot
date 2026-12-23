#!/usr/bin/env python3
"""Local-only, persistent Qwen voice-design worker in its isolated MLX environment."""
import fcntl
from http.server import BaseHTTPRequestHandler, HTTPServer
import io
import json
import os
from pathlib import Path
import time

ROOT = Path(__file__).resolve().parent
IDENTITY = 'm5-companion-qwen-voice-v1'


def main():
    os.umask(0o077)
    lock = (ROOT / 'run/voice.lock').open('a')
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        return
    import mlx.core as mx
    import numpy as np
    import soundfile as sf
    from mlx_audio.tts.utils import load_model
    model = load_model(str(ROOT / 'models/qwen-voice-design'))
    profile = json.loads((ROOT / 'voice_profile.json').read_text())

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def respond(self, code, body, kind='application/json'):
            self.send_response(code)
            self.send_header('Content-Type', kind)
            self.send_header('Content-Length', str(len(body)))
            self.send_header('Cache-Control', 'no-store')
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            if self.path == '/health':
                self.respond(200, json.dumps({'service': IDENTITY, 'voice': profile['name']}).encode())
            else:
                self.respond(404, b'{}')

        def do_POST(self):
            if self.path != '/synthesize' or self.headers.get('Origin'):
                self.respond(403, b'{}'); return
            try:
                size = int(self.headers.get('Content-Length', '0'))
                if not 0 < size <= 8192:
                    raise ValueError('Invalid request length')
                text = json.loads(self.rfile.read(size))['text']
                if not isinstance(text, str) or not 0 < len(text.strip()) <= 600:
                    raise ValueError('Expected 1–600 characters')
            except (ValueError, KeyError, TypeError):
                self.respond(400, b'{"error":"Invalid speech request"}'); return
            started = time.monotonic()
            try:
                mx.random.seed(profile['seed'])
                chunks = []
                for result in model.generate_voice_design(
                    text=text.strip(), language='English', instruct=profile['description'],
                    max_tokens=360, temperature=0.7, verbose=False,
                ):
                    if result.sample_rate != 24000:
                        raise ValueError('Expected 24 kHz model output')
                    chunks.append(np.array(result.audio, dtype=np.float32).reshape(-1))
                samples = np.concatenate(chunks)
                if not len(samples) or len(samples) > 720000 or not np.isfinite(samples).all():
                    raise ValueError('Audio exceeds device limits or is invalid')
                output = io.BytesIO()
                sf.write(output, samples, 24000, format='WAV', subtype='PCM_16')
                self.respond(200, output.getvalue(), 'audio/wav')
                print(json.dumps({'event':'synthesized','seconds':round(len(samples)/24000,2),
                                  'generation_seconds':round(time.monotonic()-started,2)}), flush=True)
                mx.clear_cache()
            except Exception as error:
                print(json.dumps({'event':'error','message':str(error)}), flush=True)
                self.respond(500, b'{"error":"Local voice generation failed; see run/voice.log"}')

    server = HTTPServer(('127.0.0.1', 8766), Handler)
    (ROOT / 'run/voice.pid').write_text(str(os.getpid()))
    print(json.dumps({'event':'ready','service':IDENTITY}), flush=True)
    server.serve_forever()


if __name__ == '__main__':
    main()
