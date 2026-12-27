/* eslint-disable @typescript-eslint/no-magic-numbers */
import { celMaterial } from "./celBits";
import { setWind } from "./wind";
import type { Wind } from "./wind";
import { linear } from "./kit";
import type { Materials, Piece, Vec3 } from "./kit";

/*
 * What brings the party to life: how they breathe, shift their weight and
 * glance about, and how the wind takes their cloaks and hair.
 */

export type Hold = "none" | "torch" | "weapon";

export const LEATHER = linear("#5a3a26");

/** Gives a head part slow, natural curiosity: glancing into the scene, and subtly tracking `d.gazeTarget` when something catches attention. */
export function lookAround(head: Piece, { span = 0.24, speed = 0.42 } = {}) {
  const d = head.diorama;
  const phase = d.between(0, 6);
  const nod = d.between(0, 6);
  d.onPose((seconds) => {
    let biasY = 0;
    let biasX = 0;
    const focus = d.gazeTarget;
    if (focus) {
      const ownerBody = head.hinge.parent;
      const ownerHinge = ownerBody?.parent;
      if (ownerBody && ownerHinge) {
        const dx = focus[0] - ownerHinge.position.x;
        const dy = focus[1] - (ownerHinge.position.y + head.hinge.position.y);
        const dz = focus[2] - ownerHinge.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.6) {
          // Characters face -z by default, so yaw 0 looks down -z.
          const worldYaw = Math.atan2(-dx, -dz);
          let rel = worldYaw - ownerBody.rotation.y;
          while (rel > Math.PI) rel -= Math.PI * 2;
          while (rel < -Math.PI) rel += Math.PI * 2;
          biasY = Math.max(-0.55, Math.min(0.55, rel)) * 0.55;
          biasX = Math.max(-0.22, Math.min(0.28, Math.atan2(dy, dist))) * 0.45;
        }
      }
    }
    head.body.rotation.y =
      biasY +
      Math.sin(seconds * speed + phase) * span +
      Math.sin(seconds * speed * 2.1 + phase * 1.7) * span * 0.28;
    head.body.rotation.x = biasX + Math.sin(seconds * speed * 1.3 + nod) * 0.055;
  });
}

/** Breathing, gentle weight shift from foot to foot, and subtle torso turn. */
export function alive(piece: Piece) {
  piece.moving();
  const d = piece.diorama;
  const phase = d.between(0, 6);
  const baseYaw = piece.body.rotation.y;
  d.onPose((seconds) => {
    piece.body.scale.y = 1 + Math.sin(seconds * 1.65 + phase) * 0.013;
    piece.body.rotation.z = Math.sin(seconds * 0.62 + phase) * 0.022;
    piece.body.rotation.y = baseYaw + Math.sin(seconds * 0.38 + phase * 1.3) * 0.045;
  });
}

/**
 * A part held at its pivot and blown about from there, such as a cloak: its
 * folds run and snap in the shader, while the whole of it lifts and falls.
 */
export function windblown(
  parent: Piece,
  at: Vec3,
  { lift = 0.1, ...wind }: Wind & { lift?: number },
): Piece {
  const d = parent.diorama;
  const materials: Partial<Materials> = {
    velvet: d.adopt(celMaterial("velvet", wind)),
    metal: d.adopt(celMaterial("metal", wind)),
    satin: d.adopt(celMaterial("satin", wind)),
  };
  const part = parent.part(at, materials);
  const phase = d.between(0, 40);
  d.onPose((seconds) => {
    for (const material of Object.values(materials)) setWind(material, wind, seconds + phase);
    const gust = Math.sin((seconds + phase) * 0.55) * 0.5 + 0.5;
    part.body.rotation.x = gust * lift + Math.sin(seconds * 1.7 + phase) * lift * 0.2;
    part.body.rotation.z = Math.sin(seconds * 0.9 + phase) * lift * 0.35;
  });
  return part;
}
