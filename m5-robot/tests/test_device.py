from pathlib import Path
import json
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch
import device


class DeviceTests(unittest.TestCase):
    def test_exact_device_not_first_serial_port(self):
        target=SimpleNamespace(vid=0x303A,pid=0x1001,serial_number='AA-BB-CC-DD-EE-FF',device='/dev/target')
        other=SimpleNamespace(vid=0x303A,pid=0x1001,serial_number='11-22-33-44-55-66',device='/dev/other')
        with patch.object(device,'SERIAL','AA:BB:CC:DD:EE:FF'):
            self.assertEqual(device.matched_port([other,target]),'/dev/target')
            for ports in [[other],[target,target]]:
                with self.assertRaises(ValueError):device.matched_port(ports)
        with patch.object(device,'SERIAL',''):
            with self.assertRaises(ValueError):device.matched_port([target])

    def test_backup_identity_and_checksum_are_both_required(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(device,'SERIAL','AA:BB:CC:DD:EE:FF'):
            root=Path(directory);image=root/'flash.bin'
            with image.open('wb') as stream:stream.truncate(device.FLASH_SIZE)
            manifest={'device_usb_serial':device.SERIAL,'bytes':device.FLASH_SIZE,'file':image.name,'sha256':device.sha256(image)}
            path=root/'manifest.json';path.write_text(json.dumps(manifest))
            self.assertEqual(device.verify(path)['bytes'],device.FLASH_SIZE)
            with image.open('r+b') as stream:stream.write(b'x')
            with self.assertRaisesRegex(ValueError,'checksum'):device.verify(path)
            manifest['device_usb_serial']='11:22:33:44:55:66';path.write_text(json.dumps(manifest))
            with self.assertRaisesRegex(ValueError,'different device'):device.verify(path)
