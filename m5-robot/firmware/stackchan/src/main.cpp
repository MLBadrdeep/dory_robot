#include <M5Unified.h>
#include "head.h"
Head head;
static bool gestures = false;
static uint32_t nextGesture = 0;
static unsigned gestureStep = 0;
#include <esp_heap_caps.h>
// USB companion: AI and credentials live on the connected host.
// Camera and H2 radio are not used.
static constexpr uint32_t MAX_AUDIO = 24000 * 2 * 30;
static constexpr uint32_t REC_SAMPLES = 16000 * 8;
// M5Unified squares the master volume: 255 is unity gain for 16-bit PCM,
// the previous 110 played at roughly 18% amplitude (about -15 dB).
static constexpr uint8_t SPEAKER_VOLUME = 255;
static int16_t* audio = nullptr;
static String state = "Connect host", command;
static bool linked = false, busy = false;
static uint32_t lastHost = 0, lastFrame = 0;
static uint32_t background = 0x08202D;
static uint16_t bg, cyan, muted;
static M5Canvas canvas(&M5.Display);
static uint32_t recordingStarted = 0;
static bool stopRecording = false;
static bool avatarOk = false;

static bool touchHeld = false, startRecording = false;
static uint32_t touchPresses = 0, lastTouchPoll = 0;
static bool polledPressed = false;
static int touchX = 0, touchY = 0;


void touchStatus() {
  uint8_t version[6] = {};
  bool ok = M5.In_I2C.readRegister(0x38, 0xA3, version, sizeof(version), 100000);
  Serial.printf("TOUCH_STATUS i2c=%s chip=%02X firmware=%02X vendor=%02X irq=%d count=%u\n",
                ok ? "ok" : "error", version[0], version[3], version[5],
                digitalRead(21), (unsigned)touchPresses);
}

void recoverTouch() {
  // FT6336U reset is AW9523 P0_0, per the CoreS3 schematic.
  // Preserve all other expander outputs, including display and amplifier power.
  M5.In_I2C.bitOff(0x58, 0x02, 0x01, 100000);
  delay(20);
  M5.In_I2C.bitOn(0x58, 0x02, 0x01, 100000);
  delay(200);
  if (M5.Display.touch()) M5.Display.touch()->init();
  touchHeld = polledPressed = false;
  touchStatus();
}

void drawFace() {
  auto& d = canvas;
  d.fillScreen(TFT_WHITE);
  // Original geometric face, no external artwork required.
  d.fillRoundRect(86, 55, 42, 52, 16, cyan);
  d.fillRoundRect(192, 55, 42, 52, 16, cyan);
  int opening = state == "Speaking" ? 3 + (millis() / 130 % 4) * 3 : 3;
  d.fillEllipse(160, 144, 24, opening, cyan);
  d.fillRect(0, 191, 320, 49, bg);
  d.setTextDatum(middle_center);
  d.setTextSize(2);
  d.setTextColor(TFT_WHITE, bg);
  d.drawString(state, 160, 206);
  d.setTextSize(1);
  d.setTextColor(muted, bg);
  String hint = !linked ? "Run python robot.py on your host" :
    state == "Listening" ? "Speak now. Tap again to finish." :
    busy ? "AI companion / generated voice" : "USB / tap to talk / up to 8 sec";
  d.drawString(hint, 160, 230);
  d.pushSprite(0, 0);
}

void setState(const String& value) {
  state=value;
  if(value=="Listening") { head.stop(); head.color(0,24,0); }
  else if(value=="Speaking") { head.color(0,12,24); nextGesture=millis()+300; gestureStep=0; }
  else if(value=="Ready to talk") { head.color(0,3,6); if(gestures)head.move(0,5,1200); }
  else { head.color(12,6,0); }
  drawFace();
}
void animate() {
  M5.update();
  head.update();
  if(state=="Speaking") {
    static String urgent;
    while(Serial.available()) {
      char c=Serial.read();
      if(c=='\n') {
        urgent.trim();
        if(urgent=="STOP") {gestures=false;head.emergencyStop();Serial.println("OK STOP");}
        else if(urgent=="PING")Serial.println("PONG");
        else Serial.println("ERROR speaking_busy");
        urgent="";
      } else if(urgent.length()<80)urgent+=c;
    }
  }
  if (M5.BtnPWR.wasClicked()) { gestures=false; head.emergencyStop(); Serial.println("MOTION_STOPPED"); }
  if (gestures && state=="Speaking" && millis()>nextGesture) {
    static const int yaw[]={-7,7,0,4}; static const int pitch[]={8,12,5,9};
    head.move(yaw[gestureStep%4],pitch[gestureStep%4],1400);
    ++gestureStep;nextGesture=millis()+1800;
  }
  // Poll the documented FT6336U directly as well as the library path. The
  // CoreS3 library gates reads on GPIO21 via the shared AW9523 interrupt.
  // A missed interrupt must not prevent an otherwise valid physical press.
  if (millis() - lastTouchPoll >= 15) {
    lastTouchPoll = millis();
    uint8_t point[5] = {};
    bool ok = M5.In_I2C.readRegister(0x38, 0x02, point, sizeof(point), 100000);
    unsigned count = point[0] & 0x0F;
    polledPressed = ok && count > 0 && count <= 2 && (point[1] >> 6) != 1;
    if (polledPressed) {
      touchX = ((point[1] & 0x0F) << 8) | point[2];
      touchY = ((point[3] & 0x0F) << 8) | point[4];
    }
  }
  bool pressed = polledPressed;
  if (pressed && !touchHeld) {
    ++touchPresses;
    Serial.printf("TOUCH %u x=%d y=%d\n", (unsigned)touchPresses,
                  touchX, touchY);
    if (state == "Listening" && millis() - recordingStarted > 500) stopRecording = true;
    else if (linked && !busy) startRecording = true;
  }
  touchHeld = pressed;
  if (millis() - lastFrame > 180) { lastFrame = millis(); drawFace(); }
  delay(1);
}

void hello() {
  uint64_t mac = ESP.getEfuseMac();
  uint8_t* p = (uint8_t*)&mac;
  Serial.printf("HELLO M5COMPANION/1 %02X:%02X:%02X:%02X:%02X:%02X psram=%u avatar=%s touch=%s board=%u\n",
      p[0], p[1], p[2], p[3], p[4], p[5], (unsigned)ESP.getPsramSize(), avatarOk ? "ok" : "error", M5.Touch.isEnabled() ? "enabled" : "disabled", (unsigned)M5.getBoard());
}

void recordAudio(uint32_t limit = REC_SAMPLES) {
  busy = true;
  M5.Speaker.end();
  if (!M5.Mic.begin()) { Serial.println("ERROR microphone_init"); busy = false; setState("Mic error"); return; }
  setState("Listening");
  Serial.println("LISTENING");
  recordingStarted = millis();
  stopRecording = false;
  uint32_t used = 0;
  while (used < limit) {
    uint32_t amount = min((uint32_t)512, limit - used);
    if (!M5.Mic.record(audio + used, amount, 16000, false)) break;
    uint32_t start = millis();
    while (M5.Mic.isRecording() && millis() - start < 2000) animate();
    if (M5.Mic.isRecording()) { M5.Mic.end(); Serial.println("ERROR microphone_timeout"); busy = false; setState("Mic timeout"); return; }
    used += amount;
    if (stopRecording) break;
  }
  M5.Mic.end();
  setState("Thinking");
  Serial.printf("AUDIO %u 16000\n", (unsigned)(used * 2));
  // Native USB's write() applies backpressure; host reads the announced byte length.
  uint8_t* bytes = (uint8_t*)audio;
  uint32_t transferStart = millis();
  for (uint32_t pos = 0; pos < used * 2;) {
    if (millis() - transferStart > 20000) { busy = false; linked = false; setState("Connect host"); return; }
    size_t n = Serial.write(bytes + pos, min((uint32_t)1024, used * 2 - pos));
    if (!n) { delay(2); } else { pos += n; }
  }
  Serial.println("END_AUDIO");
  // Stay busy until the host says READY; prevents input arriving during inference.
}

void receiveAudio(uint32_t count, uint32_t rate) {
  if (count < 2 || count > MAX_AUDIO || count % 2 || rate != 24000) {
    Serial.println("ERROR audio_format"); return;
  }
  busy = true;
  setState("Loading voice");
  Serial.println("READY_AUDIO");
  auto* bytes = (uint8_t*)audio;
  for (uint32_t pos = 0; pos < count;) {
    uint32_t block = min((uint32_t)1024, count - pos);
    uint32_t received = 0, started = millis();
    while (received < block && millis() - started < 5000) {
      while (Serial.available() && received < block) bytes[pos + received++] = Serial.read();
      delay(1);
    }
    if (received != block) { Serial.println("ERROR audio_timeout"); busy = false; setState("Try again"); return; }
    pos += received;
    Serial.printf("ACK %u\n", (unsigned)pos);
  }
  M5.Mic.end();
  if (!M5.Speaker.begin()) { Serial.println("ERROR speaker_init"); busy = false; return; }
  M5.Speaker.setVolume(SPEAKER_VOLUME);
  setState("Speaking");
  if (!M5.Speaker.playRaw(audio, count / 2, rate, false, 1, 0)) {
    Serial.println("ERROR playback_start");
  } else {
    while (M5.Speaker.isPlaying()) animate();
    Serial.println("PLAYED");
  }
  // end waits for the output task before the buffer can be reused for capture.
  M5.Speaker.end();
  busy = false;
  lastHost = millis();
  setState("Ready to talk");
}

void handle(const String& line) {
  lastHost = millis();
  if (line == "HELLO") {
    linked = true; busy = false; hello(); touchStatus(); setState("Ready to talk");
  } else if (line == "HEAD_STATUS") { head.status();
  } else if (line == "STOP") { gestures=false; head.emergencyStop(); Serial.println("OK STOP");
  } else if (line == "GESTURES ON") { gestures=head.isReady(); Serial.println(gestures?"OK GESTURES ON":"ERROR head_unavailable");
  } else if (line == "GESTURES OFF") { gestures=false; head.stop(); Serial.println("OK GESTURES OFF");
  } else if (line.startsWith("HEAD ")) {
    int yaw=0,pitch=0;char extra=0;
    if(sscanf(line.c_str(),"HEAD %d %d %c",&yaw,&pitch,&extra)==2 && state!="Listening" && state!="Speaking" && head.move(yaw,pitch)) Serial.println("OK HEAD");
    else Serial.println("ERROR head_range_or_busy");
  } else if (line == "TOUCH_RESET") { recoverTouch();
  } else if (line == "TOUCH_STATUS") { touchStatus();
  } else if (line == "PING") { Serial.println("PONG");
  } else if (line == "READY") { busy = false; setState("Ready to talk"); Serial.println("OK");
  } else if (line.startsWith("STATE ")) { busy = true; setState(line.substring(6, 32)); Serial.println("OK");
  } else if (line.startsWith("PLAY ")) {
    unsigned count = 0, rate = 0;
    if (sscanf(line.c_str(), "PLAY %u %u", &count, &rate) == 2) receiveAudio(count, rate);
    else Serial.println("ERROR syntax");
  } else if (line.startsWith("RECORD ")) {
    unsigned seconds = line.substring(7).toInt();
    recordAudio(min((unsigned)8, max((unsigned)1, seconds)) * 16000);
  } else { Serial.println("ERROR unknown_command"); }
}

void setup() {
  Serial.setRxBufferSize(8192);
  Serial.setTxBufferSize(8192);
  Serial.begin(115200);
  delay(800);
  Serial.printf("BOOT companion psram=%u heap=%u\n", (unsigned)ESP.getPsramSize(), (unsigned)ESP.getFreeHeap());
  auto cfg = M5.config();
  cfg.serial_baudrate = 0;
  cfg.internal_mic = true;
  cfg.internal_spk = true;
  M5.begin(cfg);
  Serial.println("BOOT m5_initialized");
  Serial.printf("BOOT head=%s\n",head.begin()?"ok":"disabled");
  head.status();
  if (M5.In_I2C.readRegister8(0x38, 0xA8, 100000) == 0) recoverTouch();
  M5.Display.setRotation(1);
  M5.Display.setBrightness(150);
  canvas.setColorDepth(16);
  canvas.createSprite(320, 240);
  avatarOk = true;
  bg = M5.Display.color565(8, 24, 37);
  cyan = M5.Display.color565(78, 220, 246);
  muted = M5.Display.color565(148, 175, 193);
  M5.Speaker.end();
  M5.Mic.end();
  audio = (int16_t*)heap_caps_malloc(MAX_AUDIO, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
  if (!audio) { setState("Memory error"); while (true) { Serial.println("ERROR psram_allocation"); delay(1000); } }
  drawFace();
  Serial.println("BOOT ready");
}

void loop() {
  animate();
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\n') { command.trim(); handle(command); command = ""; }
    else if (command.length() < 160) command += c;
    else command = "";
  }
  if (startRecording) {
    startRecording = false;
    if (linked && !busy) recordAudio();
  }
  if (linked && !busy && millis() - lastHost > 20000) {
    linked = false;
    gestures=false;head.stop();
    setState("Connect host");
  }
}
