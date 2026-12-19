import type { Engine } from '@babylonjs/core/Engines/engine.js';
import { version } from '../package.json';

/** Environment reported by the running browser; renderer details may be privacy-limited. */
export function getRuntimeMetadata(engine: Engine) {
  return {
    gameVersion: version,
    userAgent: navigator.userAgent,
    logicalProcessors: navigator.hardwareConcurrency,
    devicePixelRatio: window.devicePixelRatio,
    webGL: { majorVersion: engine.webGLVersion, ...engine.getGlInfo() },
    resolution: { width: engine.getRenderWidth(), height: engine.getRenderHeight() },
  };
}
