export interface AudioWorkerTask {
  type: "import";
  blob: Blob;
}

export interface AudioWorkerResult {
  type: "import";
  /** The audio as stored: re-encoded as Opus, or the original where this browser can't encode Opus. */
  blob: Blob;
  /** Whole milliseconds. */
  duration: number;
}
