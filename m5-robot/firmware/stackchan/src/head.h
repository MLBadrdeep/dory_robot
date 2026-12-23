#pragma once
#include <M5Unified.h>
#include <Preferences.h>
#include <SCSCL.h>
#include <PY32IOExpander.hpp>

// Uses the manufacturer's UART driver and calibration mapping. No EEPROM,
// continuous-rotation mode, or calibration writes are exposed.
class Head {
  SCSCL bus;
  m5::PY32IOExpander_Class ioe;
  bool ioReady=false, ready=false, enabled=false, moving=false;
  int zero[2]={0,0}, start[2]={0,0}, goal[2]={0,0};
  uint32_t begun=0, duration=0, lastTick=0, stopEpoch=0;
public:
  bool begin() {
    for (int i=0;i<6 && !ioReady;i++) { delay(200); ioReady=ioe.begin(); }
    if (!ioReady) return false;
    ioe.setDirection(0,true); ioe.setPullMode(0,m5::PY32IOExpander_Class::pull_up);
    ioe.digitalWrite(0,true); delay(200);
    ioe.setDirection(13,true); ioe.setPullMode(13,m5::PY32IOExpander_Class::pull_up);
    ioe.setDriveMode(13,false); ioe.setLedCount(12); color(0,0,0);
    if (!bus.begin(UART_NUM_1,1000000,6,7)) return false;
    bus.EnableTorque(1,0); bus.EnableTorque(2,0);
    Preferences p;
    if (!p.begin("servo",true)) return false;
    zero[0]=p.getInt("zero_pos_1",-1);zero[1]=p.getInt("zero_pos_2",-1);p.end();
    // Use this unit's existing factory calibration; never copy another unit's zeros.
    if (zero[0]<80 || zero[0]>920 || zero[1]<0 || zero[1]>920) return false;
    for (int i=0;i<2;i++) {
      int v=bus.ReadPos(i+1);
      if (v<0 || v>1000) return false;
      // Factory servo must already be in position mode. Do not rewrite EEPROM.
      if (bus.readWord(i+1,SCSCL_MAX_ANGLE_LIMIT_L)<=0) return false;
    }
    ready=true; return true;
  }
  void color(uint8_t r,uint8_t g,uint8_t b) {
    if(!ioReady)return;
    for(int i=0;i<12;i++)ioe.setLedColor(i,r,g,b);
    ioe.refreshLeds();
  }
  void stop() {
    moving=false;enabled=false;
    if(ready){bus.EnableTorque(1,0);bus.EnableTorque(2,0);}
  }
  void emergencyStop() { ++stopEpoch; stop(); }
  bool move(int yaw,int pitch,int ms=1200) {
    // Degrees: a deliberately small desktop envelope.
    if(!ready || yaw < -25 || yaw > 25 || pitch < 0 || pitch > 25 || ms<600 || ms>4000)return false;
    for(int i=0;i<2;i++) {
      start[i]=bus.ReadPos(i+1);
      if(start[i]<0 || start[i]>1000){stop();return false;}
    }
    goal[0]=zero[0]+yaw*16/5;goal[1]=zero[1]+pitch*16/5;
    if(goal[0]<0 || goal[0]>1000 || goal[1]<0 || goal[1]>1000)return false;
    // Refuse a large unobserved return from an unusual physical orientation.
    if(abs(goal[0]-start[0])>200 || abs(goal[1]-start[1])>150)return false;
    // Load the present position before applying torque to avoid stale targets.
    for(int i=0;i<2;i++) {
      if(bus.WritePos(i+1,start[i],20,0)!=1 || bus.EnableTorque(i+1,1)!=1){stop();return false;}
    }
    begun=millis();duration=ms;lastTick=0;moving=true;enabled=true;return true;
  }
  void update() {
    if(!moving || millis()-lastTick<40)return;
    lastTick=millis();float t=min(1.0f,float(millis()-begun)/duration);
    float eased=t*t*(3-2*t);
    for(int i=0;i<2;i++) {
      int pos=start[i]+int((goal[i]-start[i])*eased);
      if(bus.WritePos(i+1,pos,40,0)!=1){stop();return;}
    }
    if(t>=1)moving=false;
  }
  bool isMoving()const{return moving;}
  bool isReady()const{return ready;}
  void status() {
    if(!ready){Serial.println("HEAD_STATUS ready=0");return;}
    int a=bus.ReadPos(1),b=bus.ReadPos(2);
    Serial.printf("HEAD_STATUS ready=1 enabled=%d moving=%d raw_yaw=%d raw_pitch=%d zero_yaw=%d zero_pitch=%d yaw=%.2f pitch=%.2f stop_epoch=%u\n",enabled,moving,a,b,zero[0],zero[1],(a-zero[0])*0.3125f,(b-zero[1])*0.3125f,(unsigned)stopEpoch);
  }
};
