/* eslint-disable @typescript-eslint/no-magic-numbers */
import {
  inView,
  NEAR_CLIP_Z,
  paintedBoulder,
  paintedRibbon,
  paintedTube,
  perspectiveDepths,
  viewDist,
} from "../envSculpt";
import { partyTorsoCentres, shootingStars } from "../godRays";
import { party } from "../party";
import { scouting } from "../sceneRecipe";
import type { SceneRecipe } from "../sceneRecipe";
import { BONE, fbm, palette, sculptor, SNOW, WOOD } from "../sculpt";
import type { Sculptor } from "../sculpt";
import { hourOf, sky } from "../sky";
import type { Hour } from "../sky";
import { add, hex, MOTION, normalize, scale } from "../splat";
import type { Splat, Vec3 } from "../splat";
import { strays } from "../strays";

/*
 * A snowy mountain top, by day, dusk or night: a wind-sculpted alpine ridge
 * with sastrugi snow ripples and exposed slate crags, a multi-layered
 * distant mountain range with sunlit and shadowed faces, a summit cairn with
 * fluttering prayer flags, blowing snow and curtained aurora borealis.
 */

const NEAR = 5;
const FAR = -40;

const ROCK = palette(["#3a3a42", "#2c2c34", "#4a4648", "#22242c"]);
const SNOW_SHADOW = palette(["#7c8ea8", "#687a96", "#8ea0b8"]);
const AURORA = palette(["#3aff9a", "#5ad0ff", "#b05aff"]);

function ridgeOf(random: () => number) {
  const [first, second] = [random() * 6.3, random() * 6.3];
  const sway = 0.5 + random();
  const top = -14 - random() * 8;
  const crest = (z: number) =>
    Math.sin(z * 0.08 + first) * sway + Math.sin(z * 0.03 + second) * sway;
  const rise = (z: number) => {
    const up = Math.max(0, -4 - z);
    return z > top ? up * 0.22 : (-4 - top) * 0.22 - (top - z) * 0.5;
  };
  const steep = 0.12 + random() * 0.1;
  const ground = (x: number, z: number) => {
    const out = Math.max(0, Math.abs(x - crest(z)) - 1.4);
    return (
      rise(z) -
      out * out * steep -
      out * 0.3 +
      (fbm([x * 0.4, 0, z * 0.4]) - 0.5) * Math.min(1, out) * 0.8
    );
  };
  return { crest, rise, ground, summit: top, steep };
}
type Ridge = ReturnType<typeof ridgeOf>;

function slopePalette(bare: boolean, shaded: boolean) {
  if (bare) return ROCK;
  return shaded ? SNOW_SHADOW : SNOW;
}

function slopes({ random, spread, pick, shade, patch }: Sculptor, ridge: Ridge) {
  const depths = perspectiveDepths(NEAR_CLIP_Z, FAR, 0.056);
  for (let row = 0; row < depths.length; row++) {
    const z = depths[row]!;
    const nextZ = depths[row + 1] ?? FAR;
    const stepZ = Math.max(0.24, Math.abs(z - nextZ));
    const center = ridge.crest(z);
    const dist = viewDist([center, ridge.rise(z), z]);
    const halfSpan = 10 + (NEAR - z) * 0.16;
    const cols = Math.max(
      14,
      Math.min(34, Math.round((halfSpan * 2) / Math.max(0.28, dist * 0.052))),
    );
    const stepX = (halfSpan * 2) / cols;
    const stagger = (row % 2) * 0.5;

    for (let col = 0; col < cols; col++) {
      const u = (col + stagger + spread(0.2)) / cols;
      const signed = (u - 0.5) * 2;
      const x = center + Math.sign(signed) * Math.abs(signed) ** 1.25 * halfSpan;
      const pz = z + spread(stepZ * 0.22);
      const y = ridge.ground(x, pz);
      if (y < -14 || !inView([x, y, pz], 3.5)) continue;

      const slope = (ridge.ground(x + 0.15, pz) - ridge.ground(x - 0.15, pz)) / 0.3;
      const bare = Math.abs(slope) + (fbm([x * 0.9, y * 0.9, pz * 0.9]) - 0.5) * 2.1 > 1.55;
      const shadedSnow = !bare && Math.abs(slope) > 0.65 && x < center;
      const colour = pick(slopePalette(bare, shadedSnow));
      const normal = normalize([-slope + spread(0.2), 1, spread(0.2)]);
      patch(
        [x, y, pz],
        normal,
        bare ? [spread(0.35), slope, 1] : [0.35 + spread(0.2), slope * 0.35, 1],
        [stepZ * (1.15 + random() * 0.35), stepX * (0.95 + random() * 0.28)],
        shade(colour, bare ? 0.22 : 0.1),
        0.88 + random() * 0.1,
        random(),
        MOTION.still,
        true,
      );
    }
  }
}

function range({ random, spread, pick, shade, patch }: Sculptor, middle: number) {
  const peakCount = 8 + Math.floor(random() * 4);
  const peaks = Array.from({ length: peakCount }, (_, i) => {
    const layer = i % 3;
    const z = -46 - layer * 13 - random() * 8;
    const x = middle + ((i + 0.5) / peakCount - 0.5) * 115 + spread(8);
    return {
      x,
      z,
      top: -2 + layer * 3.5 + random() * 10,
      width: 14 + layer * 4 + random() * 8,
      steep: 0.65 + random() * 0.55,
      layer,
    };
  });

  for (const peak of peaks) {
    const rows = 9;
    for (let r = 0; r < rows; r++) {
      const t = (r + 0.4) / rows;
      const halfW = peak.width * (0.14 + t * 0.92);
      const cols = Math.max(3, Math.round(4 + t * 10));
      const rowY = peak.top - t * peak.width * peak.steep * 0.72;
      if (rowY < -24) continue;
      const strokeH = (peak.width * peak.steep * 0.72) / rows;
      const strokeW = (halfW * 2) / cols;

      for (let c = 0; c < cols; c++) {
        const u = (c + 0.5 + (r % 2) * 0.35) / cols - 0.5;
        const x = peak.x + u * halfW * 2 + spread(strokeW * 0.25);
        const z = peak.z + Math.abs(u) * 6 + spread(1.5);
        const ridgeLift = (1 - Math.abs(u) * 1.4) * 2.2;
        const y = rowY + ridgeLift + (fbm([x * 0.18, 0, z * 0.18]) - 0.5) * 2.6;
        if (y < -24) continue;

        const sunlitSide = u > -0.08;
        const snow = y > peak.top - 9 + fbm([x * 0.45, y * 0.3, 0]) * 5;
        const colour = pick(slopePalette(!snow, !sunlitSide));
        const depthFade = 1 - peak.layer * 0.12;
        patch(
          [x, y, z],
          normalize([sunlitSide ? 0.55 : -0.55, 0.75, 0.55]),
          [sunlitSide ? 0.7 : -0.7, -0.75, 0],
          [strokeH * (1.25 + random() * 0.3), strokeW * (0.95 + random() * 0.25)],
          scale(shade(colour, 0.14), (sunlitSide ? 1.08 : 0.76) * depthFade),
          0.9,
          random(),
          MOTION.still,
          true,
        );
      }
    }
  }
}

function summit(sculpt: Sculptor, ridge: Ridge) {
  const { random, spread, pick, patch } = sculpt;
  const z = ridge.summit + spread(1);
  const base: Vec3 = [ridge.crest(z), ridge.ground(ridge.crest(z), z), z];
  for (let stone = 0; stone < 12; stone++) {
    const layer = Math.floor(stone / 4);
    const radius = 0.26 - layer * 0.05 + random() * 0.08;
    const angle = (stone / 4) * Math.PI * 2 + layer * 0.7 + spread(0.3);
    const out = (0.38 - layer * 0.12) * (0.4 + random() * 0.6);
    paintedBoulder(sculpt, {
      centre: add(base, [
        Math.cos(angle) * out,
        layer * 0.28 + radius * 0.45,
        Math.sin(angle) * out,
      ]),
      radii: [radius, radius * 0.6, radius],
      colour: pick(ROCK),
      vary: 0.25,
      detail: 0.8,
    });
  }
  const pole = add(base, [0, 2.5 + random(), 0]);
  paintedTube(sculpt, { from: base, to: pole, radii: [0.042, 0.028], colour: WOOD });
  const flags = [hex("#a82c22"), hex("#e4c240"), hex("#2c6cb4"), hex("#32a452"), hex("#ececec")];
  const lean = random() < 0.5 ? -1 : 1;
  const anchor = add(pole, [lean * 3.2, -1.85, 0]);
  paintedTube(sculpt, {
    from: pole,
    to: anchor,
    radii: [0.01, 0.01],
    colour: hex("#8a8070"),
    columns: 1,
  });
  const flagCount = 5 + Math.floor(random() * 3);
  for (let flag = 0; flag < flagCount; flag++) {
    const t = (flag + 0.5) / flagCount;
    const at = add(pole, [lean * 3.1 * t, -1.75 * t - 0.14, 0]);
    patch(
      at,
      [0, 0, 1],
      [lean * 0.3, -1, 0],
      [0.22, 0.16],
      pick(flags),
      0.94,
      random(),
      MOTION.idle,
      true,
    );
  }
  if (random() < 0.5) {
    const bones = add(base, [spread(2), 0.05, 1.5 + random()]);
    paintedBoulder(sculpt, {
      centre: add(bones, [0, 0.08, 0]),
      radii: [0.11, 0.09, 0.11],
      colour: BONE,
      vary: 0.12,
    });
    paintedTube(sculpt, {
      from: add(bones, [0.2, 0.02, 0]),
      to: add(bones, [0.7, 0.04, 0.2]),
      radii: [0.032, 0.022],
      colour: BONE,
    });
  }
}

function boulders(sculpt: Sculptor, ridge: Ridge) {
  const { random, spread, pick, patch } = sculpt;
  for (let index = 0; index < 14; index++) {
    const z = 3.2 - random() * 28;
    const x = ridge.crest(z) + (index % 2 === 0 ? -1 : 1) * (1.7 + random() * 2.8);
    if (!inView([x, 0, z], 3)) continue;
    const radius = 0.28 + random() * 0.65;
    const at: Vec3 = [x, ridge.ground(x, z) + radius * 0.28, z];
    paintedBoulder(sculpt, {
      centre: at,
      radii: [radius * 1.25, radius * 0.72, radius],
      colour: pick(ROCK),
      vary: 0.26,
      detail: 0.8,
      gradient: [1.1, 0.55],
    });
    paintedBoulder(sculpt, {
      centre: add(at, [0, radius * 0.58, 0]),
      radii: [radius * 1.05, radius * 0.22, radius * 0.85],
      colour: pick(SNOW),
      vary: 0.1,
      detail: 0.7,
    });
  }
  if (random() < 0.65) {
    const z = -2 - random() * 6;
    const x = ridge.crest(z) + (random() < 0.5 ? -1 : 1) * (2.2 + random());
    let at: Vec3 = [x, ridge.ground(x, z), z];
    const wind = random() < 0.5 ? -1 : 1;
    const pts: Vec3[] = [at];
    for (let bend = 0; bend < 5; bend++) {
      at = add(at, [wind * (0.24 + bend * 0.14), 0.52 - bend * 0.06, spread(0.12)]);
      pts.push(at);
    }
    paintedRibbon(sculpt, {
      points: pts,
      radii: [0.11, 0.025],
      colour: hex("#3a3230"),
      around: 3,
      segments: 9,
    });
    for (let tuft = 0; tuft < 6; tuft++) {
      const anchor = pts[2 + (tuft % 4)] ?? at;
      patch(
        add(anchor, [wind * (0.15 + random() * 0.35), spread(0.18), spread(0.2)]),
        [0, 0.85, 0.5],
        [wind, -0.15, 0],
        [0.42, 0.16],
        hex("#1e3226"),
        0.9,
        random(),
        MOTION.idle,
        true,
      );
    }
  }
}

function weather({ random, spread, speck }: Sculptor, ridge: Ridge, hour: Hour) {
  const heavy = random();
  const flakes = heavy < 0.2 ? 0 : Math.round(heavy * 520);
  for (let index = 0; index < flakes; index++) {
    const z = 4.2 - random() ** 1.45 * 32;
    speck(
      [ridge.crest(z) + spread(9) - 1.1, ridge.rise(z) + random() * 7, z],
      0.016 + random() * 0.016,
      [0.9, 0.92, 1],
      0.88,
      {
        motion: MOTION.snow,
        phase: random(),
        lit: true,
      },
    );
  }
  if (hour === "night" && random() < 0.45) {
    const primary = AURORA[Math.floor(random() * AURORA.length)] ?? AURORA[0];
    const secondary = AURORA[(AURORA.indexOf(primary) + 1) % AURORA.length] ?? primary;
    for (let c = 0; c < 2; c++) {
      const bend = random() * 6.3;
      const high = 13 + c * 4 + random() * 4;
      for (let i = 0; i < 42; i++) {
        const t = i / 41;
        const x = (t - 0.5) * 86;
        const z = FAR - 18 - c * 8 + Math.sin(t * 5 + bend) * 7;
        const baseY = high + Math.sin(t * 8 + bend) * 2.8;
        const env = Math.sin(t * Math.PI);
        speck(
          [x, baseY, z],
          [1.4, 2.8, 1.1],
          scale(primary, (0.09 + random() * 0.04) * env),
          0.55 * env,
          {
            motion: MOTION.drift,
            phase: t * 0.6 + random() * 0.2,
          },
        );
        speck(
          [x, baseY + 3.4, z],
          [1.6, 3.6, 1.2],
          scale(secondary, (0.05 + random() * 0.03) * env),
          0.38 * env,
          {
            motion: MOTION.drift,
            phase: t * 0.6 + 0.15,
          },
        );
      }
    }
  }
}

function mountain(random: () => number, splats: Splat[]) {
  const ridge = ridgeOf(random);
  const land = sculptor(random, splats, 240);
  const people = sculptor(random, splats, 900);
  slopes(land, ridge);
  range(land, ridge.crest(FAR));
  summit(land, ridge);
  boulders(land, ridge);
  const hour = hourOf(random);
  weather(land, ridge, hour);
  const overhead = sky(land, { middle: ridge.crest(FAR), far: FAR - 50, stars: 190, low: 4, hour });
  if (hour === "night") shootingStars(land, ridge.crest(FAR), FAR - 48);
  const scouts = scouting(() => {
    const z = -8 - random() * 14;
    return [ridge.crest(z) + (random() - 0.5) * 8, ridge.rise(z) + 1.2 + random() * 3, z];
  });
  const spot = (z: number): Vec3 => {
    const at = z + (random() * 2 - 1) * 1.2;
    const x = ridge.crest(at) + (random() * 2 - 1) * 0.9;
    return [x, ridge.ground(x, at), at];
  };
  strays(people, () => spot(-9 - random() * 4));
  const places = [spot(1.6), spot(-1.2), spot(-4), spot(-6.8)] as const;
  const lights = party(people, places, { scouts, daylight: hour === "day" });
  if (overhead.light) lights.push(overhead.light);
  return {
    lights,
    partyAt: partyTorsoCentres(places),
    ambient: overhead.ambient ?? ([0.014, 0.017, 0.03] as Vec3),
    fog: 0.3,
    sky: overhead.colour,
    wind: 0.1 + random() * 0.9,
  };
}

export default mountain satisfies SceneRecipe;
