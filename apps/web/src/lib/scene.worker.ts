import { drawScene } from './sceneRuntime';
import type { Frame, Scene, Widget } from './scene';
import { FigureContentPolicyError } from './scenePolicy';

self.onmessage = async ({ data }: MessageEvent<{scene: Scene|Widget; frame: Frame}>) => {
  try {
    self.postMessage(await drawScene(data.scene, data.frame));
  } catch (error) {
    self.postMessage(error instanceof FigureContentPolicyError ? {error:'content_policy_blocked'} : null);
  }
};
