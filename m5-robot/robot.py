#!/usr/bin/env python3
"""USB face/microphone/speaker + configurable local or hosted AI."""
import argparse
from datetime import datetime, timezone
import fcntl
import json
import os
from pathlib import Path
import sys
import time
import wave
import queue

import httpx
import serial
from serial.tools import list_ports

import companion
import device
import panel
from motion_tools import reply_with_body, trim_history
from voice import Voice

ROOT = Path(__file__).resolve().parent
PROTOCOL = 'HELLO M5COMPANION/1 '


def event(kind, **data):
    value = {'time': datetime.now(timezone.utc).isoformat(), 'event': kind, **data}
    panel.update(value)
    print(json.dumps(value), flush=True)


class RobotLink:
    def __init__(self):
        port = device.matched_port(list_ports.comports())
        self.serial = serial.Serial(port=None, baudrate=115200, timeout=0.25, write_timeout=5)
        self.serial.dtr = False
        self.serial.rts = False
        self.serial.port = port
        self.serial.open()
        try:
            time.sleep(2)
            self.serial.reset_input_buffer()
            self.send('HELLO')
            line = self.wait(PROTOCOL, 10)
            if device.normalize(line.split()[2]) != device.normalize(device.SERIAL):
                raise ValueError('Firmware identity differs from the configured USB device')
            event('connected', port=port, identity=line)
        except BaseException:
            self.serial.close()
            raise

    def close(self):
        self.serial.close()

    def send(self, line):
        self.serial.write((line + '\n').encode('ascii'))

    def line(self):
        # Firmware control lines are short ASCII, while audio is read separately by length.
        raw = getattr(self, '_line_pending', b'') + self.serial.read_until(b'\n', 512)
        if len(raw)>1024:
            self._line_pending=b''
            raise RuntimeError('Oversized robot control line')
        if not raw.endswith(b'\n'):
            self._line_pending=raw
            return ''
        self._line_pending=b''
        return raw.decode('ascii', errors='replace').strip()

    def wait(self, prefix, timeout=10):
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            if prefix == 'PLAYED' and panel.stop_motion.is_set():
                panel.stop_motion.clear(); self.send('STOP')
            line = self.line()
            if line.startswith(prefix):
                return line
            if line.startswith('ERROR'):
                raise RuntimeError(line)
        raise TimeoutError('Robot did not acknowledge ' + prefix)

    def state(self, value):
        self.send('STATE ' + value)
        self.wait('OK')

    def ready(self):
        self.send('READY')
        self.wait('OK')

    def read_audio(self, header):
        fields = header.split()
        if len(fields) != 3:
            raise ValueError('Malformed microphone header')
        count, rate = map(int, fields[1:])
        if count <= 0 or count > 256000 or count % 2 or rate != 16000:
            raise ValueError('Invalid microphone length/rate')
        parts = bytearray()
        deadline = time.monotonic() + 20
        while len(parts) < count and time.monotonic() < deadline:
            parts.extend(self.serial.read(min(4096, count - len(parts))))
        if len(parts) != count:
            raise TimeoutError('Microphone transfer incomplete')
        self.wait('END_AUDIO')
        return bytes(parts)

    def play(self, path):
        with wave.open(str(path), 'rb') as wav:
            if (wav.getnchannels(), wav.getsampwidth(), wav.getframerate()) != (1, 2, 24000):
                raise ValueError('Expected mono 16-bit 24 kHz WAV')
            pcm = wav.readframes(wav.getnframes())
        if not pcm or len(pcm) > 1440000:
            raise ValueError('Audio must be between one sample and 30 seconds')
        self.send(f'PLAY {len(pcm)} 24000')
        self.wait('READY_AUDIO')
        for offset in range(0, len(pcm), 1024):
            chunk = pcm[offset:offset + 1024]
            self.serial.write(chunk)
            line = self.wait('ACK ')
            if line != f'ACK {offset + len(chunk)}':
                raise RuntimeError('Incorrect audio transfer acknowledgement')
        event('device_speaking')
        self.wait('PLAYED', 40)
        event('device_playback_completed', bytes=len(pcm), seconds=round(len(pcm)/48000, 2))


def run(args, voice, config):
    link = RobotLink()
    try:
        if args.play:
            link.play(args.play)
            return
        if args.capture:
            link.send('RECORD 4')
            pcm = link.read_audio(link.wait('AUDIO ', 15))
            with wave.open(str(args.capture), 'wb') as wav:
                wav.setnchannels(1); wav.setsampwidth(2); wav.setframerate(16000); wav.writeframes(pcm)
            link.ready()
            event('capture_saved', file=str(args.capture), bytes=len(pcm))
            return
        messages = [{'role': 'system', 'content': companion.SYSTEM +
                     ' Keep every answer under 45 words. You are speaking through an M5Stack lab companion.'}]
        with httpx.Client(timeout=httpx.Timeout(180, connect=10)) as client:
            if args.greeting:
                link.state('Making voice')
                path = voice.speak("Hi! I'm ready to chat. Tap my face, ask a question, then tap again when you're finished.", ROOT / 'outputs/greeting.wav')
                link.play(path)
            if args.prompt:
                user_text = args.prompt
            else:
                user_text = None
                event('ready', instruction='Tap the robot face, speak, tap again to finish; maximum 8 seconds')
            last_ping = time.monotonic()
            recording = False
            if config['profile'] == 'stackchan':
                link.send('GESTURES OFF'); link.wait('OK')
            while True:
                if panel.stop_motion.is_set():
                    panel.stop_motion.clear(); link.send('STOP'); link.wait('OK')
                if user_text is None and not recording:
                    try:
                        action = panel.controls.get_nowait()
                    except queue.Empty:
                        action = None
                    if action and action != 'listen':
                        link.send(action); link.wait('OK'); event('ready'); continue
                    if action == 'listen':
                        link.send('RECORD 8')
                        recording = True
                    try:
                        user_text = panel.questions.get_nowait() if action is None else None
                    except queue.Empty:
                        pass
                if user_text is None:
                    line = link.line()
                    if line.startswith('ERROR'):
                        raise RuntimeError(line)
                    if line.startswith('LISTENING'):
                        recording = True
                        event('listening')
                        continue
                    if line.startswith(('TOUCH ', 'TOUCH_STATUS ')):
                        event('touch', detail=line)
                        continue
                    if line.startswith('AUDIO '):
                        pcm = link.read_audio(line)
                        recording = False
                        event('transcribing')
                        link.state('Transcribing')
                        user_text = voice.transcribe(pcm)
                        if not user_text:
                            event('no_speech')
                            link.state('Please try again')
                            time.sleep(1)
                            link.ready()
                            event('ready')
                            user_text = None
                            continue
                    else:
                        if time.monotonic() - last_ping > 10:
                            link.send('PING')
                            last_ping = time.monotonic()
                        continue
                event('user', text=user_text)
                link.state('Thinking')
                messages.append({'role': 'user', 'content': user_text})
                start = time.monotonic()
                answer = (reply_with_body(client, config, messages, link, event)
                          if config['profile'] == 'stackchan' else companion.reply(client, config, messages))
                messages.append({'role': 'assistant', 'content': answer})
                messages = trim_history(messages)
                event('answer', text=answer, model_seconds=round(time.monotonic()-start,2))
                link.state('Making voice')
                path = voice.speak(answer, ROOT / 'outputs/latest-reply.wav')
                link.play(path)
                if args.prompt:
                    return
                user_text = None
                last_ping = time.monotonic()
    finally:
        try:
            if config["profile"] == "stackchan": link.send("STOP")
        except OSError: pass
        link.close()


def main():
    os.umask(0o077)
    (ROOT / 'run').mkdir(exist_ok=True)
    lock = (ROOT / 'run/robot.lock').open('w')
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        print('Robot bridge is already running. Tap the robot face to talk.', flush=True)
        return 0
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--greeting', action='store_true')
    parser.add_argument('--prompt', help='One typed turn, output on the physical speaker')
    parser.add_argument('--play', type=Path, help='Play one existing 24 kHz PCM WAV on the device')
    parser.add_argument('--capture', type=Path, help='Record four seconds from the robot for diagnostics')
    args = parser.parse_args()
    config = companion.settings()
    if not (args.play or args.capture or args.prompt):
        (ROOT / 'run/robot.pid').write_text(str(os.getpid()))
        panel.configure(config['profile'])
        panel.start()
    event('loading_voice')
    voice = None if args.play or args.capture else Voice(recognition=not bool(args.prompt))
    while True:
        try:
            run(args, voice, config)
            return 0
        except KeyboardInterrupt:
            event('stopped')
            return 0
        except (RuntimeError, TimeoutError, ValueError, OSError, httpx.HTTPError) as error:
            event('error', message=str(error))
            if args.play or args.capture or args.prompt:
                return 1
            event('reconnecting_in_5_seconds')
            time.sleep(5)


if __name__ == '__main__':
    sys.exit(main())
