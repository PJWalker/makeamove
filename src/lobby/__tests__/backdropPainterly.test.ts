import { BindGroup, Texture, WebGLRenderer } from "pixi.js";
import { RenderGraph } from "@pixi/3d";
import { describe, expect, it } from "vite-plus/test";
import PainterlyEffect from "../backdropPainterly";

describe("the painterly effect", () => {
  it("leaves its passes for the render graph to destroy", () => {
    const renderer = new WebGLRenderer();
    const binding = { group: new BindGroup(), slot: "unused" };
    const graph = new RenderGraph({
      globalTextureBindings: { opaqueColor: binding, opaqueDepth: binding, shadowMap: binding },
      defaultColor: () => Texture.WHITE,
      defaultDepth: () => Texture.WHITE,
    });
    const input = graph.createColor({ label: "input" });
    const effect = new PainterlyEffect();
    effect.build(graph, {
      renderer,
      input,
      output: null,
      opaqueColor: graph.defaultColor,
      opaqueDepth: graph.defaultDepth,
    });

    effect.dispose();
    expect(() => {
      graph.destroy();
    }).not.toThrow();
  });
});
