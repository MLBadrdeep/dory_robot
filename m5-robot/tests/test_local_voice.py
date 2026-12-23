import io
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch, MagicMock
import numpy as np
import soundfile as sf
from local_voice import LocalVoice


class LocalVoiceTests(unittest.TestCase):
    def audio(self, shape, rate=24000):
        b = io.BytesIO()
        sf.write(b, np.zeros(shape, dtype=np.float32), rate, format='WAV', subtype='PCM_16')
        return b.getvalue()

    @patch.dict(os.environ, {'TTS_BACKEND': 'qwen'})
    @patch('local_voice.ensure_voice_service')
    @patch('local_voice.httpx.Client')
    def test_qwen_audio_is_validated_before_writing_for_device(self, client, ensure):
        response = MagicMock()
        client.return_value.__enter__.return_value.post.return_value = response
        voice = LocalVoice(recognition=False)
        ensure.assert_called_once()
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp) / 'voice.wav'
            response.content = self.audio(2400)
            voice.speak('Hello.', target)
            audio, rate = sf.read(target)
            self.assertEqual((len(audio), rate), (2400, 24000))
            for shape, rate in [((2400, 2), 24000), (2400, 16000), (720001, 24000)]:
                response.content = self.audio(shape, rate)
                with self.assertRaises(ValueError):
                    voice.speak('Hello.', target)
            client.return_value.__enter__.return_value.post.assert_called_with(
                'http://127.0.0.1:8766/synthesize', json={'text': 'Hello.'})
            self.assertFalse(client.call_args.kwargs['trust_env'])

    @patch.dict(os.environ, {'TTS_BACKEND': 'qwen'})
    @patch('local_voice.ensure_voice_service')
    @patch('local_voice.httpx.Client')
    def test_speech_is_normalized_to_the_configured_level(self, client, ensure):
        response = MagicMock()
        client.return_value.__enter__.return_value.post.return_value = response
        voice = LocalVoice(recognition=False)
        quiet = 0.2 * np.sin(np.linspace(0, 200 * np.pi, 24000, dtype=np.float32))
        b = io.BytesIO()
        sf.write(b, quiet, 24000, format='WAV', subtype='PCM_16')
        response.content = b.getvalue()
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, {'SPEECH_PEAK': ''}):
            target = Path(tmp) / 'voice.wav'
            env_file = Path(tmp) / '.env'
            with patch('local_voice.ENV_FILE', env_file):
                voice.speak('Hello.', target)
                audio, rate = sf.read(target, dtype='float32')
                self.assertEqual(rate, 24000)
                self.assertAlmostEqual(float(np.max(np.abs(audio))), 0.5, places=3)
                self.assertLessEqual(float(np.max(np.abs(audio))), 1.0)
                # The level is read from .env on every reply, so no restart is needed.
                env_file.write_text('SPEECH_PEAK=0.8\n')
                voice.speak('Hello.', target)
                audio, _ = sf.read(target, dtype='float32')
                self.assertAlmostEqual(float(np.max(np.abs(audio))), 0.8, places=3)
                env_file.write_text('SPEECH_PEAK=loud\n')
                voice.speak('Hello.', target)
                audio, _ = sf.read(target, dtype='float32')
                self.assertAlmostEqual(float(np.max(np.abs(audio))), 0.5, places=3)
                env_file.unlink()
                with patch.dict(os.environ, {'SPEECH_PEAK': '0.25'}):
                    voice.speak('Hello.', target)
                audio, _ = sf.read(target, dtype='float32')
                self.assertAlmostEqual(float(np.max(np.abs(audio))), 0.25, places=3)
                # Silence must stay silent rather than being amplified into noise.
                response.content = self.audio(2400)
                voice.speak('Hello.', target)
                audio, _ = sf.read(target, dtype='float32')
                self.assertEqual(float(np.max(np.abs(audio))), 0.0)
