"""Exercise browser microphone requests against the actual HTTP handler."""
from http.server import ThreadingHTTPServer
from threading import Thread
import unittest
import httpx
import panel


class PanelTests(unittest.TestCase):
    def setUp(self):
        for q in (panel.questions, panel.controls):
            while not q.empty():
                q.get_nowait()
        panel.configure('stackchan')
        panel.update({'event': 'ready'})
        self.server = ThreadingHTTPServer(('127.0.0.1', 0), panel.Handler)
        self.thread = Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.client = httpx.Client(base_url=f'http://127.0.0.1:{self.server.server_port}', trust_env=False)

    def tearDown(self):
        self.client.close()
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()

    def test_microphone_rejects_other_origins_and_duplicate_requests(self):
        self.assertEqual(self.client.post('/listen').status_code, 403)
        self.assertTrue(panel.controls.empty())
        headers = {'Origin': 'http://127.0.0.1:8767'}
        self.assertEqual(self.client.post('/listen', headers=headers).status_code, 200)
        self.assertEqual(self.client.post('/listen', headers=headers).status_code, 409)
        self.assertEqual(panel.controls.get_nowait(), 'listen')
        panel.update({'event': 'listening'})
        self.assertIn('Listening', self.client.get('/state').json()['status'])
        self.assertEqual(self.client.post('/listen', headers=headers).status_code, 409)


    def test_motion_rejects_arbitrary_commands_and_accepts_stop_while_busy(self):
        headers = {'Origin': 'http://127.0.0.1:8767'}
        panel.stop_motion.clear()
        self.assertEqual(self.client.post('/motion', headers=headers, json={'action':'HEAD 180 90'}).status_code,400)
        self.assertTrue(panel.controls.empty())
        panel.update({'event':'device_speaking'})
        self.assertEqual(self.client.post('/motion', headers=headers, json={'action':'left'}).status_code,409)
        self.assertEqual(self.client.post('/motion', headers=headers, json={'action':'stop'}).status_code,200)
        self.assertTrue(panel.stop_motion.is_set())
        panel.stop_motion.clear()

    def test_cores3_rejects_motor_commands(self):
        panel.configure('cores3')
        headers = {'Origin': 'http://127.0.0.1:8767'}
        self.assertEqual(self.client.post('/motion', headers=headers, json={'action':'left'}).status_code,400)
        self.assertTrue(panel.controls.empty())
