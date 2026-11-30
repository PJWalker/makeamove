import { describe, expect, it } from "vite-plus/test";
import seededRandom from "../../lib/seededRandom";
import {
  BOUNDS,
  cameraWork,
  GLIDE_SECONDS,
  pickShot,
  poseAt,
  SHOT_NAMES,
  SHOT_SECONDS,
} from "../cameraShot";
import type { Pose } from "../cameraShot";

const within = (value: number, [low, high]: readonly [number, number]) =>
  value >= low - 1e-9 && value <= high + 1e-9;

function inBounds({ eye, target, fov }: Pose) {
  return (
    within(eye[0], BOUNDS.x) &&
    within(eye[1], BOUNDS.y) &&
    within(eye[2], BOUNDS.z) &&
    within(fov, BOUNDS.fov) &&
    // Looking down the scene, the way it's sculpted to be seen.
    target[2] < eye[2] - 5
  );
}

describe("the camera's shots", () => {
  it("keeps every shot, all the way through, where the scenes are sculpted to be seen", () => {
    const random = seededRandom("bounds");
    for (let shot = 0; shot < 400; shot++) {
      const picked = pickShot(random);
      for (let step = 0; step <= 10; step++) {
        expect(inBounds(poseAt(picked, (SHOT_SECONDS * step) / 10)), picked.name).toBe(true);
      }
    }
  });

  it("never films two scenes in a row with the same move, and uses them all", () => {
    const random = seededRandom("variety");
    const seen = new Set<string>();
    let last: string | undefined;
    for (let shot = 0; shot < 200; shot++) {
      const { name } = pickShot(random, last);
      expect(name).not.toBe(last);
      seen.add(name);
      last = name;
    }
    expect([...seen].toSorted()).toEqual([...SHOT_NAMES].toSorted());
  });

  it("glides from one shot into the next rather than cutting", () => {
    const work = cameraWork(seededRandom("glide"));
    const first = work.next(undefined);
    const before = work.pose(first, 20, 100);
    const second = work.next(first.name, 100);
    expect(work.pose(second, 0, 100)).toEqual(before);
    const settled = work.pose(second, GLIDE_SECONDS, 100 + GLIDE_SECONDS);
    expect(settled).toEqual(poseAt(second, GLIDE_SECONDS));
  });
});
