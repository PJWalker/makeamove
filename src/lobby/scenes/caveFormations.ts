/* eslint-disable @typescript-eslint/no-magic-numbers */
import type { Diorama } from "../diorama/diorama";
import type { Finish } from "../diorama/kit";
import type { TunnelProfile, TunnelSculpt } from "./caveTunnel";
import type { ArchShape } from "./common";

/** One geological cave style: its rock finishes, tunnel geometry, formations, and palette. */
export interface Formation {
  wall: Finish;
  floor: Finish;
  drip: Finish;
  boulder: Finish;
  profiles: readonly TunnelProfile[];
  sculpt: TunnelSculpt;
  archShapes: readonly ArchShape[];
  faceted: boolean;
  sharpStrata: boolean;
  slabs: boolean;
  speleothems: number;
  shelves: number;
  hangingBase: number;
  palettes: readonly (readonly [string, string, string, string])[];
  haze: string;
  sky: string;
  ground: string;
  water: string;
}

export const FORMATIONS: readonly Formation[] = [
  // Wet karst limestone grotto: fluted flowstone, heavy dripstone, fused columns.
  {
    wall: "limestone",
    floor: "stone",
    drip: "limestone",
    boulder: "limestone",
    profiles: ["grotto", "dome", "arch"],
    sculpt: "scalloped",
    archShapes: ["vault", "lintel"],
    faceted: false,
    sharpStrata: false,
    slabs: false,
    speleothems: 5,
    shelves: 2,
    hangingBase: 6,
    palettes: [
      ["#4c4640", "#62584c", "#746450", "#2f2c2b"],
      ["#38484c", "#4d5e5e", "#6a6454", "#243036"],
    ],
    haze: "#0d1620",
    sky: "#446278",
    ground: "#524234",
    water: "#183a48",
  },
  // Layered sedimentary shale / sandstone canyon: stepped horizontal beds, overhanging shelves, flat slabs.
  {
    wall: "shale",
    floor: "shale",
    drip: "limestone",
    boulder: "shale",
    profiles: ["terraced", "canyon", "arch"],
    sculpt: "organic",
    archShapes: ["lintel", "fissure"],
    faceted: false,
    sharpStrata: true,
    slabs: true,
    speleothems: 2,
    shelves: 6,
    hangingBase: 3,
    palettes: [
      ["#5c3e32", "#463434", "#78523a", "#2b2124"],
      ["#364050", "#4a4e5c", "#665848", "#222834"],
    ],
    haze: "#14121c",
    sky: "#4e5274",
    ground: "#5c3e2c",
    water: "#1c2e44",
  },
  // Volcanic basalt rift: angular faceted crags, tall narrow fissures, dark glassy sheen.
  {
    wall: "basalt",
    floor: "basalt",
    drip: "basalt",
    boulder: "basalt",
    profiles: ["canyon", "dome", "arch"],
    sculpt: "craggy",
    archShapes: ["fissure", "vault"],
    faceted: true,
    sharpStrata: false,
    slabs: false,
    speleothems: 2,
    shelves: 2,
    hangingBase: 3,
    palettes: [
      ["#2a2c3c", "#3a364c", "#504044", "#1b1c28"],
      ["#2e3442", "#222836", "#4c3e3c", "#181d28"],
    ],
    haze: "#0c1020",
    sky: "#3a4c7a",
    ground: "#44302c",
    water: "#162a48",
  },
  // Fractured slate / granite passage: occasional Voronoi-cracked stone with limestone dripstone contrast.
  {
    wall: "stone",
    floor: "stone",
    drip: "limestone",
    boulder: "stone",
    profiles: ["arch", "dome", "grotto"],
    sculpt: "organic",
    archShapes: ["vault", "fissure"],
    faceted: false,
    sharpStrata: false,
    slabs: false,
    speleothems: 3,
    shelves: 3,
    hangingBase: 4,
    palettes: [
      ["#2e3c5a", "#3d4e70", "#584a44", "#222c44"],
      ["#4a3e54", "#363858", "#685242", "#26283e"],
      ["#34445c", "#2a384e", "#5a4c42", "#202a3c"],
    ],
    haze: "#0e182a",
    sky: "#3e588c",
    ground: "#4a362c",
    water: "#1a3254",
  },
];

/** Picks tunnel width and height ranges appropriate for `profile`. */
export function tunnelDimensions(d: Diorama, profile: TunnelProfile) {
  switch (profile) {
    case "grotto": {
      return { width: d.between(5.4, 6.4), height: d.between(5.4, 6.4) };
    }
    case "canyon": {
      return { width: d.between(4.3, 5.1), height: d.between(7, 8.2) };
    }
    default: {
      return { width: d.between(4.7, 5.6), height: d.between(6, 7.2) };
    }
  }
}
