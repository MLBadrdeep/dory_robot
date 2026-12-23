#!/usr/bin/env python3
"""Identify, inspect and back up a configured CoreS3-family device over USB. No flash-write commands."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

from serial.tools import list_ports

ROOT = Path(__file__).resolve().parent
from dotenv import load_dotenv
load_dotenv(ROOT / ".env", override=False)
SERIAL = os.getenv("DEVICE_SERIAL", "")
FLASH_SIZE = 16 * 1024 * 1024


def normalize(value):
    return (value or "").replace(":", "").replace("-", "").upper()


def matched_port(ports):
    if not normalize(SERIAL):
        raise ValueError("Set DEVICE_SERIAL in .env after running python device.py list")
    matches = [p for p in ports if p.vid == 0x303A and p.pid == 0x1001
               and normalize(p.serial_number) == normalize(SERIAL)]
    if len(matches) != 1:
        raise ValueError(f"Expected one USB device with serial {SERIAL}; found {len(matches)}. Check cable/power.")
    return matches[0].device


def sha256(path):
    with Path(path).open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def verify(manifest_path):
    manifest_path = Path(manifest_path)
    manifest = json.loads(manifest_path.read_text())
    image = manifest_path.parent / manifest["file"]
    if normalize(manifest["device_usb_serial"]) != normalize(SERIAL):
        raise ValueError("Backup belongs to a different device.")
    if manifest["bytes"] != FLASH_SIZE or image.stat().st_size != FLASH_SIZE:
        raise ValueError("Expected full 16 MiB S3 flash image.")
    if sha256(image) != manifest["sha256"]:
        raise ValueError("Backup checksum mismatch.")
    return {"verified": str(image), "bytes": FLASH_SIZE, "sha256": manifest["sha256"],
            "scope": "S3 flash only; excludes servo and other controller storage"}


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    subs = parser.add_subparsers(dest="action", required=True)
    subs.add_parser("list", help="List USB ports without opening them")
    subs.add_parser("identify", help="List exact matching USB device; does not open/reset it")
    subs.add_parser("probe", help="Read chip/flash identity; resets board and runs RAM helper")
    subs.add_parser("backup", help="Read full S3 flash into a new timestamped folder; resets board")
    check = subs.add_parser("verify", help="Verify local backup; no hardware access")
    check.add_argument("manifest", type=Path)
    args = parser.parse_args()
    try:
        if args.action == "list":
            print(json.dumps([{ "port": p.device, "serial": p.serial_number, "vid": p.vid, "pid": p.pid } for p in list_ports.comports()], indent=2))
            return 0
        if args.action == "verify":
            print(json.dumps(verify(args.manifest), indent=2))
            return 0
        port = matched_port(list_ports.comports())
        print(f"Confirmed device {SERIAL} on {port}", flush=True)
        if args.action == "identify":
            return 0
        command = [sys.executable, "-m", "esptool", "--chip", "esp32s3", "--port", port, "--baud", "921600"]
        if args.action == "probe":
            subprocess.run(command + ["flash-id"], check=True)
        else:
            folder = ROOT / "backups" / datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
            folder.mkdir(parents=True, mode=0o700)
            image = folder / "s3-flash-16MB.bin"
            print(f"Reading to {folder}; typically about two minutes. Keep USB connected.", flush=True)
            with (folder / "read.log").open("w") as log:
                subprocess.run(command + ["read-flash", "0", "ALL", str(image)], stdout=log,
                               stderr=subprocess.STDOUT, check=True)
            if image.stat().st_size != FLASH_SIZE:
                raise ValueError("Unexpected flash size; read image saved but not accepted as full backup.")
            manifest = {"device_usb_serial": SERIAL, "chip": "ESP32-S3", "bytes": FLASH_SIZE,
                        "file": image.name, "sha256": sha256(image), "scope": "S3 only; excludes H2, servo EEPROM and separate controller storage",
                        "completed_utc": datetime.now(timezone.utc).isoformat(), "read_tool": "esptool 5.4.0"}
            manifest_path = folder / "manifest.json"
            manifest_path.write_text(json.dumps(manifest, indent=2) + "\n")
            print(json.dumps(verify(manifest_path), indent=2))
        return 0
    except (ValueError, OSError, KeyError, subprocess.CalledProcessError) as error:
        print(f"Error: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
