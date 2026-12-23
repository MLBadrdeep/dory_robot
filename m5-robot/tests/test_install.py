import struct
import unittest
from install_firmware import partitions,stackchan_slot


def image():
    data=bytearray(b'\xff'*(16*1024*1024))
    entries=[(1,2,0x9000,0x4000,'nvs'),(1,0,0xd000,0x2000,'otadata'),
             (0,16,0x20000,0x4f0000,'ota_0'),(0,17,0x510000,0x4f0000,'ota_1')]
    for i,(kind,subtype,offset,size,name) in enumerate(entries):
        data[0x8000+i*32:0x8000+(i+1)*32]=struct.pack('<HBBII16sI',0x50aa,kind,subtype,offset,size,name.encode(),0)
    return data


class InstallTests(unittest.TestCase):
    def test_only_matching_app_partition_can_be_written(self):
        data=image()
        self.assertEqual(stackchan_slot(data,0x510000,1000000)['name'],'ota_1')
        for offset,size in [(0x9000,1),(0,1000000),(0x510000,0x500000)]:
            with self.assertRaises(ValueError):stackchan_slot(data,offset,size)

    def test_unknown_partition_layout_fails_closed(self):
        data=image();data[0x8000]=0
        with self.assertRaises(ValueError):partitions(data)
        data=image();data[0x8004:0x8008]=struct.pack('<I',0xa000)
        with self.assertRaises(ValueError):stackchan_slot(data,0x510000,1000000)
