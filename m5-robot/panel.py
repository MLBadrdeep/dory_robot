"""Loopback-only live demo panel. No remote web service or account required."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
from queue import Queue
from threading import Lock, Thread, Event

questions = Queue(maxsize=2)
controls = Queue(maxsize=1)
stop_motion = Event()
_lock = Lock()
_state = {'status': 'Starting', 'messages': [], 'events': [], 'profile': 'cores3'}


def configure(profile):
    with _lock:
        _state['profile'] = profile


def update(event):
    with _lock:
        kind = event['event']
        if kind == 'user':
            _state['messages'].append({'role':'you', 'text':event['text']})
            _state['status'] = 'Thinking'
        elif kind == 'answer':
            _state['messages'].append({'role':'companion', 'text':event['text']})
            _state['status'] = 'Making voice'
        elif kind == 'tool_call':
            _state['status'] = 'Checking head position' if event['tool']=='get_head_position' else 'Controlling head'
        elif kind == 'head_position':
            _state['head'] = event['pose']
        elif kind == 'tool_result':
            result = event['result']
            pose = result.get('measured')
            text = event['tool'].replace('_', ' ') + ': '
            if not result.get('ok'): text += result.get('error', 'Movement could not be confirmed')
            elif pose:
                direction='left' if pose['yaw_degrees']<0 else 'right'
                text += f"measured {abs(pose['yaw_degrees']):.1f}° {direction}, {pose['pitch_degrees']:.1f}° up"
            else: text += 'completed with position feedback'
            _state['messages'].append({'role':'movement', 'text':text})
        elif kind == 'listening':
            _state['status'] = 'Listening — speak to the robot'
        elif kind == 'transcribing':
            _state['status'] = 'Transcribing'
        elif kind == 'device_speaking':
            _state['status'] = 'Speaking'
        elif kind in {'connected','ready','device_playback_completed'}:
            _state['status'] = 'Ready to talk'
        elif kind == 'error':
            _state['status'] = event['message']
        elif kind == 'loading_voice':
            _state['status'] = 'Preparing speech'
        _state['messages'] = _state['messages'][-20:]
        _state['events'] = (_state['events'] + [event])[-15:]


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def respond(self, code, body, content_type='application/json'):
        self.send_response(code)
        self.send_header('Content-Type',content_type)
        self.send_header('Content-Length',str(len(body)))
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Content-Type-Options','nosniff')
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == '/':
            self.respond(200, (Path(__file__).parent / 'demo.html').read_bytes(), 'text/html; charset=utf-8')
        elif self.path == '/state':
            with _lock:
                data = json.dumps(_state).encode()
            self.respond(200, data)
        else:
            self.respond(404,b'{}')

    def do_POST(self):
        if self.path not in {'/ask', '/listen', '/motion'} or self.headers.get('Origin') != 'http://127.0.0.1:8767':
            self.respond(403,b'{}'); return
        if self.path == '/motion':
            try:
                size = int(self.headers.get('Content-Length', '0'))
                if not 0 < size <= 256: raise ValueError()
                action = json.loads(self.rfile.read(size))['action']
                if _state['profile'] != 'stackchan':
                    self.respond(400,b'{"error":"No head on this device profile"}'); return
                commands = {'left':'HEAD -20 5', 'right':'HEAD 20 5', 'up':'HEAD 0 20',
                            'center':'HEAD 0 5', 'gestures':'GESTURES ON', 'stop':'STOP'}
                if action not in commands: raise ValueError()
                if action == 'stop': stop_motion.set()
                else:
                    with _lock:
                        if _state['status'] != 'Ready to talk' or not controls.empty() or not questions.empty():
                            self.respond(409,b'{"error":"Wait until ready."}'); return
                        controls.put_nowait(commands[action])
                self.respond(200,b'{"queued":true}')
            except Exception: self.respond(400,b'{"error":"Invalid motion command"}')
            return
        if self.path == '/listen':
            with _lock:
                if _state['status'] != 'Ready to talk' or not controls.empty() or not questions.empty():
                    self.respond(409,b'{"error":"Wait until the robot is ready."}'); return
                controls.put_nowait('listen')
                _state['status'] = 'Starting microphone'
            self.respond(200,b'{"queued":true}'); return
        try:
            size = int(self.headers.get('Content-Length','0'))
            if not 0 < size <= 4096: raise ValueError()
            text = json.loads(self.rfile.read(size))['text'].strip()
            if not isinstance(text,str) or not 0 < len(text) <= 500: raise ValueError()
            questions.put_nowait(text)
            self.respond(200,b'{"queued":true}')
        except Exception:
            self.respond(400,b'{"error":"Enter a short question; wait for the current turn to finish."}')


def start():
    server = ThreadingHTTPServer(('127.0.0.1',8767),Handler)
    Thread(target=server.serve_forever,daemon=True).start()
    return server
