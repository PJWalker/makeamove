import type { Graphics } from "pixi.js";
import type { ConditionLook } from "../conditionLooks";
import { arch } from "../ease";
import type { Point } from "../grid";
import { scatter } from "./strikes";
import { flat } from "./style";

/** A token on screen: its middle, radius and a number of its own. */
interface On {
  at: Point;
  r: number;
  seed: number;
}

/** Something drifting up from a token, over and over: `draw` gets where it is and how strong. */
function drift(
  { at, r, seed }: On,
  time: number,
  o: { count: number; seconds: number; rise: number },
  draw: (p: Point, alpha: number, i: number) => void,
) {
  for (let i = 0; i < o.count; i++) {
    const turn = time / o.seconds + i / o.count;
    const q = turn - Math.floor(turn);
    const x = (scatter(seed + Math.floor(turn), i) - 0.5) * 1.5 * r;
    draw({ x: at.x + x, y: at.y + r * 0.5 - q * r * o.rise }, arch(q), i);
  }
}

function heart(g: Graphics, { x, y }: Point, s: number, alpha: number) {
  g.moveTo(x, y + s)
    .bezierCurveTo(x - s * 1.6, y - s * 0.1, x - s * 0.7, y - s * 1.2, x, y - s * 0.35)
    .bezierCurveTo(x + s * 0.7, y - s * 1.2, x + s * 1.6, y - s * 0.1, x, y + s)
    .fill({ color: 0xff_6f_a8, alpha });
}

/** Draw how a condition shows on a token, at `time` in seconds. */
export default function drawConditionLook(g: Graphics, look: ConditionLook, on: On, time: number) {
  const { at, r } = on;
  switch (look) {
    case "poisoned": {
      drift(on, time, { count: 5, seconds: 2.4, rise: 1.6 }, (p, alpha, i) => {
        g.circle(p.x, p.y, r * (0.07 + 0.04 * (i % 3)))
          .fill({ color: 0x7a_c9_43, alpha: 0.6 * alpha })
          .stroke({ color: 0xd3_f5_9a, width: 1.5, alpha });
      });
      return;
    }
    case "burning": {
      drift(on, time, { count: 9, seconds: 1, rise: 1.7 }, ({ x, y }, alpha, i) => {
        const s = r * 0.16 * alpha;
        const colour = i % 2 ? 0xff_c2_4a : 0xff_6a_1f;
        g.poly([x - s, y, x, y - s * 2.4, x + s, y, x, y + s]).fill({ color: colour, alpha });
      });
      return;
    }
    case "bleeding": {
      drift(on, time, { count: 3, seconds: 1.6, rise: -0.7 }, ({ x, y }, alpha) => {
        const s = r * 0.08;
        g.poly([x - s, y, x, y - s * 2.2, x + s, y]).fill({ color: 0xc4_2b_2b, alpha });
        g.circle(x, y, s).fill({ color: 0xc4_2b_2b, alpha });
      });
      return;
    }
    case "blessed": {
      drift(on, time, { count: 5, seconds: 2.2, rise: 1.5 }, ({ x, y }, alpha) => {
        const s = r * 0.11 * alpha;
        const w = s * 0.25;
        g.poly([
          x,
          y - s,
          x + w,
          y - w,
          x + s,
          y,
          x + w,
          y + w,
          x,
          y + s,
          x - w,
          y + w,
          x - s,
          y,
          x - w,
          y - w,
        ]) // prettier-ignore
          .fill({ color: 0xff_e0_7a, alpha });
      });
      return;
    }
    case "charmed": {
      drift(on, time, { count: 3, seconds: 2.4, rise: 1.7 }, (p, alpha) => {
        heart(g, p, r * 0.12, alpha);
      });
      return;
    }
    case "sleeping": {
      for (let i = 0; i < 3; i++) {
        const turn = time / 2.7 + i / 3;
        const q = turn - Math.floor(turn);
        const s = r * (0.1 + 0.13 * q);
        const x = at.x + r * (0.45 + 0.4 * q) + Math.sin(q * 6) * r * 0.06;
        const y = at.y - r * (0.5 + 0.9 * q);
        for (const [colour, width] of [
          [0x14_16_1c, s * 0.75],
          [0xff_ff_ff, s * 0.35],
        ] as const)
          g.moveTo(x - s, y - s)
            .lineTo(x + s, y - s)
            .lineTo(x - s, y + s)
            .lineTo(x + s, y + s)
            .stroke({ color: colour, width, alpha: arch(q), join: "round", cap: "round" });
      }
      return;
    }
    case "stunned": {
      // Stars going round over its head.
      for (let i = 0; i < 4; i++) {
        const angle = time * 2.6 + (i * Math.PI) / 2;
        const depth = 0.7 + 0.3 * Math.sin(angle);
        const x = at.x + Math.cos(angle) * r * 0.75;
        const y = at.y - r * 0.72 + Math.sin(angle) * r * 0.22;
        g.star(x, y, 5, r * 0.13 * depth, r * 0.055 * depth, angle)
          .fill({ color: 0xff_dd_5c, alpha: depth })
          .stroke({ color: 0x6b_4a_10, width: 1, alpha: depth });
      }
      return;
    }
    case "frightened": {
      // Shivering lines either side.
      const shake = Math.sin(time * 22) * r * 0.03;
      for (const side of [-1, 1])
        for (let i = 0; i < 2; i++) {
          const x = at.x + side * r * (1.12 + 0.16 * i) + shake;
          const pts = [-0.4, -0.13, 0.13, 0.4].map((k, n) => ({
            x: x + (n % 2 ? 1 : -1) * r * 0.05,
            y: at.y + k * r * (1 - 0.25 * i),
          }));
          g.poly(flat(pts), false).stroke({ color: 0xc9_b8_ff, width: 2.5, alpha: 0.85 });
        }
      return;
    }
    case "frozen": {
      // Ice over it, with a slow gleam.
      const gleam = 0.5 + 0.5 * Math.sin(time * 1.5 + on.seed);
      g.circle(at.x, at.y, r * 1.02)
        .fill({ color: 0x9f_dc_ff, alpha: 0.2 + 0.08 * gleam })
        .stroke({ color: 0xe2_f6_ff, width: 2.5, alpha: 0.6 + 0.3 * gleam });
      for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * Math.PI * 2 + scatter(on.seed, i);
        const tip = r * (1.12 + 0.18 * scatter(on.seed, i + 7));
        const pts = [
          [angle - 0.13, r * 0.96],
          [angle, tip],
          [angle + 0.13, r * 0.96],
        ].map(([a, d]) => ({ x: at.x + Math.cos(a!) * d!, y: at.y + Math.sin(a!) * d! }));
        g.poly(flat(pts)).fill({ color: 0xe2_f6_ff, alpha: 0.85 });
      }
      return;
    }
    case "rooted": {
      // Bonds that tighten and ease.
      const pull = 1 + 0.03 * Math.sin(time * 2.4);
      for (const tilt of [-0.45, 0.45]) {
        const x = Math.cos(tilt) * r * pull;
        const y = Math.sin(tilt) * r * pull;
        for (const [colour, width] of [
          [0x3b_2a_16, r * 0.17],
          [0xb8_94_5c, r * 0.1],
        ] as const)
          g.moveTo(at.x - x, at.y - y)
            .lineTo(at.x + x, at.y + y)
            .stroke({ color: colour, width, cap: "round" });
      }
      return;
    }
    case "invisible": {
      // The token itself is drawn see-through; this is only a shimmer round it.
      const angle = time * 1.3;
      const round = r * 1.05;
      // Started where it begins, or it's joined to whatever was drawn before it.
      g.moveTo(at.x + round * Math.cos(angle), at.y + round * Math.sin(angle));
      g.arc(at.x, at.y, round, angle, angle + 1.4).stroke({
        color: 0xff_ff_ff,
        width: 2,
        alpha: 0.5,
      });
    }
  }
}
