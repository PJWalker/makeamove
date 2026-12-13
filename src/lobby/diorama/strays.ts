/* eslint-disable @typescript-eslint/no-magic-numbers */
import { icosahedron } from "./polyhedra";
import { box, cylinder, sphere, torus } from "./solids";
import type { Diorama } from "./diorama";
import { linear, shade } from "./kit";
import type { Piece, Vec3 } from "./kit";
import { lumpy } from "./props";
import { mushroom } from "./trees";

/*
 * Things left lying where they have no business being: a chest, some armour,
 * old bones, a sword in a stone, a barrel, a ring of toadstools, a signpost.
 */

/** A brass-bound chest, its lid open on gold. */
function chest(piece: Piece) {
  const d = piece.diorama;
  const wood = linear("#7a4a2a");
  const brass = linear("#d8a83a");
  piece.solid(box({ width: 0.8, height: 0.45, depth: 0.5 }), wood, { at: [0, 0.22, 0] });
  for (const x of [-0.3, 0.3])
    piece.solid(box({ width: 0.06, height: 0.47, depth: 0.52 }), brass, { at: [x, 0.22, 0] });
  piece.solid(
    cylinder({
      radiusTop: 0.25,
      radiusBottom: 0.25,
      height: 0.8,
      radialSegments: 10,
      heightSegments: 1,
      openEnded: false,
      thetaStart: 0,
      thetaLength: Math.PI,
    }),
    wood,
    {
      at: [0, 0.5, -0.2],
      turn: [-1.1, 0, Math.PI / 2],
    },
  );
  for (let coin = 0; coin < 10; coin++) {
    piece.solid(
      cylinder({ radiusTop: 0.05, radiusBottom: 0.05, height: 0.015, radialSegments: 8 }),
      shade(linear("#f0c040"), d.between(-0.2, 0.3)),
      {
        at: [d.between(-0.32, 0.32), 0.46 + d.random() * 0.05, d.between(-0.18, 0.18)],
        turn: [d.between(-0.5, 0.5), 0, d.between(-0.5, 0.5)],
      },
    );
  }
}

/** An empty suit of armour, standing. */
function armour(piece: Piece) {
  const steel = linear("#9aa4b4");
  piece.solid(
    cylinder({ radiusTop: 0.04, radiusBottom: 0.04, height: 0.9, radialSegments: 5 }),
    linear("#4a3a2a"),
    {
      at: [0, 0.45, -0.08],
    },
  );
  piece.solid(
    cylinder({ radiusTop: 0.24, radiusBottom: 0.2, height: 0.55, radialSegments: 8 }),
    steel,
    { at: [0, 1.15, 0] },
  );
  for (const x of [-0.27, 0.27])
    piece.solid(sphere({ radius: 0.13, widthSegments: 8, heightSegments: 6 }), shade(steel, -0.3), {
      at: [x, 1.38, 0],
    });
  piece.solid(sphere({ radius: 0.15, widthSegments: 10, heightSegments: 8 }), steel, {
    at: [0, 1.6, 0],
  });
  piece.solid(box({ width: 0.2, height: 0.03, depth: 0.05 }), linear("#1a1a22"), {
    at: [0, 1.6, 0.14],
  });
  for (const x of [-0.1, 0.1])
    piece.solid(
      cylinder({ radiusTop: 0.07, radiusBottom: 0.06, height: 0.8, radialSegments: 6 }),
      shade(steel, -0.2),
      { at: [x, 0.45, 0] },
    );
}

/** A heap of old bones and a skull. */
function bones(piece: Piece) {
  const d = piece.diorama;
  const bone = linear("#e6dcc4");
  piece.solid(sphere({ radius: 0.14, widthSegments: 10, heightSegments: 8 }), bone, {
    at: [0, 0.12, 0],
    size: [1, 0.9, 1.1],
  });
  for (const x of [-0.05, 0.05])
    piece.solid(sphere({ radius: 0.035, widthSegments: 6, heightSegments: 5 }), linear("#2a2420"), {
      at: [x, 0.14, 0.12],
    });
  for (let index = 0; index < 5; index++) {
    piece.solid(
      cylinder({
        radiusTop: 0.025,
        radiusBottom: 0.025,
        height: d.between(0.3, 0.5),
        radialSegments: 5,
      }),
      bone,
      {
        at: [d.between(-0.4, 0.4), 0.03, d.between(-0.3, 0.2)],
        turn: [Math.PI / 2, d.between(0, 3), 0],
      },
    );
  }
}

/** A sword stood point-down in the ground. */
function sword(piece: Piece) {
  piece.solid(box({ width: 0.08, height: 0.9, depth: 0.02 }), linear("#c8d0dc"), {
    at: [0, 0.4, 0],
  });
  piece.solid(box({ width: 0.36, height: 0.05, depth: 0.06 }), linear("#c89a3a"), {
    at: [0, 0.86, 0],
  });
  piece.solid(
    cylinder({ radiusTop: 0.025, radiusBottom: 0.025, height: 0.2, radialSegments: 5 }),
    linear("#5a2a1a"),
    { at: [0, 0.98, 0] },
  );
  piece.solid(sphere({ radius: 0.04, widthSegments: 6, heightSegments: 5 }), linear("#c89a3a"), {
    at: [0, 1.1, 0],
  });
  piece.solid(
    lumpy(icosahedron({ radius: 0.25, detail: 3 }), 0.2, { seed: 7 }),
    linear("#6a6270"),
    {
      at: [0, 0.05, 0],
      size: [1.4, 0.5, 1.1],
    },
  );
}

/** A barrel, hooped. */
function barrel(piece: Piece) {
  piece.solid(
    cylinder({ radiusTop: 0.26, radiusBottom: 0.26, height: 0.7, radialSegments: 10 }),
    linear("#8a5a32"),
    {
      at: [0, 0.35, 0],
      size: [1, 1, 1],
    },
  );
  piece.solid(sphere({ radius: 0.3, widthSegments: 10, heightSegments: 6 }), linear("#8a5a32"), {
    at: [0, 0.35, 0],
    size: [1, 1.05, 1],
  });
  for (const y of [0.12, 0.58])
    piece.solid(
      torus({ radius: 0.285, tube: 0.02, radialSegments: 4, tubularSegments: 16 }),
      linear("#3a3438"),
      {
        at: [0, y, 0],
        turn: [Math.PI / 2, 0, 0],
      },
    );
}

/** A ring of glowing mushrooms. */
function fairyRing(piece: Piece) {
  const d = piece.diorama;
  const caps = [linear("#7af0d0"), linear("#b08aff")];
  for (let index = 0; index < 9; index++) {
    const angle = (index / 9) * Math.PI * 2;
    mushroom(piece, [Math.cos(angle) * 0.6, 0, Math.sin(angle) * 0.45], {
      cap: d.pick(caps),
      size: d.between(0.8, 1.4),
      glows: true,
    });
  }
}

/** A signpost, its arms pointing every which way. */
function signpost(piece: Piece) {
  const d = piece.diorama;
  const wood = linear("#7a5a3a");
  piece.solid(box({ width: 0.08, height: 1.6, depth: 0.08 }), wood, { at: [0, 0.8, 0] });
  for (let arm = 0; arm < 3; arm++) {
    piece.solid(box({ width: 0.6, height: 0.14, depth: 0.03 }), shade(wood, d.between(-0.2, 0.2)), {
      at: [0, 1.4 - arm * 0.22, 0.05],
      turn: [0, d.between(-0.8, 0.8), d.between(-0.1, 0.1)],
    });
  }
}

const STRAYS = [chest, armour, bones, sword, barrel];
/** Strays that need earth to grow in or stand in. */
const ROOTED = [fairyRing, signpost];

/** Now and then, something stands where it has no business being; `place` says where, and `soil` whether the floor is earth. */
export default function strays(d: Diorama, place: () => Vec3, { soil = false } = {}) {
  if (d.random() < 0.35) return;
  const piece = d.piece(place());
  piece.body.rotation.y = d.between(-0.6, 0.6);
  d.pick(soil ? [...STRAYS, ...ROOTED] : STRAYS)(piece);
}
