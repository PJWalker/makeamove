import type { Tone } from "./strikeRules";

/** What an effect is made of, which decides how its pieces are drawn. */
export type Matter =
  | "bubble"
  | "flame"
  | "ring"
  | "shard"
  | "slash"
  | "spark"
  | "star"
  | "wisp"
  | "zigzag";

/** How an action's effect looks as it flies and lands. */
export interface StrikeLook {
  /** Its bright middle, and the colour round it. */
  core: number;
  glow: number;
  matter: Matter;
}

const PHYSICAL: StrikeLook = { core: 0xff_ff_ff, glow: 0xe8_7a_4a, matter: "slash" };

/** The damage types with a look of their own; any other looks like a plain blow. */
const BY_TYPE = new Map<string, StrikeLook>([
  ["acid", { core: 0xe9_ff_9a, glow: 0x9c_d6_1c, matter: "bubble" }],
  ["cold", { core: 0xf2_fc_ff, glow: 0x76_d0_ff, matter: "shard" }],
  ["fire", { core: 0xff_e4_8a, glow: 0xff_6a_1f, matter: "flame" }],
  ["force", { core: 0xf3_e8_ff, glow: 0xa8_6c_ff, matter: "ring" }],
  ["healing", { core: 0xf0_ff_e8, glow: 0x5f_e0_8c, matter: "star" }],
  ["lightning", { core: 0xff_ff_ff, glow: 0x7f_c4_ff, matter: "zigzag" }],
  ["necrotic", { core: 0x9f_e8_a4, glow: 0x3d_1c_52, matter: "wisp" }],
  ["poison", { core: 0xd3_f5_9a, glow: 0x5a_a8_36, matter: "bubble" }],
  ["psychic", { core: 0xff_e0_f7, glow: 0xf0_5c_c8, matter: "ring" }],
  ["radiant", { core: 0xff_ff_f0, glow: 0xff_d2_4d, matter: "star" }],
  ["thunder", { core: 0xe6_ee_ff, glow: 0x6f_8f_e8, matter: "ring" }],
]);

const BY_TONE: Record<Tone, StrikeLook> = {
  harm: PHYSICAL,
  help: { core: 0xff_fb_e0, glow: 0xf0_c2_4b, matter: "star" },
  neutral: { core: 0xff_ff_ff, glow: 0xa9_b8_d6, matter: "spark" },
};

/** How an action looks, by the type of damage (or healing) it does, if it does any. */
export const lookOf = (tone: Tone, type?: string): StrikeLook =>
  (tone === "neutral" ? undefined : BY_TYPE.get(type ?? "")) ?? BY_TONE[tone];
