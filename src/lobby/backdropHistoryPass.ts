/* eslint-disable @typescript-eslint/no-magic-numbers, import/avoid-importing-barrel-files */
import { RenderPass, RenderPassBit } from "@pixi/3d";
import type { ColorHandle, PassBuilder, RenderSession } from "@pixi/3d";
import { Geometry, Shader, State, Texture, TextureStyle } from "pixi.js";
import type { RenderTexture, WebGLRenderer, WebGPURenderer } from "pixi.js";

const BLIT_GL = {
  vertex: /* glsl */ `#version 300 es
in vec2 aPosition;
out vec2 vUv;
void main() {
  vUv = aPosition * 0.5 + 0.5;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`,
  fragment: /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uHistory;
out vec4 fragColor;
void main() {
  fragColor = texture(uHistory, vUv);
}`,
};

const BLIT_GPU = {
  vertex: {
    entryPoint: "main",
    source: /* wgsl */ `
struct VsOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
}
@vertex
fn main(@location(0) aPosition: vec2<f32>) -> VsOut {
  var out: VsOut;
  out.pos = vec4<f32>(aPosition, 0.0, 1.0);
  out.uv = vec2<f32>(aPosition.x * 0.5 + 0.5, 0.5 - aPosition.y * 0.5);
  return out;
}`,
  },
  fragment: {
    entryPoint: "main",
    source: /* wgsl */ `
@group(0) @binding(0) var uHistory: texture_2d<f32>;
@group(0) @binding(1) var uHistorySampler: sampler;
@fragment
fn main(@location(0) uv: vec2<f32>) -> @location(0) vec4<f32> {
  return textureSample(uHistory, uHistorySampler, uv);
}`,
  },
};

/** Copies a persistent RenderTexture into a transient RenderGraph handle so FullscreenPass can clamp and sample it. */
export default class HistoryLoadPass extends RenderPass {
  private readonly _target: ColorHandle;
  private readonly _getSource: (session: RenderSession) => RenderTexture;
  private readonly _geometry: Geometry;
  private readonly _shader: Shader;
  private readonly _state: State;

  constructor(
    renderer: WebGLRenderer | WebGPURenderer,
    target: ColorHandle,
    getSource: (session: RenderSession) => RenderTexture,
  ) {
    super({ renderer, name: "painterly:load", bit: RenderPassBit.NONE });
    this._target = target;
    this._getSource = getSource;
    this._geometry = new Geometry({
      attributes: { aPosition: [-1, -1, 3, -1, -1, 3] },
    });
    this._shader = Shader.from({
      gl: BLIT_GL,
      gpu: BLIT_GPU,
      resources: {
        uHistory: Texture.WHITE.source,
        uHistorySampler: new TextureStyle({ scaleMode: "linear", addressMode: "clamp-to-edge" }),
      },
    });
    const state = new State();
    state.depthTest = false;
    state.depthMask = false;
    state.culling = false;
    state.blend = false;
    this._state = state;
  }

  public override setup(builder: PassBuilder): void {
    builder.writeColor(this._target);
  }

  public override render(session: RenderSession): void {
    const tex = this._getSource(session);
    this._shader.resources["uHistory"] = tex.source;
    this.pipe.renderGeometry(this._geometry, this._shader, this._state);
  }

  public override destroy(): void {
    this._geometry.destroy();
    this._shader.destroy();
    super.destroy();
  }
}
