/* eslint-disable @typescript-eslint/no-magic-numbers */
import { paintedBoulder, paintedPanel, paintedTube } from "./envSculpt";
import { BONE, BRONZE, DARK_STEEL, GOLD, palette, STEEL, WOOD } from "./sculpt";
import type { Sculptor } from "./sculpt";
import { add, hex, scale } from "./splat";
import type { Vec3 } from "./splat";

/*
 * Things that turn up now and then where they've no business being: a chest
 * of gold on a mountain, a suit of armour in a forest, a ring of glowing
 * mushrooms in a castle. Each is built from crisp, form-aligned strokes.
 */

function chest(sculpt: Sculptor, at: Vec3) {
  const { random, spread, speck } = sculpt;
  const lean = random() * 0.5;
  paintedBoulder(sculpt, {
    centre: add(at, [0, 0.2, 0]),
    radii: [0.4, 0.2, 0.26],
    colour: WOOD,
    vary: 0.18,
    detail: 1.1,
  });
  for (const side of [-0.3, 0, 0.3]) {
    paintedTube(sculpt, {
      from: add(at, [side, 0, 0.27]),
      to: add(at, [side, 0.4, 0.27]),
      radii: [0.024, 0.024],
      colour: DARK_STEEL,
    });
  }
  paintedPanel(sculpt, {
    centre: add(at, [0, 0.5 + lean * 0.18, -0.28]),
    axes: [
      [1, 0, 0],
      [0, 0.85, 0.52],
    ],
    size: [0.38, 0.18],
    normal: [0, -0.52, 0.85],
    colour: WOOD,
    grain: "across",
    vary: 0.16,
  });
  paintedBoulder(sculpt, {
    centre: add(at, [0, 0.4, 0]),
    radii: [0.34, 0.08, 0.2],
    colour: GOLD,
    vary: 0.24,
  });
  for (let coin = 0; coin < 14; coin++) {
    speck(
      add(at, [spread(0.65), 0.025, 0.32 + random() * 0.45]),
      [0.036, 0.01, 0.036],
      GOLD,
      0.92,
      {
        lit: true,
      },
    );
  }
}

export function armour(sculpt: Sculptor, at: Vec3) {
  const on = (p: Vec3) => add(at, p);
  for (const leg of [-1, 1]) {
    paintedTube(sculpt, {
      from: on([leg * 0.1, 0, 0]),
      to: on([leg * 0.1, 0.85, 0]),
      radii: [0.07, 0.08],
      colour: STEEL,
      gradient: [0.8, 1.12],
    });
  }
  paintedBoulder(sculpt, {
    centre: on([0, 1.2, 0]),
    radii: [0.24, 0.32, 0.16],
    colour: STEEL,
    detail: 1.1,
  });
  for (const arm of [-1, 1]) {
    paintedBoulder(sculpt, {
      centre: on([arm * 0.27, 1.44, 0]),
      radii: [0.1, 0.09, 0.1],
      colour: STEEL,
    });
    paintedTube(sculpt, {
      from: on([arm * 0.28, 1.4, 0]),
      to: on([arm * 0.32, 0.88, 0.04]),
      radii: [0.06, 0.048],
      colour: STEEL,
    });
  }
  paintedBoulder(sculpt, {
    centre: on([0, 1.68, 0]),
    radii: [0.12, 0.15, 0.13],
    colour: STEEL,
    detail: 1.15,
  });
  paintedTube(sculpt, {
    from: on([-0.12, 1.56, 0.08]),
    to: on([0.12, 1.56, 0.08]),
    radii: [0.025, 0.025],
    colour: BRONZE,
  });
  paintedTube(sculpt, {
    from: on([0.36, 0, 0.1]),
    to: on([0.36, 2.3, 0.1]),
    radii: [0.02, 0.02],
    colour: WOOD,
  });
  paintedTube(sculpt, {
    from: on([0.36, 2.3, 0.1]),
    to: on([0.36, 2.58, 0.1]),
    radii: [0.05, 0.004],
    colour: STEEL,
  });
}

function bones(sculpt: Sculptor, at: Vec3) {
  const { random, spread } = sculpt;
  paintedBoulder(sculpt, {
    centre: add(at, [0, 0.1, 0]),
    radii: [0.12, 0.11, 0.13],
    colour: BONE,
    vary: 0.12,
  });
  for (let bone = 0; bone < 5; bone++) {
    const from = add(at, [spread(0.75), 0.03, spread(0.55)]);
    const angle = random() * Math.PI;
    paintedTube(sculpt, {
      from,
      to: add(from, [Math.cos(angle) * 0.4, 0.01, Math.sin(angle) * 0.4]),
      radii: [0.028, 0.022],
      colour: BONE,
    });
  }
}

function sword(sculpt: Sculptor, at: Vec3) {
  const { spread } = sculpt;
  const hilt = add(at, [spread(0.15), 0.92, spread(0.1)]);
  paintedTube(sculpt, {
    from: add(at, [0, -0.1, 0]),
    to: hilt,
    radii: [0.01, 0.032],
    colour: hex("#b0b6c0"),
    columns: 1,
    widthScale: 1.2,
  });
  paintedTube(sculpt, {
    from: add(hilt, [-0.16, 0, 0]),
    to: add(hilt, [0.16, 0, 0]),
    radii: [0.022, 0.022],
    colour: BRONZE,
  });
  paintedTube(sculpt, {
    from: hilt,
    to: add(hilt, [0, 0.2, 0]),
    radii: [0.022, 0.02],
    colour: hex("#3e2a1a"),
  });
  paintedBoulder(sculpt, {
    centre: add(hilt, [0, 0.24, 0]),
    radii: [0.038, 0.038, 0.038],
    colour: GOLD,
  });
}

function barrel(sculpt: Sculptor, at: Vec3) {
  paintedTube(sculpt, {
    from: at,
    to: add(at, [0, 0.82, 0]),
    radii: [0.29, 0.29],
    colour: WOOD,
    folds: 10,
    vary: 0.18,
    gradient: [0.82, 1.08],
  });
  for (const band of [0.14, 0.68]) {
    paintedTube(sculpt, {
      from: add(at, [0, band, 0]),
      to: add(at, [0, band + 0.045, 0]),
      radii: [0.305, 0.305],
      colour: DARK_STEEL,
    });
  }
}

function mushrooms(sculpt: Sculptor, at: Vec3) {
  const { random, spread, pick, speck } = sculpt;
  const glow = pick(palette(["#4ad8c8", "#7ab4ff", "#c89aff"]));
  for (let index = 0; index < 8; index++) {
    const angle = (index / 8) * Math.PI * 2 + spread(0.2);
    const foot = add(at, [Math.cos(angle) * 0.6, 0, Math.sin(angle) * 0.6]);
    const tall = 0.07 + random() * 0.13;
    paintedTube(sculpt, {
      from: foot,
      to: add(foot, [0, tall, 0]),
      radii: [0.016, 0.02],
      colour: BONE,
      columns: 1,
    });
    speck(add(foot, [0, tall + 0.02, 0]), [0.055, 0.02, 0.055], scale(glow, 0.65), 0.85);
  }
}

function signpost(sculpt: Sculptor, at: Vec3) {
  const { random } = sculpt;
  const top = add(at, [0, 1.85, 0]);
  paintedTube(sculpt, { from: at, to: top, radii: [0.055, 0.048], colour: WOOD });
  for (let arm = 0; arm < 2; arm++) {
    const high = add(top, [0, -0.22 - arm * 0.32, 0]);
    const angle = random() * Math.PI * 2;
    paintedTube(sculpt, {
      from: high,
      to: add(high, [Math.cos(angle) * 0.62, 0, Math.sin(angle) * 0.62]),
      radii: [0.08, 0.055],
      colour: hex("#8a6a42"),
      folds: 2,
    });
  }
}

const STRAYS = [chest, armour, bones, sword, barrel, mushrooms, signpost];

export function strays(sculpt: Sculptor, place: () => Vec3) {
  const { random } = sculpt;
  if (random() > 0.3) return;
  const thing = STRAYS[Math.floor(random() * STRAYS.length)] ?? chest;
  thing(sculpt, place());
}
