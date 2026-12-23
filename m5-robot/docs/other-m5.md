# Using another M5 device

The reusable part is the Python host and USB audio/control protocol. Firmware still depends on the display, audio hardware, memory and motor driver of the exact board.

| Hardware | Status / changes needed |
|---|---|
| CoreS3 Thread BR, 16 MiB flash / 8 MiB quad PSRAM | Original voice-companion hardware target; supplied `cores3` build |
| Manufactured M5Stack StackChan, matching factory layout | Original motor target; supplied `stackchan` build |
| Other CoreS3 revisions / CoreS3 SE | Not hardware-tested here; verify RAM mode, microphone, speaker, touch and USB identity before using |
| Core2 / Basic / Atom / other M5 boards | Port required; different MCU, USB, display/audio routing and memory |
| Custom hobby Stack-Chan | Port required; do not assume this TTL bus or calibration format |

## Another unit of a supported model

1. List its USB serial and set `DEVICE_SERIAL`; the host never chooses a device merely because it is first in the list.
2. Probe and create a full private flash backup. Check the flash size; these scripts require 16 MiB S3 flash.
3. Check the board revision and PSRAM mode against the manufacturer's schematic and original boot log. The supplied profiles use `qio_qspi`. Do not switch to octal mode just because another CoreS3 example does.
4. For StackChan, inspect the factory partitions, confirm the active app address, and preserve its own NVS calibration. Use the StackChan installer only.
5. Build and start with display/audio checks. Verify microphone capture and playback before AI integration; then try a small single-axis motor movement if applicable.

The `DEVICE_PROFILE` value controls host features, not hardware discovery. Setting it to StackChan does not add motors to a CoreS3. Conversely, a wrong CoreS3 install can destroy the partition layout a StackChan needs.

## Port a different board

Create a new firmware folder with its own PlatformIO board configuration. Implement the [USB protocol](protocol.md), especially the announced PCM byte lengths, block acknowledgements, `HELLO` identity and playback completion. Confirm I2S pin assignments, amplifier setup and sample formats through that board's M5Unified support/documentation. Adjust touch handling and the drawing code for its display.

The firmware allocates a 1,440,000-byte playback buffer in PSRAM. A smaller/no-PSRAM device needs a different buffering design or reduced negotiated limits; changing the board name alone will not work. Legacy ESP32 boards can use USB/UART bridges whose VID/PID and serial identities differ; adapt `device.py` and verify the firmware identity before allowing control.

For a different motor system, replace `head.h` with a driver that maps body-relative degrees to that mechanism and reports real position feedback. Reuse the host tool interface only when its angle conventions and feedback semantics are valid. This driver's UART1 at 1 Mbps, TX6/RX7, servo IDs 1/2 and IO expander address `0x6f` are specific to the supported StackChan base. It does not use hobby-servo PWM.

Keep API keys in the host. Keep new backups/calibration files out of Git. Publish a new board profile only after recording its installation/recovery method and hardware validation.

References: [M5Stack CoreS3 Thread BR](https://docs.m5stack.com/en/core/CoreS3_Thread_BR), [StackChan](https://docs.m5stack.com/en/StackChan), [M5Unified](https://github.com/m5stack/M5Unified).
