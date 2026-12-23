"""Free local speech generation and recognition; models cached in this project."""
from pathlib import Path
import os
import io
import subprocess
import time
from dotenv import dotenv_values
import httpx
import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parent
ENV_FILE = ROOT / '.env'
DEFAULT_PEAK = 0.5  # half amplitude; SPEECH_PEAK in .env overrides, 0.05 to 1.0


class LocalVoice:
    def __init__(self, recognition=True):
        self.backend = os.getenv('TTS_BACKEND', 'kokoro')
        self.tts = None
        if self.backend == 'qwen':
            ensure_voice_service()
        elif self.backend == 'kokoro':
            from kokoro_onnx import Kokoro
            self.tts = Kokoro(str(ROOT / 'models/kokoro-v1.0.onnx'), str(ROOT / 'models/voices-v1.0.bin'))
        else:
            raise ValueError('TTS_BACKEND must be qwen or kokoro')
        self.stt = None
        if recognition:
            from faster_whisper import WhisperModel
            self.stt = WhisperModel('base.en', device='cpu', compute_type='int8', cpu_threads=4,
                                   download_root=str(ROOT / 'models/whisper'), local_files_only=True,
                                   revision='3d3d5dee26484f91867d81cb899cfcf72b96be6c')

    def speak(self, text, path):
        if self.backend == 'qwen':
            with httpx.Client(timeout=httpx.Timeout(180, connect=3), trust_env=False) as client:
                response = client.post('http://127.0.0.1:8766/synthesize', json={'text': text})
                response.raise_for_status()
            samples, rate = sf.read(io.BytesIO(response.content), dtype='float32')
        else:
            samples, rate = self.tts.create(text, voice=os.getenv('KOKORO_VOICE', 'am_michael'), speed=0.97, lang='en-us')
        # Keep clips within firmware's 30 second buffer. Do not truncate mid-sentence.
        if rate != 24000 or samples.ndim != 1 or not len(samples) or len(samples) > 24000 * 30 or not np.isfinite(samples).all():
            raise ValueError('Voice reply exceeds the 30-second device limit or unexpected sample rate')
        path = Path(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        sf.write(str(path), loudest(samples), rate, subtype='PCM_16')
        return path

    def transcribe(self, pcm):
        data = np.frombuffer(pcm, dtype='<i2').astype(np.float32) / 32768.0
        if len(data) < 1600 or np.sqrt(np.mean(data * data)) < 0.0005:
            return ''
        segments, _ = self.stt.transcribe(data, language='en', beam_size=3, vad_filter=True,
                                         condition_on_previous_text=False)
        return ' '.join(s.text.strip() for s in segments).strip()


def loudest(samples):
    """Peak-normalize speech so every reply drives the robot speaker at a set level.

    The device volume is fixed in firmware (SPEAKER_VOLUME); this removes the
    quiet, variable levels the TTS models produce. SPEECH_PEAK (0.05-1.0) sets
    the loudness and is re-read from .env on every reply, so edits apply to the
    next answer without restarting the bridge.
    """
    setting = dotenv_values(ENV_FILE).get('SPEECH_PEAK') or os.getenv('SPEECH_PEAK') or DEFAULT_PEAK
    try:
        target = min(1.0, max(0.05, float(setting)))
    except ValueError:
        target = DEFAULT_PEAK
    peak = float(np.max(np.abs(samples)))
    if peak < 1e-4:
        return samples
    return (samples * (target / peak)).astype(np.float32)


def ensure_voice_service():
    """Reuse or start our fixed loopback worker; never send speech to a remote service."""
    def ready():
        try:
            with httpx.Client(timeout=2, trust_env=False) as client:
                response = client.get('http://127.0.0.1:8766/health')
            if response.json().get('service') != 'm5-companion-qwen-voice-v1':
                raise RuntimeError('Port 8766 belongs to another service')
            return response.status_code == 200
        except (httpx.ConnectError, httpx.TimeoutException):
            return False
    if ready():
        return
    interpreter = ROOT / '.venv-voice/bin/python'
    if not interpreter.exists() or not (ROOT / 'models/qwen-voice-design/model.safetensors').exists():
        raise RuntimeError('Run setup_qwen_voice.py first; local voice model is missing')
    (ROOT / 'run').mkdir(exist_ok=True)
    with (ROOT / 'run/voice.log').open('a') as log:
        process = subprocess.Popen([str(interpreter), str(ROOT / 'qwen_voice_server.py')],
                                   cwd=ROOT, stdout=log, stderr=log, start_new_session=True)
    for _ in range(120):
        if ready():
            return
        if process.poll() is not None:
            # Another bridge may have won the worker lock.
            if ready(): return
            raise RuntimeError('Local voice worker stopped; see run/voice.log')
        time.sleep(.5)
    raise RuntimeError('Local voice worker did not start; see run/voice.log')
