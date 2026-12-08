/* eslint-disable @typescript-eslint/no-magic-numbers */
import { box, plane } from "./solids";
import { flashAt } from "./diorama";
import type { Diorama } from "./diorama";
import { halo } from "./fire";
import { linear } from "./kit";
import type { Vec3 } from "./kit";
import type { Weather } from "./sky";

/*
 * Weather across the outdoor dioramas: rain slanting through the air,
 * thunderstorms wired to `d.flashSun()` with a matching sky flash, low ground
 * mist drifting over the earth, and autumn leaves tumbling on the breeze.
 */

export interface WeatherOdds {
  clear?: number;
  mist?: number;
  rain?: number;
  storm?: number;
}

/** Picks a weather kind for an outdoor scene from relative weights. */
export function pickWeather(
  d: Diorama,
  { clear = 0.45, mist = 0.22, rain = 0.2, storm = 0.13 }: WeatherOdds = {},
): Weather {
  const total = clear + mist + rain + storm;
  const roll = d.random() * total;
  if (roll < clear) return "clear";
  if (roll < clear + mist) return "mist";
  if (roll < clear + mist + rain) return "rain";
  return "storm";
}

/** Falling rain streaks slanted on the wind across foreground and midground. */
function rainStreaks(d: Diorama, { storm = false, wind = 1 }: { storm?: boolean; wind?: -1 | 1 }) {
  const count = storm ? 80 : 54;
  const tilt = wind * (storm ? 0.22 : 0.11);
  const dropColour = storm ? linear("#8aa8d4") : linear("#a8c0d8");
  for (let index = 0; index < count; index++) {
    const z = d.between(-24, 3);
    const xBase = d.between(-13, 13);
    const piece = d.piece([xBase, 0, z]);
    const streak = piece.part();
    const length = d.between(storm ? 0.85 : 0.55, storm ? 1.45 : 0.95);
    streak.sheen(box({ width: 0.014, height: length, depth: 0.014 }), dropColour, {
      turn: [0, 0, -tilt],
    });
    const speed = d.between(storm ? 14 : 10, storm ? 20 : 14);
    const phase = d.between(0, 14);
    const span = 14;
    d.onPose((seconds) => {
      const y = span - ((seconds * speed + phase) % span);
      streak.hinge.position.set(wind * (span - y) * Math.abs(tilt) * 0.8, y - 1, 0);
    });
  }
}

/** A broad sky flash synced with `d.flashSun()`'s double-strike lightning rhythm. */
function lightningSkyFlash(d: Diorama) {
  d.flashSun();
  const flash = d.skyPiece();
  const sheet = flash.part([0, 26, -74.5]);
  sheet.sheen(halo(68, linear("#9ec0ff"), 1.5), "own");
  flash.finish();
  d.onPose((seconds) => {
    const level = Math.max(0, flashAt(seconds) - 0.05);
    sheet.body.visible = level > 0.04;
    if (sheet.body.visible) {
      const s = 0.6 + level * 0.45;
      sheet.body.scale.set(s, s, 1);
    }
  });
}

/** Soft ribbons of ground mist drifting lazily across the scene. */
export function groundMist(
  d: Diorama,
  {
    height = () => 0,
    colour = linear("#9cb4c8"),
    count = 10,
    near = -2,
    far = -26,
    wind = 1,
  }: {
    height?: (x: number, z: number) => number;
    colour?: Vec3;
    count?: number;
    near?: number;
    far?: number;
    wind?: -1 | 1;
  } = {},
) {
  for (let index = 0; index < count; index++) {
    const z = d.between(far, near);
    const startX = d.between(-14, 14);
    const y = height(startX, z) + d.between(0.4, 1.8);
    const piece = d.piece([0, y, z]);
    const wisp = piece.part();
    const radius = d.between(2.6, 5.4);
    wisp.sheen(halo(radius, [colour[0] * 0.14, colour[1] * 0.14, colour[2] * 0.14], 1.7), "own", {
      size: [1.9, 0.38, 1],
    });
    const speed = d.between(0.25, 0.65);
    const phase = d.between(0, 20);
    d.onPose((seconds) => {
      const span = 32;
      const x = ((((startX + seconds * speed * wind + span / 2) % span) + span) % span) - span / 2;
      wisp.hinge.position.set(x, Math.sin(seconds * 0.4 + phase) * 0.18, 0);
    });
  }
}

/** Autumn leaves fluttering and spiralling down across the clearing. */
export function fallingLeaves(
  d: Diorama,
  {
    colours,
    height = () => 0,
    count = 26,
    wind = 1,
  }: {
    colours: readonly Vec3[];
    height?: (x: number, z: number) => number;
    count?: number;
    wind?: -1 | 1;
  },
) {
  for (let index = 0; index < count; index++) {
    const z = d.between(-20, 2);
    const xBase = d.between(-10, 10);
    const floor = height(xBase, z);
    const piece = d.piece([xBase, floor, z]);
    const leaf = piece.part();
    const size = d.between(0.06, 0.13);
    leaf.solid(plane({ width: size, height: size * 1.4 }), d.pick(colours), { finish: "foliage" });
    const speed = d.between(0.45, 0.9);
    const phase = d.between(0, 12);
    const sway = d.between(0.4, 1.1);
    const drop = d.between(6, 10);
    d.onPose((seconds) => {
      const t = ((seconds * speed + phase) % drop) / drop;
      const y = (1 - t) * drop;
      leaf.hinge.position.set(
        wind * t * 3.2 + Math.sin(seconds * 2.1 + phase) * sway,
        y,
        Math.cos(seconds * 1.5 + phase) * 0.4,
      );
      leaf.body.rotation.set(
        seconds * 1.9 + phase,
        seconds * 2.4 + phase,
        Math.sin(seconds * 2.6 + phase) * 0.9,
      );
    });
  }
}

/** Adds the visual particles and lightning effects for `weather` to `d`. */
export function applyWeather(
  d: Diorama,
  weather: Weather,
  {
    height = () => 0,
    mistColour = linear("#9cb4c8"),
    wind = d.random() < 0.5 ? -1 : 1,
  }: { height?: (x: number, z: number) => number; mistColour?: Vec3; wind?: -1 | 1 } = {},
) {
  switch (weather) {
    case "mist": {
      groundMist(d, { height, colour: mistColour, wind });
      break;
    }
    case "rain": {
      rainStreaks(d, { storm: false, wind });
      groundMist(d, { height, colour: mistColour, count: 5, wind });
      break;
    }
    case "storm": {
      rainStreaks(d, { storm: true, wind });
      lightningSkyFlash(d);
      groundMist(d, { height, colour: mistColour, count: 6, wind });
      break;
    }
    default: {
      break;
    }
  }
}
