/* eslint-disable import/avoid-importing-barrel-files */
import { FullscreenPass, PostEffect } from "@pixi/3d";
import type { EffectFragment, EffectIO, RenderGraph } from "@pixi/3d";
import { BloomEffect } from "@pixi/3d/extras";
import { UniformGroup } from "pixi.js";
import AmbientOcclusionEffect from "./backdropAo";
import type { BackdropParams } from "./backdropParams";
import PainterlyEffect from "./backdropPainterly";
import ShaftsEffect from "./backdropShafts";

/*
 * The finish on the backdrop's picture, as post effects on the view, working
 * on the colours as lit (linear light), so every scene, a sunlit forest or a
 * cave lit by one torch, ends up painted in the same range:
 *   - half-resolution bilateral SSAO deepening contact shadows in crevices;
 *   - shafts of light streaming from the sun, moon or fire (backdropShafts.ts);
 *   - an exposure measured once per frame into a 1x1 target (6x6 log-average)
 *     that brings dim scenes up and bright ones down part of the way;
 *   - shallow depth of field focused on the party, softening the distance into
 *     painterly bokeh;
 *   - light spilling from the brightest things into the air round them;
 *   - contour-following anisotropic oil brushwork, paint's colour grade, and
 *     linen canvas (backdropPainterly.ts + backdropBrushwork.ts).
 * The view then only encodes the result for the screen.
 */

const EXPOSURE_MEASURE: EffectFragment = {
  gpu: /* wgsl */ `
fn effect(_uv: vec2<f32>) -> vec4<f32> {
  var total = 0.0;
  for (var across = 0; across < 6; across++) {
    for (var down = 0; down < 6; down++) {
      let at = vec2<f32>((f32(across) + 0.5) / 6.0, 0.28 + (f32(down) + 0.5) / 6.0 * 0.66);
      let seen = min(sampleColor(at).rgb, vec3<f32>(28.0));
      total += log2(dot(seen, vec3<f32>(0.2126, 0.7152, 0.0722)) + 0.001);
    }
  }
  let average = exp2(total / 36.0);
  let exposure = clamp(pow(0.18 / average, 0.65), 0.18, 1.38);
  return vec4<f32>(exposure, 0.0, 0.0, 1.0);
}
`,
  gl: /* glsl */ `
vec4 effect(vec2 _uv) {
  float total = 0.0;
  for (int across = 0; across < 6; across++) {
    for (int down = 0; down < 6; down++) {
      vec2 at = vec2((float(across) + 0.5) / 6.0, 0.28 + (float(down) + 0.5) / 6.0 * 0.66);
      vec3 seen = min(sampleColor(at).rgb, vec3(28.0));
      total += log2(dot(seen, vec3(0.2126, 0.7152, 0.0722)) + 0.001);
    }
  }
  float average = exp2(total / 36.0);
  float exposure = clamp(pow(0.18 / average, 0.65), 0.18, 1.38);
  return vec4(exposure, 0.0, 0.0, 1.0);
}
`,
};

const EXPOSURE_APPLY: EffectFragment = {
  gpu: /* wgsl */ `
fn effect(uv: vec2<f32>) -> vec4<f32> {
  let exposure = sampleColor2(vec2<f32>(0.5, 0.5)).r * fx.uExpose.x;
  let lit = min(sampleColor(uv).rgb, vec3<f32>(36.0)) * exposure;
  let vignetteAmt = fx.uExpose.y;
  let dark = fx.uDark.rgb;
  let corner = length((uv - 0.5) * vec2<f32>(1.0, 0.8)) * 1.6;
  let topBand = smoothstep(0.0, 0.24, uv.y);
  let titleEllipse = length(vec2<f32>((uv.x - 0.5) * 1.9, max(0.0, uv.y - 0.14) * 3.8));
  let titleScrim = mix(0.46, 1.0, smoothstep(0.35, 1.05, titleEllipse));
  let framed = mix(dark, mix(lit, dark, smoothstep(0.54, 1.18, corner) * vignetteAmt), mix(0.24, 1.0, topBand) * titleScrim);
  return vec4<f32>(framed, 1.0);
}
`,
  gl: /* glsl */ `
vec4 effect(vec2 uv) {
  float exposure = sampleColor2(vec2(0.5, 0.5)).r * uExpose.x;
  vec3 lit = min(sampleColor(uv).rgb, vec3(36.0)) * exposure;
  float vignetteAmt = uExpose.y;
  vec3 dark = uDark.rgb;
  float corner = length((uv - 0.5) * vec2(1.0, 0.8)) * 1.6;
  float topBand = smoothstep(0.0, 0.24, uv.y);
  float titleEllipse = length(vec2((uv.x - 0.5) * 1.9, max(0.0, uv.y - 0.14) * 3.8));
  float titleScrim = mix(0.46, 1.0, smoothstep(0.35, 1.05, titleEllipse));
  vec3 framed = mix(dark, mix(lit, dark, smoothstep(0.54, 1.18, corner) * vignetteAmt), mix(0.24, 1.0, topBand) * titleScrim);
  return vec4(framed, 1.0);
}
`,
};

const MIN_EXPOSURE_BIAS = 0.1;

/** Brings the picture to its exposure and applies the vignette/scrim before depth of field, bloom, and paint. */
class ExposureEffect extends PostEffect {
  protected override readonly uniforms = new UniformGroup({
    uExpose: { value: new Float32Array([1, 1, 0, 0]), type: "vec4<f32>" },
    uDark: { value: new Float32Array([0, 0, 0, 0]), type: "vec4<f32>" },
  });

  /** Multiplies the auto-measured exposure (default 1.0). */
  setBias(bias: number) {
    this.writeLane(this.uniforms, "uExpose", 0, Math.max(MIN_EXPOSURE_BIAS, bias));
  }

  /** Sets corner vignette strength before bloom and painterly brushwork (0..1). */
  setVignette(vignette: number) {
    this.writeLane(this.uniforms, "uExpose", 1, Math.max(0, Math.min(1, vignette)));
  }

  /** Sets the dark colour the vignette fades into, in linear light. */
  setDark([r, g, b]: readonly [number, number, number]) {
    for (const [lane, value] of [r, g, b].entries())
      this.writeLane(this.uniforms, "uDark", lane, value);
  }

  public override build(graph: RenderGraph, io: EffectIO): void {
    const measured = graph.createColor({
      width: 1,
      height: 1,
      resolution: 1,
      format: "rgba16float",
      scaleMode: "nearest",
      label: "exposure:measured",
    });
    graph.addPass(
      new FullscreenPass({
        renderer: io.renderer,
        label: "exposure:measure",
        fragment: EXPOSURE_MEASURE,
        reads: { color: io.input },
        writes: measured,
      }),
    );
    graph.addPass(
      new FullscreenPass({
        renderer: io.renderer,
        label: "exposure:apply",
        fragment: EXPOSURE_APPLY,
        uniforms: this.uniforms,
        reads: { color: io.input, color2: measured },
        writes: io.output,
      }),
    );
  }
}

/** The passes that finish the backdrop's picture, in order, plus handles for dynamic uniforms. */
export default function backdropGrade() {
  const ao = new AmbientOcclusionEffect();
  const shafts = new ShaftsEffect();
  const exposure = new ExposureEffect();
  const bloom = new BloomEffect({ threshold: 2.5, intensity: 0.96, radius: 0.96 });
  const painterly = new PainterlyEffect();
  return {
    passes: [ao, shafts, exposure, bloom, painterly],
    ao,
    shafts,
    exposure,
    bloom,
    painterly,
  };
}

export type BackdropGrade = ReturnType<typeof backdropGrade>;

const ACTIVE_EPSILON = 0.001;

/** Pushes live tuning parameters into every post-processing pass on a slot; returns true if the render graph needs rebuilding. */
export function applyGradeParams(grade: BackdropGrade, params: BackdropParams): boolean {
  grade.ao.enabled = params.aoStrength > ACTIVE_EPSILON;
  grade.ao.setStrength(params.aoStrength);
  grade.ao.setRadius(params.aoRadius);
  grade.exposure.setBias(params.exposureBias);
  grade.exposure.setVignette(params.vignette);
  grade.bloom.enabled = params.bloomIntensity > ACTIVE_EPSILON;
  grade.bloom.intensity = params.bloomIntensity;
  grade.bloom.threshold = params.bloomThreshold;
  grade.bloom.radius = params.bloomRadius;
  grade.painterly.setBrushStrength(params.brushStrength);
  grade.painterly.setBrushes({
    least: params.strokeMin,
    most: params.strokeMax,
    length: params.strokeLength,
  });
  grade.painterly.setSurface({
    relief: params.relief,
    lineWork: params.lineWork,
    grain: params.canvasGrain,
    clarity: params.partyClarity,
  });
  grade.painterly.setStrokeShape({
    regionBend: params.regionBend,
    strokeLaziness: params.strokeLaziness,
    colourTolerance: params.colourTolerance,
  });
  grade.painterly.setPaintingControls({
    repaintDelta: params.repaintDelta,
    detailMix: params.detailMix,
    edgeSoftness: params.edgeSoftness,
  });
  grade.painterly.setGuideBlur(params.guideBlur);
  grade.painterly.setCurveSegments(params.curveSegments);
  const graphChanged = grade.painterly.setDebugView(params.debugView);
  grade.painterly.setColorBreak(params.colorBreak);
  grade.painterly.setSaturationBoost(params.saturationBoost);
  return graphChanged;
}
