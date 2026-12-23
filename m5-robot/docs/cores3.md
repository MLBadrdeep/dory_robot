# CoreS3 voice companion

Use case: turn the screen, microphone and speaker into a desk assistant connected to your choice of AI service. The robot does audio I/O; the Python host handles inference and networking.

## Identify and preserve the original

Complete the host setup in the README. Connect one device with a data-capable cable. Stop any other serial monitors or robot bridges.

```sh
python device.py list
# Edit .env: DEVICE_PROFILE=cores3 and DEVICE_SERIAL=your actual serial
python device.py identify
python device.py probe
python device.py backup
```

`probe` and `backup` reset the ESP32-S3 and run esptool's RAM helper. A backup reads the full flash into `backups/<timestamp>/`, with a manifest and SHA-256. Copy that folder somewhere private and safe. Verify it:

```sh
python device.py verify backups/YOUR_TIMESTAMP/manifest.json
```

Backups can contain credentials and device identities. Never publish them. This covers S3 flash only, not a Thread BR's separate H2 controller.

## Build and install

The supplied profile was used with **CoreS3 Thread BR**, 16 MiB flash and 8 MiB **quad** PSRAM (`qio_qspi`). Check your exact revision before flashing. Standard CoreS3 variants can use a different PSRAM mode; see [porting](other-m5.md).

```sh
python install_firmware.py --profile cores3
python install_firmware.py --profile cores3 --backup backups/YOUR_TIMESTAMP/manifest.json --install
```

The second command explicitly replaces the S3 bootloader, partition layout and application with the PlatformIO build. The original Thread border-router application will stop running. The backup is the recovery path. Never use this profile to install on a StackChan: its factory partition layout and calibration must be preserved.

Set up [local or hosted AI](hosted-ai.md), then:

```sh
python robot.py --greeting
```

Expect a geometric face, “Ready to talk”, and spoken replies. Tap once to start, again to finish; capture stops automatically at 8 seconds. A typed one-shot demo is also available:

```sh
python robot.py --prompt "Explain what a servo motor does in one sentence."
```

Only run one host process per device. For diagnostics:

```sh
python robot.py --capture outputs/microphone.wav
python robot.py --play outputs/example-24k-mono.wav
```

`--capture` saves four seconds at 16 kHz; `--play` requires mono PCM16 WAV at 24 kHz. These do not call AI services, though this host currently still requires the basic `.env` model configuration.

## Recovery

Stop the bridge. Verify your original backup and exact connected serial with `device.py`. Use the port from `identify`:

```sh
python device.py verify backups/YOUR_TIMESTAMP/manifest.json
python device.py identify
python -m esptool --chip esp32s3 --port YOUR_VERIFIED_PORT write-flash 0x0 backups/YOUR_TIMESTAMP/s3-flash-16MB.bin
```

This replaces the entire S3 flash with that same device's backup. Never substitute another robot's image. If USB no longer enumerates, enter the documented download mode for your revision and repeat the identity check. Reference: [CoreS3 Thread BR hardware documentation](https://docs.m5stack.com/en/core/CoreS3_Thread_BR).
