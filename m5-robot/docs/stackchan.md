# StackChan: voice plus measured head control

This target is the manufactured M5Stack StackChan with CoreS3 and two TTL servos. It is not a universal firmware for all community Stack-Chan builds.

## Preserve the factory state

Start with the README's Python environment. Stop bridges and serial monitors. Set `DEVICE_PROFILE=stackchan` and your own `DEVICE_SERIAL` in `.env`.

```sh
python device.py list
python device.py identify
python device.py probe
python device.py backup
python device.py verify backups/YOUR_TIMESTAMP/manifest.json
python install_firmware.py --profile stackchan --backup backups/YOUR_TIMESTAMP/manifest.json --inspect
```

The supported factory partition layout has NVS at `0x9000`, OTA metadata at `0xd000`, and app slots at `0x20000` and `0x510000`, each `0x4f0000` bytes long. These are **candidate slots, not a universal active address**. The installer rejects different layouts. For a changed layout, adapt the partition CSV and installation checks after inspecting the manufacturer firmware; do not bypass the checks.

Before replacing the app, determine the currently booted slot from **your robot's factory boot log**. Open a serial terminal at 115200 on the verified USB port and restart the robot. On ESP-IDF builds that expose boot logs, look for `Loaded app from partition at offset ...`. For example, a terminal can be opened with:

```sh
python -m serial.tools.miniterm YOUR_VERIFIED_PORT 115200
```

Exit the terminal before flashing. If native USB does not expose the bootloader log, use the manufacturer's diagnostic/OTA information or a debug UART to confirm the active slot. Do not guess based on the first partition or on a different owner's robot. The installer deliberately does not infer the active slot from unvalidated OTA records. If you cannot establish it, stop at the build step.

## Build and install only the application

```sh
python install_firmware.py --profile stackchan
```

After verifying the active address, replace `YOUR_VERIFIED_APP_OFFSET` below (with the hex address from your boot log):

```sh
python install_firmware.py --profile stackchan \
  --backup backups/YOUR_TIMESTAMP/manifest.json \
  --active-app-offset YOUR_VERIFIED_APP_OFFSET --install
```

Installation verifies the backup checksum and device serial, checks the supported partition layout and image size, then reads current partition/OTA metadata and compares it with the backup. It writes only the specified app slot. **It relies on your active-slot observation.** Do not use `pio run -t upload` on this target: that can overwrite the factory bootloader, partition table and OTA selection.

No erase-all, servo EEPROM writes or calibration writes are performed. The firmware reads this unit's existing `servo/zero_pos_1` and `servo/zero_pos_2` NVS values. Missing or implausible calibration disables the head. Numeric validation cannot prove mechanical calibration: start upright in a clear area and verify one small movement. If the head moves incorrectly, stop and restore/check the factory setup; never copy someone else's zero values.

## Use it

Choose a Chat Completions model that supports function tools, configure speech, and run:

```sh
python robot.py --greeting
```

Open http://127.0.0.1:8767/. Start with a typed request such as “Turn 5 degrees left and report your measured angle,” then try “Nod once” or “Where are you facing?” The same requests can be spoken through tap-to-talk when transcription is working.

The tools are `get_head_position`, `move_head`, `gesture_head` and `stop_head`. They enforce yaw −25°…+25° and pitch 0°…25°, use smooth moves, and confirm completion from two settled readings within 4° of the target. Failed feedback is reported as failure. Movement is prohibited during microphone capture and speaker playback. No motor tools exist under the CoreS3 profile.

**Stop movement:** press the browser's red Stop movement button or briefly click the robot power button. Both release torque. The physical button is the direct stop path while the host is waiting for an API request. Stopping cancels further movement in the current model tool turn. The browser stop does not interrupt a remote HTTP request or silence speech; this is a motor stop. Hold the power button only when you intend to power down the device.

The model learns its pose from measured servo values, not visual recognition. Left is relative to the robot's body. A USB cable can snag even though the hardware supports much wider rotation; this project's range intentionally stays small.

## Recovery and references

Use the full-flash recovery procedure in [CoreS3 recovery](cores3.md#recovery), with this StackChan's own verified backup. This restores S3 firmware/settings but cannot undo changes to separate servo EEPROM or other controller storage.

- [M5Stack StackChan hardware](https://docs.m5stack.com/en/StackChan)
- [Manufacturer servo documentation](https://docs.m5stack.com/en/arduino/stackchan/servo)
- [Manufacturer BSP](https://github.com/m5stack/StackChan-BSP)

The reference work used factory StackChan 1.5.1. Other firmware revisions may change the layout, drivers or calibration format and need a fresh compatibility check.
