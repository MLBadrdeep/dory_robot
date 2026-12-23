import io
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import wave
import httpx
import numpy as np
from voice import Voice
from companion import validate_base


class HostedTests(unittest.TestCase):
    def setUp(self):
        self.env = patch.dict(os.environ, {'SPEECH_PROVIDER':'hosted', 'STT_MODEL':'transcribe-test',
                            'TTS_MODEL':'speech-test', 'OPENAI_API_KEY':'unit-test-only'}, clear=True)
        self.env.start()
        self.addCleanup(self.env.stop)

    def test_hosted_audio_round_trip_format_and_auth(self):
        seen=[]
        def respond(request):
            seen.append(request)
            self.assertEqual(request.headers['authorization'],'Bearer unit-test-only')
            if request.url.path.endswith('transcriptions'):
                self.assertIn(b'RIFF',request.content)
                self.assertIn(b'transcribe-test',request.content)
                return httpx.Response(200,json={'text':'hello robot'})
            return httpx.Response(200,content=(np.ones(2400,dtype='<i2')*400).tobytes(),headers={'content-type':'application/octet-stream'})
        factory=httpx.Client
        with patch('voice.httpx.Client',side_effect=lambda **kw:factory(transport=httpx.MockTransport(respond))):
            voice=Voice()
            self.assertEqual(voice.transcribe(b'\0\0'*2000),'hello robot')
            with tempfile.TemporaryDirectory() as directory:
                path=voice.speak('Hello',Path(directory)/'voice.wav')
                with wave.open(str(path)) as w:
                    self.assertEqual((w.getnchannels(),w.getsampwidth(),w.getframerate(),w.getnframes()),(1,2,24000,2400))
        self.assertEqual(len(seen),2)

    def test_speech_rejects_json_and_excess_audio(self):
        factory=httpx.Client
        for content,kind in [(b'{}','application/json'),(b'\0'*1440002,'application/octet-stream'),(b'x','application/octet-stream')]:
            with patch('voice.httpx.Client',side_effect=lambda **kw:factory(transport=httpx.MockTransport(lambda req:httpx.Response(200,content=content,headers={'content-type':kind})))):
                with self.assertRaises(ValueError):Voice(False).speak('Hello','unused.wav')

    def test_remote_credentials_require_tls(self):
        for url in ['http://example.com/v1','https://user:secret@example.com/v1','file:///tmp/api','https://example.com/v1?key=secret']:
            with self.assertRaises(ValueError):validate_base(url)
        self.assertEqual(validate_base('http://127.0.0.1:1234/v1/'),'http://127.0.0.1:1234/v1')
