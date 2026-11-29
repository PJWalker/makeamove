/* eslint-disable @typescript-eslint/no-magic-numbers */
import { BONE, BRONZE, DARK_STEEL, GOLD, palette, STEEL, WOOD } from "./sculpt";
import type { Sculptor } from "./sculpt";
import { add, hex, scale } from "./splat";
import type { Vec3 } from "./splat";

/*
 * Things that turn up now and then where they've no business being: a chest
 * of gold on a mountain, a suit of armour in a forest, a ring of glowing
 * mushrooms in a castle. Each is set down at a place on the ground.
 */

/** A chest, its lid thrown open, gold heaped in it and spilling out. */
function chest({ random, spread, ellipsoid, tube }: Sculptor, at: Vec3) {
  const lean = random() * 0.6;
  ellipsoid(add(at, [0, 0.2, 0]), [0.4, 0.2, 0.26], WOOD, { vary: 0.2 });
  for (const side of [-0.3, 0, 0.3]) {
    tube(add(at, [side, 0, 0.27]), add(at, [side, 0.4, 0.27]), [0.025, 0.025], DARK_STEEL);
  }
  ellipsoid(add(at, [0, 0.5 + lean * 0.2, -0.3]), [0.4, 0.2, 0.05], WOOD, { vary: 0.2 });
  ellipsoid(add(at, [0, 0.4, 0]), [0.34, 0.07, 0.2], GOLD, { vary: 0.3 });
  for (let coin = 0; coin < 30; coin++) {
    ellipsoid(add(at, [spread(0.8), 0.02, 0.35 + random() * 0.5]), [0.04, 0.008, 0.04], GOLD, {
      vary: 0.3,
    });
  }
}

/** A suit of armour standing empty, a spear at its side. */
export function armour({ ellipsoid, tube }: Sculptor, at: Vec3) {
  const on = (p: Vec3) => add(at, p);
  for (const leg of [-1, 1])
    tube(on([leg * 0.1, 0, 0]), on([leg * 0.1, 0.85, 0]), [0.07, 0.08], STEEL);
  ellipsoid(on([0, 1.2, 0]), [0.24, 0.32, 0.16], STEEL);
  for (const arm of [-1, 1]) {
    tube(on([arm * 0.28, 1.42, 0]), on([arm * 0.32, 0.9, 0.04]), [0.06, 0.05], STEEL);
  }
  ellipsoid(on([0, 1.68, 0]), [0.12, 0.15, 0.13], STEEL);
  ellipsoid(on([0, 1.58, 0]), [0.13, 0.025, 0.14], BRONZE);
  tube(on([0.36, 0, 0.1]), on([0.36, 2.3, 0.1]), [0.02, 0.02], WOOD);
  tube(on([0.36, 2.3, 0.1]), on([0.36, 2.55, 0.1]), [0.05, 0.002], STEEL);
}

/** A skull and scattered bones. */
function bones({ random, spread, ellipsoid, tube }: Sculptor, at: Vec3) {
  ellipsoid(add(at, [0, 0.1, 0]), [0.12, 0.11, 0.13], BONE, { vary: 0.12 });
  for (let bone = 0; bone < 5; bone++) {
    const from = add(at, [spread(0.8), 0.03, spread(0.6)]);
    const angle = random() * Math.PI;
    tube(
      from,
      add(from, [Math.cos(angle) * 0.4, 0.01, Math.sin(angle) * 0.4]),
      [0.03, 0.025],
      BONE,
    );
  }
}

/** A sword driven into the ground, a little tilted. */
function sword({ spread, tube, ellipsoid }: Sculptor, at: Vec3) {
  const hilt = add(at, [spread(0.15), 0.9, spread(0.1)]);
  tube(add(at, [0, -0.1, 0]), hilt, [0.008, 0.03], hex("#b0b6c0"));
  tube(add(hilt, [-0.15, 0, 0]), add(hilt, [0.15, 0, 0]), [0.022, 0.022], BRONZE);
  tube(hilt, add(hilt, [0, 0.2, 0]), [0.022, 0.022], hex("#3e2a1a"));
  ellipsoid(add(hilt, [0, 0.24, 0]), [0.035, 0.035, 0.035], GOLD);
}

/** A barrel, bound in iron. */
function barrel({ tube }: Sculptor, at: Vec3) {
  tube(at, add(at, [0, 0.8, 0]), [0.3, 0.3], WOOD, { folds: 14, vary: 0.2 });
  for (const band of [0.12, 0.68]) {
    tube(add(at, [0, band, 0]), add(at, [0, band + 0.04, 0]), [0.31, 0.31], DARK_STEEL);
  }
}

/** A ring of pale mushrooms, glowing faintly. */
function mushrooms({ random, spread, pick, tube, speck }: Sculptor, at: Vec3) {
  const glow = pick(palette(["#4ad8c8", "#7ab4ff", "#c89aff"]));
  for (let index = 0; index < 9; index++) {
    const angle = (index / 9) * Math.PI * 2 + spread(0.2);
    const foot = add(at, [Math.cos(angle) * 0.6, 0, Math.sin(angle) * 0.6]);
    const tall = 0.06 + random() * 0.12;
    tube(foot, add(foot, [0, tall, 0]), [0.015, 0.02], BONE);
    speck(add(foot, [0, tall + 0.02, 0]), [0.05, 0.018, 0.05], scale(glow, 0.6), 0.8);
  }
}

/** A signpost, its arms pointing off somewhere else entirely. */
function signpost({ random, tube }: Sculptor, at: Vec3) {
  const top = add(at, [0, 1.8, 0]);
  tube(at, top, [0.05, 0.045], WOOD);
  for (let arm = 0; arm < 2; arm++) {
    const high = add(top, [0, -0.2 - arm * 0.3, 0]);
    const angle = random() * Math.PI * 2;
    tube(
      high,
      add(high, [Math.cos(angle) * 0.6, 0, Math.sin(angle) * 0.6]),
      [0.08, 0.06],
      hex("#8a6a42"),
      {
        folds: 2,
      },
    );
  }
}

const STRAYS = [chest, armour, bones, sword, barrel, mushrooms, signpost];

/** Now and then, sets something down at `place` that doesn't belong in the scene. */
export function strays(sculpt: Sculptor, place: () => Vec3) {
  const { random } = sculpt;
  if (random() > 0.3) return;
  const thing = STRAYS[Math.floor(random() * STRAYS.length)] ?? chest;
  thing(sculpt, place());
}
