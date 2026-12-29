import assert from 'node:assert/strict';
import { test } from 'node:test';
import vm from 'node:vm';
import { BOOT } from '../src/engine/frame.ts';

test('an illustration has no WebRTC, the only way out that no policy closes', () => {
  const nothing = () => undefined;
  const room = vm.createContext({ RTCPeerConnection: class {}, addEventListener: nothing, parent: { postMessage: nothing }, document: { addEventListener: nothing } });
  vm.runInContext(BOOT, room);
  vm.runInContext('try { delete globalThis.RTCPeerConnection } catch {} try { globalThis.RTCPeerConnection = class {} } catch {}', room);
  assert.equal(vm.runInContext('typeof RTCPeerConnection + typeof webkitRTCPeerConnection', room), 'undefinedundefined');
});
