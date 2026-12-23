#!/usr/bin/env python3
"""Download public local speech models. No API key, subscription or inference fee."""
from pathlib import Path
import hashlib
import subprocess
from faster_whisper import WhisperModel

ROOT = Path(__file__).resolve().parent
MODELS = ROOT / 'models'
ASSETS = {
    'kokoro-v1.0.onnx': '7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5',
    'voices-v1.0.bin': 'bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d',
}


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def main():
    MODELS.mkdir(exist_ok=True)
    for name, checksum in ASSETS.items():
        target = MODELS / name
        if target.exists() and digest(target) == checksum:
            print('Verified', name, flush=True)
            continue
        partial = MODELS / (name + '.part')
        url = 'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/' + name
        subprocess.run(['curl', '-fL', '--retry', '2', url, '-o', str(partial)], check=True)
        if digest(partial) != checksum:
            raise ValueError('Model checksum changed: ' + name)
        partial.replace(target)
    WhisperModel('base.en', device='cpu', compute_type='int8',
                 download_root=str(MODELS / 'whisper'), revision='3d3d5dee26484f91867d81cb899cfcf72b96be6c')
    print('Local voice and speech recognition models ready.', flush=True)


if __name__ == '__main__':
    main()
