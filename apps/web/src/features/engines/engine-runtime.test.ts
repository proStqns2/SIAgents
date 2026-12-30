import { describe, expect, it } from 'vitest';
import { browserSignalingUrl, browserWebUrl } from './catalog';
import { normalizeEngineRuntimeUrl } from './engine-runtime';

describe('configuration des runtimes Engines', () => {
  it('accepte les chemins same-origin et les URL publiques HTTP(S)', () => {
    expect(browserWebUrl('/engines/godot/index.html')).toBe('/engines/godot/index.html');
    expect(browserWebUrl('https://runtime.example.test/godot/index.html')).toBe('https://runtime.example.test/godot/index.html');
  });

  it('refuse les URL locales, protocol-relative et schémas non HTTP', () => {
    expect(browserWebUrl('https://localhost:3001/godot')).toBeNull();
    expect(browserWebUrl('//localhost/godot')).toBeNull();
    expect(browserWebUrl('/\\localhost/godot')).toBeNull();
    expect(browserWebUrl('file:///tmp/godot')).toBeNull();
  });

  it('normalise les protocoles selon le runtime', () => {
    expect(normalizeEngineRuntimeUrl('unreal', 'wss://signaling.example.test')).toBe('wss://signaling.example.test/');
    expect(normalizeEngineRuntimeUrl('unreal', 'https://signaling.example.test')).toBeNull();
    expect(normalizeEngineRuntimeUrl('godot', 'wss://runtime.example.test')).toBeNull();
  });

  it('refuse une URL de signalisation locale', () => {
    expect(browserSignalingUrl('ws://127.0.0.1:3001')).toBeNull();
    expect(browserSignalingUrl('wss://signaling.example.test')).toBe('wss://signaling.example.test/');
  });
});
