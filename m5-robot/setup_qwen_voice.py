#!/usr/bin/env python3
"""Install the free local accent-capable voice worker without changing the robot env."""
import json
from pathlib import Path
import subprocess
import venv
from huggingface_hub import snapshot_download

ROOT = Path(__file__).resolve().parent

def main():
    target = ROOT / '.venv-voice'
    if not (target / 'bin/python').exists():
        venv.EnvBuilder(with_pip=True).create(target)
    subprocess.run([str(target / 'bin/python'), '-m', 'pip', 'install', '-r',
                    str(ROOT / 'requirements-voice-lock.txt')], check=True)
    model = json.loads((ROOT / 'voice-model.json').read_text())
    snapshot_download(model['repo'], revision=model['revision'],
                      local_dir=str(ROOT / 'models/qwen-voice-design'), max_workers=3)
    print('Ready. Set TTS_BACKEND=qwen in .env, then run python robot.py.')

if __name__ == '__main__':
    main()
