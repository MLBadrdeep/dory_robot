# Third-party notices

Project code is MIT licensed. Bundled third-party source retains its existing copyright notices.

`firmware/stackchan/lib/StackChanDrivers/` contains a subset of [M5Stack/StackChan-BSP](https://github.com/m5stack/StackChan-BSP) at commit `8d4d6fc3b7a6be379c6317c45a02a30bff8c492e`:

- PY32 IO expander driver: M5Stack Technology CO LTD, MIT; [license](licenses/M5Stack-BSP-MIT.txt).
- FTServo SCS/SCSerial/SCSCL drivers: ftservo, MIT; [license](licenses/FTServo-MIT.txt).
- Source line endings/trailing whitespace normalized. Local compatibility change: `UART_SCLK_DEFAULT` is replaced by `UART_SCLK_APB` for the pinned Arduino-ESP32 toolchain.

PlatformIO downloads M5Unified, M5GFX and the Espressif framework separately; their licenses apply. Python dependencies also retain their respective licenses. Downloaded model weights are not bundled and are not relicensed by this repository: consult the relevant Whisper, Kokoro and Qwen model cards before redistribution/use. The optional Qwen model repository/revision is recorded in `voice-model.json`.

The public face is rendered from simple geometric drawing code; no personal avatar artwork is included. M5Stack, CoreS3 and StackChan names identify supported hardware; this is an independent project.
