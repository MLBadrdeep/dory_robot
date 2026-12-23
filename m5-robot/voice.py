"""Choose local Whisper/TTS or compatible hosted transcription and speech APIs."""
import io
import os
from pathlib import Path
import wave
import httpx
import numpy as np
from companion import validate_base, headers


def audio_config(kind):
    return {'base':validate_base(os.getenv(kind+'_BASE_URL', 'https://api.openai.com/v1')),
            'key':os.getenv(kind+'_API_KEY') or os.getenv('OPENAI_API_KEY', ''),
            'model':os.environ[kind+'_MODEL']}


def wav_bytes(pcm, rate):
    out = io.BytesIO()
    with wave.open(out, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(rate); w.writeframes(pcm)
    return out.getvalue()


class Voice:
    def __init__(self, recognition=True):
        self.provider = os.getenv('SPEECH_PROVIDER', 'local')
        if self.provider == 'local':
            from local_voice import LocalVoice
            self.local = LocalVoice(recognition=recognition)
        elif self.provider == 'hosted':
            self.tts = audio_config('TTS')
            self.stt = audio_config('STT') if recognition else None
        else:
            raise ValueError('SPEECH_PROVIDER must be local or hosted')

    def transcribe(self, pcm):
        if not pcm or len(pcm) % 2 or len(pcm) > 256000:
            raise ValueError('Expected at most 8 seconds of mono PCM16 at 16 kHz')
        if self.provider == 'local':
            return self.local.transcribe(pcm)
        with httpx.Client(timeout=httpx.Timeout(180, connect=10)) as client:
            response = client.post(self.stt['base']+'/audio/transcriptions', headers=headers(self.stt),
                                   data={'model':self.stt['model']},
                                   files={'file':('input.wav', wav_bytes(pcm,16000), 'audio/wav')})
            response.raise_for_status()
        text = response.json().get('text')
        if not isinstance(text, str):
            raise ValueError('Transcription API did not return a text field')
        return text.strip()

    def speak(self, text, path):
        if self.provider == 'local':
            return self.local.speak(text, path)
        # OpenAI PCM contract: signed little-endian 16-bit mono, 24 kHz.
        # Providers with another audio contract need an adapter, not this setting.
        with httpx.Client(timeout=httpx.Timeout(180, connect=10)) as client:
            with client.stream('POST', self.tts['base']+'/audio/speech', headers=headers(self.tts),
                               json={'model':self.tts['model'], 'input':text,
                                     'voice':os.getenv('TTS_VOICE','coral'), 'response_format':'pcm'}) as response:
                response.raise_for_status()
                if response.headers.get('content-type','').split(';')[0] not in {
                    'audio/pcm','audio/raw','audio/L16','application/octet-stream'}:
                    raise ValueError('Speech API returned an unexpected audio type')
                pcm = bytearray()
                for block in response.iter_bytes():
                    pcm.extend(block)
                    if len(pcm)>1440000:
                        raise ValueError('Speech exceeds the 30-second robot buffer; request a shorter answer')
        if not pcm or len(pcm)%2:
            raise ValueError('Speech API returned invalid PCM16 audio')
        from local_voice import loudest
        samples = np.frombuffer(pcm,dtype='<i2').astype(np.float32)/32768.0
        normalized = (np.clip(loudest(samples),-1,1)*32767).astype('<i2').tobytes()
        path = Path(path); path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(wav_bytes(normalized,24000))
        return path
