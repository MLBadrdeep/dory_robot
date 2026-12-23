import tempfile
from pathlib import Path
import unittest
import wave

from robot import RobotLink


class FakeSerial:
    def __init__(self, responses, data=b''):
        self.responses = list(responses)
        self.data = data
        self.writes = []
    def write(self, data):
        self.writes.append(data)
        return len(data)
    def read_until(self, *args):
        return (self.responses.pop(0) + '\n').encode() if self.responses else b''
    def read(self, count):
        value, self.data = self.data[:count], self.data[count:]
        return value


def link(serial):
    result = RobotLink.__new__(RobotLink)
    result.serial = serial
    return result


class RobotTests(unittest.TestCase):
    def test_microphone_transfer_is_exactly_framed(self):
        robot = link(FakeSerial(['END_AUDIO'], b'\x00\xff' * 1024))
        self.assertEqual(len(robot.read_audio('AUDIO 2048 16000')), 2048)
        for header in ['AUDIO 999999999 16000', 'AUDIO 33 16000', 'AUDIO 2000 24000']:
            with self.assertRaises(ValueError):
                robot.read_audio(header)

    def test_speaker_requires_correct_block_ack_and_playback_complete(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'clip.wav'
            with wave.open(str(path), 'wb') as w:
                w.setnchannels(1); w.setsampwidth(2); w.setframerate(24000); w.writeframes(b'\x00\x01' * 700)
            serial = FakeSerial(['READY_AUDIO', 'ACK 1024', 'ACK 1400', 'PLAYED'])
            link(serial).play(path)
            self.assertEqual(serial.writes[0], b'PLAY 1400 24000\n')
            self.assertEqual([len(x) for x in serial.writes[1:]], [1024, 376])
            with self.assertRaisesRegex(RuntimeError, 'acknowledgement'):
                link(FakeSerial(['READY_AUDIO', 'ACK 1023'])).play(path)

    def test_partial_usb_line_is_retained_across_timeouts(self):
        class Fragmented(FakeSerial):
            def read_until(self,*args):return self.responses.pop(0) if self.responses else b''
        robot=link(Fragmented([b'HEAD_STA',b'',b'TUS ready=1\n']))
        self.assertEqual(robot.line(),'')
        self.assertEqual(robot.line(),'')
        self.assertEqual(robot.line(),'HEAD_STATUS ready=1')

    def test_device_error_is_not_success(self):
        with self.assertRaisesRegex(RuntimeError, 'speaker_init'):
            link(FakeSerial(['ERROR speaker_init'])).wait('PLAYED')


if __name__ == '__main__':
    unittest.main()
