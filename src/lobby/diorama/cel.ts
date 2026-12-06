/* eslint-disable @typescript-eslint/no-magic-numbers, max-classes-per-file */
import {
  clamp,
  diffuseColor,
  dot,
  exp,
  float,
  lights as lightsOf,
  max,
  mix,
  mx_noise_float,
  mx_noise_vec3,
  normalView,
  normalViewGeometry,
  normalWorld,
  normalize,
  positionLocal,
  positionView,
  positionViewDirection,
  smoothstep,
  uniform,
  vec3,
  vec4,
} from "three/tsl";
import {
  AdditiveBlending,
  Color,
  LightingModel,
  MeshBasicNodeMaterial,
  NodeMaterial,
  Vector3,
} from "three/webgpu";
import type { Light, LightingModelDirectInput, Node, NodeBuilder } from "three/webgpu";

/*
 * How the backdrop's dioramas are lit, after the painted look of films like
 * Arcane: light and colour that run smoothly across a surface, but a hard
 * edge wherever a form turns from the light. There are no ink lines; a shape
 * stands out from what's behind it by its colour and value alone, so:
 *   - a surface turned to a light is lit, brightest where it faces it square
 *     on and easing off towards its edge, and then meets its shadow side in a
 *     crisp terminator, as a painter would cut it;
 *   - cast shadows are hard-edged too;
 *   - a torch's light falls off smoothly across the floor and walls;
 *   - the shadow side takes the colour of the sky above and the ground below
 *     rather than going grey;
 *   - an edge turned away from the viewer catches a hard rim of the light
 *     behind it, so a dark figure against a bright sky reads as a cut-out;
 *   - every surface is mottled a little, and its facets broken up a little,
 *     as if painted over rather than printed, so a wall isn't flat colour;
 *   - the air between the viewer and far things lays a haze over them.
 */

/** A hard step from 0 to 1 as `value` passes `edge`, softened over `width` just enough not to alias. */
function crisp(value: Node<"float">, edge: number, width = 0.03) {
  return smoothstep(edge - width, edge + width, value);
}

/** The light that falls everywhere: from the sky above and the ground below, in linear RGB. */
export function ambienceUniforms() {
  return { sky: uniform(new Vector3()), ground: uniform(new Vector3()) };
}
export type AmbienceUniforms = ReturnType<typeof ambienceUniforms>;

class CelLightingModel extends LightingModel {
  private readonly rim: Node<"float">;
  private readonly ambience: AmbienceUniforms;

  constructor(rim: Node<"float">, ambience: AmbienceUniforms) {
    super();
    this.rim = rim;
    this.ambience = ambience;
  }

  override direct(input: LightingModelDirectInput) {
    const lightDirection = input.lightDirection as Node<"vec3">;
    const lightColor = input.lightColor as Node<"vec3">;
    const directDiffuse = input.reflectedLight.directDiffuse as Node<"vec3">;
    const facing = dot(normalView, lightDirection);
    // A hard terminator just past side-on, then light that grows smoothly towards square on.
    const turned = crisp(facing, 0.04, 0.035);
    const gradient = mix(0.45, 1, smoothstep(0.04, 0.95, facing));
    directDiffuse.addAssign(lightColor.mul(turned.mul(gradient)).mul(diffuseColor.rgb));
    // A rim where the surface turns away from the viewer and the light is behind it.
    const edge = crisp(float(1).sub(dot(normalView, positionViewDirection)), 0.6, 0.05);
    const behind = clamp(dot(lightDirection, positionViewDirection).negate(), 0, 1);
    const rimLight = lightColor.mul(
      behind
        .mul(edge)
        .mul(crisp(facing, -0.3, 0.05))
        .mul(this.rim),
    );
    directDiffuse.addAssign(rimLight.mul(mix(diffuseColor.rgb, vec3(1), 0.4)));
  }

  override indirect(builder: NodeBuilder) {
    const { reflectedLight } = builder.context as {
      reflectedLight: { indirectDiffuse: Node<"vec3"> };
    };
    // The shadow side takes the sky's colour, shading smoothly to the ground's where it faces down.
    const upward = smoothstep(-0.8, 0.9, normalWorld.y);
    const around = mix(this.ambience.ground, this.ambience.sky, upward);
    reflectedLight.indirectDiffuse.addAssign(around.mul(diffuseColor.rgb));
  }
}

/** The air of one diorama: its colour, and how thick it is. */
export interface Haze {
  /** Linear RGB. */
  colour: readonly [number, number, number];
  /** How far, in metres, before the haze starts. */
  start: number;
  /** How quickly it thickens past that, per metre. */
  density: number;
  /** The most it ever covers, so the farthest things still show a little. */
  most: number;
}

/** The haze's uniforms, shared by every material in one diorama. */
export function hazeUniforms({ colour, start, density, most }: Haze) {
  return {
    colour: uniform(new Vector3(...colour)),
    start: uniform(start),
    density: uniform(density),
    most: uniform(most),
  };
}
export type HazeUniforms = ReturnType<typeof hazeUniforms>;

/** How much haze lies over a fragment. */
export function hazeAt(haze: HazeUniforms) {
  const distance = positionView.z.negate();
  const thick = max(distance.sub(haze.start), 0).mul(haze.density);
  return float(1)
    .sub(exp(thick.mul(thick).add(thick).mul(-0.5)))
    .mul(haze.most);
}

function hazed(outputNode: Node<"vec4">, haze: HazeUniforms, share = 1) {
  return vec4(mix(outputNode.rgb, haze.colour, hazeAt(haze).mul(share)), outputNode.a);
}

export interface CelOptions {
  lights: Light[];
  ambience: AmbienceUniforms;
  haze: HazeUniforms;
  /** How strong rims are, from 0 to 1: strong in silhouetting backlight, faint in a cave. */
  rim: Node<"float">;
}

/** A lit surface, coloured by its vertices, as every solid thing in a diorama is. */
export class CelMaterial extends NodeMaterial {
  /** The base colour the vertex colours are multiplied by (NodeMaterial reads it, but has none of its own). */
  readonly color = new Color(0xff_ff_ff);
  private readonly haze: HazeUniforms;
  private readonly rim: Node<"float">;
  private readonly ambience: AmbienceUniforms;

  constructor({ lights, ambience, haze, rim }: CelOptions) {
    super();
    this.lights = true;
    this.lightsNode = lightsOf(lights);
    this.vertexColors = true;
    this.fog = false;
    this.haze = haze;
    this.rim = rim;
    this.ambience = ambience;
    // Paint mottled over the colour at two scales, as broad washes and finer strokes.
    const broad = mx_noise_float(positionLocal.mul(0.55));
    const fine = mx_noise_float(positionLocal.mul(3.1));
    this.colorNode = vec4(vec3(broad.mul(0.16).add(fine.mul(0.07)).add(1)), 1);
    // The surface broken up a little, so facets catch the light unevenly, as a brushed surface does.
    this.normalNode = normalize(
      normalViewGeometry.add(mx_noise_vec3(positionLocal.mul(2.2)).mul(0.16)),
    );
  }

  override setupLightingModel() {
    return new CelLightingModel(this.rim, this.ambience);
  }

  override setupOutput(builder: NodeBuilder, outputNode: Node<"vec4">) {
    return super.setupOutput(builder, hazed(outputNode, this.haze));
  }
}

/** Something that gives off its own light (flame, lava, crystal, a lit window), unshaded and fully bright. */
export class GlowMaterial extends MeshBasicNodeMaterial {
  private readonly haze: HazeUniforms;

  private readonly additive: boolean;

  constructor(haze: HazeUniforms, { additive = false } = {}) {
    super({ vertexColors: true, fog: false });
    this.haze = haze;
    this.additive = additive;
    if (additive) {
      this.transparent = true;
      this.depthWrite = false;
      this.blending = AdditiveBlending;
    }
  }

  override setupOutput(builder: NodeBuilder, outputNode: Node<"vec4">) {
    // Glows burn through the haze more than solid things do; light laid over things just fades into it.
    if (this.additive)
      return super.setupOutput(
        builder,
        vec4(outputNode.rgb.mul(float(1).sub(hazeAt(this.haze).mul(0.55))), outputNode.a),
      );
    return super.setupOutput(builder, hazed(outputNode, this.haze, 0.55));
  }
}
