import { vi } from "vite-plus/test";

// The lobby's 3D backdrop isn't what these tests are about, and every one of them starts in the lobby:
// leave it dark, as it is without a GPU.
vi.mock(import("../src/lobby/backdropCamera"), async (original) => ({
  ...(await original()),
  softwareRendered: () => true,
}));
