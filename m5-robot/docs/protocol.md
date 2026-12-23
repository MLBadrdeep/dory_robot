# Architecture and USB protocol

`robot.py` owns the serial connection. `device.py` matches an explicit USB serial plus ESP32-S3 native USB VID/PID. The firmware handshake must match that serial after punctuation normalization. `companion.py` handles chat settings/requests; `voice.py` selects hosted or local speech. `motion_tools.py` is available only under the StackChan profile. `panel.py` binds to `127.0.0.1:8767` and accepts browser mutations only from that origin.

## Control and audio

Control lines are ASCII with a newline. Baud is configured as 115200 on the native USB serial endpoint. Retain partial lines across host timeouts; do not read binary audio with a line parser.

| Host command | Device response / meaning |
|---|---|
| `HELLO` | `HELLO M5COMPANION/1 <identity> ...`; enables USB interaction |
| `PING` | `PONG` |
| `STATE <label>` | `OK`; marks busy and updates display |
| `READY` | `OK`; enables another recording |
| `RECORD <seconds>` | `LISTENING`, then `AUDIO <bytes> 16000`, exactly that many binary bytes, then `END_AUDIO` |
| `PLAY <bytes> 24000` | `READY_AUDIO`; send blocks of at most 1024 bytes, wait for `ACK <cumulative bytes>` after each, then wait for `PLAYED` |
| `TOUCH_STATUS` | Diagnostic touch-controller status |
| `TOUCH_RESET` | Touch reset plus diagnostic status |

Microphone audio is mono signed PCM16 little-endian, 16 kHz, at most 256,000 bytes (8 seconds). Playback is mono PCM16 little-endian, 24 kHz, at most 1,440,000 bytes (30 seconds). WAV headers are handled on the host and are **not** sent over USB. Device errors begin with `ERROR`. An acknowledgement confirms acceptance, not physical completion; playback requires `PLAYED`.

Both firmware variants stop accepting a new recording while processing a turn. The host sends periodic PINGs while idle. Only one bridge should own a device. The lock is per checkout; do not launch a second clone against the same hardware.

## StackChan extensions

| Command | Behavior |
|---|---|
| `HEAD_STATUS` | Ready/enabled/moving flags, raw positions, calibration zeros, measured yaw/pitch and stop counter |
| `HEAD <yaw> <pitch>` | Bounded degree target; `OK HEAD` means accepted, not reached |
| `STOP` | Releases torque, increments stop counter, acknowledges `OK STOP` |
| `GESTURES ON` / `GESTURES OFF` | Optional canned speaking animation; model-controlled turns disable it |

`HeadTools` validates tool names and arguments, reads the pose, executes a bounded move and polls actual position. It requires two settled readings within 4°; failure stops motors. It retries a lost status query once but never automatically replays a movement. Physical stops increment `stop_epoch` and invalidate later movements in the same model turn. A turn allows at most eight tool calls across six model rounds.

Automatic speaking gestures are a separate manual panel option. They are off by default and disabled at the start of each model tool turn, so they do not undo an intentional pose.

## Data and persistence

Conversation text and tool results are kept in bounded in-memory history and printed to the host terminal/panel. Generated speech is written to `outputs/latest-reply.wav`, overwriting the previous reply. Greeting/captured diagnostic audio also remains in `outputs/`. Redirecting the host's stdout saves private conversation logs, so treat those files accordingly. All these paths are ignored by Git.

No camera data is captured or sent. The public USB firmware has no embedded network keys or remote inference client. Wireless experiments from the lab are not part of this release.
