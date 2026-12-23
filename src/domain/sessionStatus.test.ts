import { describe, expect, it } from 'vitest';
import { describeStatus, isSessionActive } from './sessionStatus.ts';

describe('session status', () => {
  it('treats connecting, listening and speaking as active', () => {
    expect(isSessionActive('connecting')).toBe(true);
    expect(isSessionActive('listening')).toBe(true);
    expect(isSessionActive('speaking')).toBe(true);
    expect(isSessionActive('idle')).toBe(false);
    expect(isSessionActive('error')).toBe(false);
  });

  it('uses the configured assistant name in friendly feminine Arabic', () => {
    expect(describeStatus('idle', false, 'دوري')).toBe('جاهزة! اضغط على دوري عشان تتكلم');
    expect(describeStatus('connecting', false, 'دوري')).toBe('جاري الاتصال بـ دوري…');
    expect(describeStatus('speaking', false, 'دوري')).toBe('دوري بتتكلم معاك');
    expect(describeStatus('speaking', false, 'نور')).toBe('نور بتتكلم معاك');
    expect(describeStatus('listening', false, 'دوري')).toBe('دوري بتسمعك');
  });

  it('reports mute while listening', () => {
    expect(describeStatus('listening', true, 'دوري')).toBe('الميكروفون مقفول');
  });
});
