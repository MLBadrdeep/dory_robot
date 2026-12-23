# M5 Robot Companion

Give an M5Stack a voice—and give StackChan a head it can control and measure.

A Python host connects the robot's microphone, speaker and display to a local or hosted AI model over USB. The same host supports two use cases:

| | CoreS3 voice companion | StackChan embodied companion |
|---|---|---|
| Talk through the device | Tap the screen, speak, hear a reply | Same |
| Display | Animated face and conversation state | Same |
| Model-controlled motion | No motors | Turn, tilt, nod and shake |
| Movement awareness | None | Actual servo position feedback |
| Good first demo | “Explain what a servo does.” | “Look left, then tell me your measured angle.” |
| Setup | [CoreS3 guide](docs/cores3.md) | [StackChan guide](docs/stackchan.md) |

One repository keeps speech, model connections and the browser panel shared. Firmware remains separate because motor control and installation differ.

## What you can run today

- USB tap-to-talk conversations: up to 8 seconds of microphone audio per turn, replies up to 30 seconds.
- Local Whisper recognition and Kokoro speech; optional Qwen voice design on Apple Silicon.
- Hosted speech recognition and synthesis through compatible Audio APIs.
- Chat through OpenAI-compatible Chat Completions servers: local, private server or cloud.
- StackChan model tools with bounded angles, measured completion, stop controls and a limited number of calls.
- A local browser panel for typed questions, microphone activation, movement controls and feedback.

**This is turn-based voice interaction.** Audio is recorded, processed and then played. This release does not implement an always-listening wake word, full-duplex streaming, acoustic echo cancellation or spoken interruption. See [hosted AI and Realtime](docs/hosted-ai.md).

## Quick start

Use Python 3.11 on macOS or Linux, a USB data cable and one supported device. macOS was used for hardware testing; Linux has not been hardware-tested. Native Windows is not supported by the current `fcntl` locks and launcher paths.

```sh
git clone https://github.com/regitxx/m5-robot-companion.git
cd m5-robot-companion
python3.11 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
cp .env.example .env
python device.py list
```

Edit `.env`: set `DEVICE_SERIAL` to your device's listed serial, `DEVICE_PROFILE` to `cores3` or `stackchan`, and configure `LLM_BASE_URL`, `LLM_MODEL` and any required key. Select your speech option:

- **Local speech:** `pip install -r requirements-local.txt`, then `python setup_models.py`. Start your model server and set its exact loaded model ID.
- **Hosted speech:** follow [the hosted setup](docs/hosted-ai.md), or use [examples/hosted.env](examples/hosted.env) as the starting configuration. No local speech model downloads are required.

For a stock robot, **first back up and install the matching firmware** using the [CoreS3](docs/cores3.md) or [StackChan](docs/stackchan.md) guide. The Python host cannot talk to unmodified factory firmware.

```sh
python companion.py --doctor
python companion.py --prompt "Say hello in one sentence."
python robot.py --greeting
```

Open **http://127.0.0.1:8767/**. Tap the robot screen, speak, then tap again to finish. The browser's Talk button records through the **robot microphone**, not the computer microphone. Stop the host with Ctrl+C. Keep the computer awake and USB connected.

`--doctor` lists models and does not generate a response; some providers lack `/models`, so a failed listing does not necessarily mean chat is unavailable. `--prompt` makes a model request and may incur provider charges.

## Two demos

**1. CoreS3: a desk voice assistant**

Set `DEVICE_PROFILE=cores3`. Ask “What should I check before wiring a sensor?” The host transcribes the robot microphone, asks the chosen model and plays a generated voice on the robot. No movement tools are exposed.

**2. StackChan: a model with measured head control**

Set `DEVICE_PROFILE=stackchan` and use a model/server that supports Chat Completions function tools. Try “Turn your head 15 degrees left, then tell me your measured angle,” “Nod once,” or “Where are you facing?” The model can request tools, but Python and firmware enforce the limits. Actual feedback goes back to the model before it answers. “Left” is the robot's left, opposite a person facing it.

The robot has no visual awareness in this project. Position feedback tells it its head angle relative to its body; it does not tell it where people or obstacles are. It does not walk.

## Hardware coverage

The original experiments ran on a **CoreS3 Thread BR** and the manufactured **M5Stack StackChan**, each with ESP32-S3, 16 MiB flash and 8 MiB quad PSRAM. Other CoreS3 revisions need a memory configuration check; Core2, Basic, Atom and custom hobby Stack-Chan builds are **porting targets**, not interchangeable flash targets. See [other M5 devices](docs/other-m5.md).

The main extra capability of StackChan is its two-axis servo mechanism and supporting base electronics. The manufacturer's [StackChan documentation](https://docs.m5stack.com/en/StackChan) describes its additional base features. This project currently uses the servos and status LEDs; it does not implement NFC, IR, camera tracking or base touch pads.

## Documentation

- [CoreS3 installation and recovery](docs/cores3.md)
- [StackChan installation, calibration and movement](docs/stackchan.md)
- [Hosted AI, self-hosted servers and Realtime architecture](docs/hosted-ai.md)
- [Other M5 devices and porting](docs/other-m5.md)
- [USB protocol and architecture](docs/protocol.md)
- [Troubleshooting and validation status](docs/validation.md)
- [Third-party notices](THIRD_PARTY_NOTICES.md)

## Development

```sh
python -m unittest discover -s tests -v
python install_firmware.py --profile cores3
python install_firmware.py --profile stackchan
```

These commands test and build; they do not flash hardware. Unit tests simulate model APIs and serial hardware, and require no credentials. See the validation document for the difference between tests, original hardware experiments and the public release.

API keys stay in the host's ignored `.env`. Backups, model weights, generated speech, logs and private settings are excluded from Git. Hosted speech sends microphone audio to the selected STT provider, transcripts/history to the LLM provider and response text to TTS. The panel stays on loopback. Its voice is AI-generated.

MIT licensed; third-party components retain their own notices and licenses. Created by [Johannes Koeleman / regitxx](https://github.com/regitxx).
