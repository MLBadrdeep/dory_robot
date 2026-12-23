# Validation and troubleshooting

## Evidence and release status

The original lab versions were exercised on a CoreS3 Thread BR and a manufactured StackChan:

- CoreS3: custom display, touch capture, microphone transfer and speaker replies.
- StackChan: serial protocol, typed model-controlled left/right moves with measured feedback, nod/shake and pose queries, browser control and stop/cancellation.
- Voice conversation was demonstrated with local recognition/synthesis and a remote LM Studio model. Quiet synthetic spoken movement tests were unreliable under Whisper VAD; they do not establish reliable spoken-motion recognition in every acoustic setting.

This public package changes device configuration, removes private settings/artwork and adds a hosted speech adapter. **Its two firmware targets are build-tested, and its host logic is unit-tested. The public binaries have not been reflashed onto the lab devices for this publication.** Hosted API requests are tested with mocked responses, not live paid-provider calls. Other M5 revisions and Linux hardware remain unverified.

Tests cover USB framing and partial lines, audio block acknowledgement, bounded motor tools, real-vs-commanded pose handling, physical/browser cancellation, full tool-turn history, browser origin/profile checks, hosted audio format/authentication, TLS validation and installation partition checks. CI repeats host tests and both firmware builds.

## Common problems

| Symptom | Check |
|---|---|
| No device / ambiguous serial | Data cable, power, `python device.py list`, exact `DEVICE_SERIAL`; stop other serial applications |
| Handshake timeout | Stock firmware still installed, wrong firmware/profile, USB reset/re-enumeration, or another process owns serial |
| Memory error / boot loop | Exact PSRAM mode and board revision; restore the original if needed |
| No speech recognized | Speak near the robot in a quiet room; tap to finish after a complete phrase; inspect a diagnostic capture |
| Wrong language with local speech | Default local preset is Whisper `base.en`; choose a multilingual model and update its setup/runtime config or use hosted STT |
| Quiet or loud voice | Adjust `SPEECH_PEAK` from 0.05 to 1.0; default 0.5; it is re-read for each reply |
| `401` / `403` | Correct API key, endpoint, permissions and model access |
| Chat `400` | Check model ID, token field, optional temperature, and tool support |
| `/models` missing | `--doctor` is optional; test a short text-only prompt against the configured model |
| Speech audio rejected | Provider must return the specified raw PCM contract; an MP3/WAV endpoint needs an adapter |
| Reply exceeds 30 seconds | Ask for a shorter response; host refuses rather than silently truncating it |
| No motor feedback | Wrong base/revision, absent factory calibration, UART/servo/power problem; do not force a move |
| App installed but factory still boots | Active app offset was incorrect or changed; inspect OTA state and factory logs again |
| Port 8767 busy | An existing bridge/panel may still run; stop it before starting this checkout |
| Qwen missing models | Install local dependencies, run `setup_qwen_voice.py` on Apple Silicon; use Kokoro otherwise |

## Reproduce checks

```sh
python -m unittest discover -s tests -v
python install_firmware.py --profile cores3
python install_firmware.py --profile stackchan
```

These checks do not connect to a robot or paid API. A hardware acceptance pass should separately record display/touch, microphone, speaker, handshake identity, reconnect behavior, one small move per axis, measured pose, nod/shake and the physical stop. Run it before extending ranges or enabling another hardware revision.
