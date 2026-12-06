/* eslint-disable @typescript-eslint/no-magic-numbers, max-classes-per-file */
import {
  abs,
  clamp,
  diffuseColor,
  dot,
  exp,
  float,
  fract,
  lights as lightsOf,
  max,
  mix,
  mx_noise_float,
  mx_noise_vec3,
  normalView,
  normalViewGeometry,
  floor,
  normalWorld,
  normalize,
  positionLocal,
  positionView,
  positionViewDirection,
  positionWorld,
  pow,
  reflectVector,
  sin,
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
import type { Finish } from "./kit";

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
 *   - each surface takes the light as its stuff does (its finish): polished
 *     metal dark but for a hard highlight and the sky and ground reflected
 *     in it, velvet soft and darker face on but bright where it turns away,
 *     snow bright, glinting here and there, its shadows blue; crystal
 *     glowing from within, its facets each catching the light differently;
 *   - the air between the viewer and far things lays a haze over them.
 */

/** How a finish takes the light (kit.ts's `Finish`). */
interface Surface {
  /** How much of the light it scatters, as against reflects. */
  diffuse: number;
  /** How bright its highlights are, and how tight, as a power of how square on they face. */
  shine: number;
  tightness: number;
  /** How much its highlights and reflections take its own colour, as metal's do. */
  metal: number;
  /** How much it brightens where it turns away from the viewer, as velvet's nap does. */
  sheen: number;
  /** How much it glints, as snow does. */
  sparkle: number;
}
const SURFACES: Record<Finish, Surface> = {
  matte: { diffuse: 1, shine: 0.06, tightness: 8, metal: 0, sheen: 0, sparkle: 0 },
  metal: { diffuse: 0.3, shine: 2.4, tightness: 48, metal: 1, sheen: 0, sparkle: 0 },
  velvet: { diffuse: 0.7, shine: 0, tightness: 1, metal: 0, sheen: 0.9, sparkle: 0 },
  snow: { diffuse: 1.05, shine: 0.25, tightness: 12, metal: 0, sheen: 0.15, sparkle: 1 },
};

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
  private readonly surface: Surface;

  constructor(rim: Node<"float">, ambience: AmbienceUniforms, surface: Surface) {
    super();
    this.rim = rim;
    this.ambience = ambience;
    this.surface = surface;
  }

  override direct(input: LightingModelDirectInput) {
    const lightDirection = input.lightDirection as Node<"vec3">;
    const lightColor = input.lightColor as Node<"vec3">;
    const directDiffuse = input.reflectedLight.directDiffuse as Node<"vec3">;
    const facing = dot(normalView, lightDirection);
    // A hard terminator just past side-on, then light that grows smoothly towards square on.
    const turned = crisp(facing, 0.04, 0.035);
    const gradient = mix(0.45, 1, smoothstep(0.04, 0.95, facing));
    const { diffuse, shine, tightness, metal, sheen, sparkle } = this.surface;
    directDiffuse.addAssign(
      lightColor.mul(turned.mul(gradient).mul(diffuse)).mul(diffuseColor.rgb),
    );
    const tint = mix(vec3(1), diffuseColor.rgb, metal);
    if (shine > 0) {
      // A highlight with a painted, hard edge, over a broader soft one.
      const half = normalize(lightDirection.add(positionViewDirection));
      const facingHalf = pow(max(dot(normalView, half), 0), tightness);
      const highlight = crisp(facingHalf, 0.5, 0.08)
        .add(facingHalf.mul(0.4))
        .mul(turned)
        .mul(shine);
      directDiffuse.addAssign(lightColor.mul(tint).mul(highlight));
    }
    if (sheen > 0) {
      // A nap that catches the light where it turns away from the viewer.
      const grazing = pow(float(1).sub(max(dot(normalView, positionViewDirection), 0)), 2);
      directDiffuse.addAssign(
        lightColor.mul(diffuseColor.rgb).mul(grazing.mul(clamp(facing.add(0.5), 0, 1)).mul(sheen)),
      );
    }
    if (sparkle > 0) {
      // Glints, where a grain happens to face the light, that come and go as the eye moves.
      const grain = mx_noise_float(positionWorld.mul(38).add(positionViewDirection.mul(3)));
      const glint = smoothstep(0.55, 0.62, grain).mul(turned).mul(sparkle).mul(2.5);
      directDiffuse.addAssign(lightColor.mul(glint));
    }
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
    const { diffuse, metal, sparkle } = this.surface;
    const upward = smoothstep(-0.8, 0.9, normalWorld.y);
    const around = mix(this.ambience.ground, this.ambience.sky, upward);
    // Snow's shadows are lit by the light bounced about inside it, and bluer.
    const scattered = around
      .mul(float(1).add(sparkle * 0.35))
      .mul(vec3(1 - sparkle * 0.08, 1, 1 + sparkle * 0.12));
    reflectedLight.indirectDiffuse.addAssign(scattered.mul(diffuseColor.rgb).mul(diffuse));
    if (metal > 0) {
      // The sky and the ground reflected in it, banded at the horizon as a painter would show chrome.
      const above = crisp(reflectVector.y, 0.02, 0.04);
      const reflected = mix(this.ambience.ground.mul(0.6), this.ambience.sky.mul(1.6), above);
      reflectedLight.indirectDiffuse.addAssign(reflected.mul(diffuseColor.rgb).mul(metal));
    }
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
  finish: Finish;
}

/** A lit surface, coloured by its vertices, as every solid thing in a diorama is. */
export class CelMaterial extends NodeMaterial {
  /** The base colour the vertex colours are multiplied by (NodeMaterial reads it, but has none of its own). */
  readonly color = new Color(0xff_ff_ff);
  private readonly haze: HazeUniforms;
  private readonly rim: Node<"float">;
  private readonly ambience: AmbienceUniforms;
  private readonly surface: Surface;

  constructor({ lights, ambience, haze, rim, finish }: CelOptions) {
    super();
    this.lights = true;
    this.lightsNode = lightsOf(lights);
    this.vertexColors = true;
    this.fog = false;
    this.haze = haze;
    this.rim = rim;
    this.ambience = ambience;
    this.surface = SURFACES[finish];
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
    return new CelLightingModel(this.rim, this.ambience, this.surface);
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

/**
 * Crystal: glowing from within with its own colour, each flat facet lit
 * differently (one bright, the next dim) so it reads as cut and clear, with
 * a pale edge where it turns from the viewer and a glint off the odd facet
 * that comes and goes as the eye moves.
 */
export class CrystalMaterial extends MeshBasicNodeMaterial {
  private readonly haze: HazeUniforms;

  constructor(haze: HazeUniforms) {
    super({ vertexColors: true, fog: false, transparent: true, opacity: 0.9 });
    this.haze = haze;
  }

  override setupOutput(builder: NodeBuilder, outputNode: Node<"vec4">) {
    // Each facet's tone is fixed to the crystal (from which way it faces in the world, not to the eye),
    // brighter facing up, so moving the eye doesn't flicker it.
    const facing = floor(normalWorld.mul(6)).div(6);
    const facet = fract(sin(dot(facing, vec3(12.9898, 78.233, 37.719))).mul(43_758.545));
    const tone = facet.mul(0.45).add(normalWorld.y.mul(0.25)).add(0.55);
    const edge = pow(float(1).sub(abs(dot(normalView, positionViewDirection))), 2.5);
    // A glint where a facet mirrors the light from above, broad enough to come and go smoothly.
    const glint = smoothstep(0.75, 0.95, dot(reflectVector, normalize(vec3(0.3, 1, 0.4)))).mul(0.5);
    const lit = outputNode.rgb.mul(tone).add(vec3(edge.mul(0.4).add(glint)));
    return super.setupOutput(builder, hazed(vec4(lit, outputNode.a), this.haze, 0.55));
  }
}
