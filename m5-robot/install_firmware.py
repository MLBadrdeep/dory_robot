#!/usr/bin/env python3
"""Build firmware; installation requires an explicit flag and a verified private backup."""
import argparse
import fcntl
import json
from pathlib import Path
import struct
import subprocess
import sys
import device
from serial.tools import list_ports

ROOT = Path(__file__).resolve().parent


def partitions(image):
    entries = []
    for offset in range(0x8000, 0x9000, 32):
        magic, kind, subtype, address, size, label, flags = struct.unpack('<HBBII16sI', image[offset:offset+32])
        if magic in (0xFFFF, 0xEBEB):
            break
        if magic != 0x50AA:
            raise ValueError('Unrecognized partition table; stop and inspect manually')
        if address+size > len(image):
            raise ValueError('Partition exceeds backup')
        entries.append({'type':kind,'subtype':subtype,'offset':address,'size':size,
                        'name':label.split(b'\0')[0].decode('ascii')})
    if not entries:
        raise ValueError('No partitions found')
    return entries


def stackchan_slot(original, address, size):
    entries = partitions(original)
    # This build's Preferences library uses the factory NVS address in its partition CSV.
    expected = {'nvs':(0x9000,0x4000), 'otadata':(0xd000,0x2000),
                'ota_0':(0x20000,0x4f0000), 'ota_1':(0x510000,0x4f0000)}
    for name, value in expected.items():
        if not any(e['name']==name and (e['offset'],e['size'])==value for e in entries):
            raise ValueError('Unsupported factory layout; adapt partition CSV and review before flashing')
    slot = next((e for e in entries if e['type']==0 and e['offset']==address),None)
    if not slot or size>slot['size']:
        raise ValueError('App offset must be a known application partition with enough space')
    return slot


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--profile', choices=['cores3','stackchan'], required=True)
    parser.add_argument('--backup', type=Path, help='Manifest produced by device.py backup')
    parser.add_argument('--inspect', action='store_true', help='Print backup partition candidates; no hardware access')
    parser.add_argument('--install', action='store_true')
    parser.add_argument('--active-app-offset', type=lambda s:int(s,0), help='StackChan: address verified in YOUR factory boot log')
    args = parser.parse_args()
    if args.install and args.inspect:
        parser.error('--inspect cannot be combined with --install')
    backup = device.verify(args.backup) if args.backup else None
    if args.inspect:
        if not backup: parser.error('--inspect requires --backup')
        print(json.dumps(partitions(Path(backup['verified']).read_bytes()),indent=2))
        print('These are partition candidates, not proof of the active slot. Read the factory boot log.')
        return
    if args.install and not backup: parser.error('--install requires --backup')
    if args.install and args.profile=='stackchan' and args.active_app_offset is None:
        parser.error('StackChan needs --active-app-offset from your factory boot log; see docs/stackchan.md')
    firmware = ROOT/'firmware'/args.profile
    subprocess.run([sys.executable,'-m','platformio','run','-d',str(firmware)],check=True)
    image = firmware/'.pio/build'/args.profile/'firmware.bin'
    print(json.dumps({'file':str(image.relative_to(ROOT)),'bytes':image.stat().st_size,'sha256':device.sha256(image)}))
    if not args.install: return
    (ROOT/'run').mkdir(exist_ok=True)
    with (ROOT/'run/robot.lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        port = device.matched_port(list_ports.comports())
        cmd = [sys.executable,'-m','esptool','--chip','esp32s3','--port',port,'--baud','921600']
        if args.profile=='stackchan':
            original = Path(backup['verified']).read_bytes()
            stackchan_slot(original,args.active_app_offset,image.stat().st_size)
            check=ROOT/'run/preinstall-layout.bin'
            subprocess.run(cmd+['read-flash','0x8000','0x8000',str(check)],check=True)
            current=check.read_bytes()
            if len(current)!=0x8000 or current[:0x1000]!=original[0x8000:0x9000] or current[0x5000:0x7000]!=original[0xd000:0xf000]:
                raise ValueError('Partition table or OTA selection changed since backup; reassess and back up again')
            device.matched_port(list_ports.comports())
            subprocess.run(cmd+['write-flash',hex(args.active_app_offset),str(image)],check=True)
        else:
            # Explicitly replaces the S3 app AND boot/partition layout; backup is essential.
            subprocess.run([sys.executable,'-m','platformio','run','-d',str(firmware),'-t','upload','--upload-port',port],check=True)


if __name__=='__main__':
    main()
