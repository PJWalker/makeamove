import { useRef, useState } from "react";
import { importAudio } from "../media/audio";
import type { ImportedAudio } from "../media/audio";

/** A file's name without its extension, as a track or sound's name. */
export const nameOf = (file: File) => file.name.replace(/\.[^.]+$/, "") || "Untitled";

/** A hidden file picker for audio, and a way to open it. */
export function useAudioFiles(onFile: (file: File, audio: ImportedAudio) => void) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const add = async (file: File) => {
    try {
      onFile(file, await importAudio(file));
    } catch (error_) {
      setError(`${file.name}: ${error_ instanceof Error ? error_.message : "can’t be used"}`);
    }
  };
  const picker = (
    <input
      ref={inputRef}
      type="file"
      accept="audio/*"
      multiple
      hidden
      onChange={(event) => {
        const files = [...(event.currentTarget.files ?? [])];
        event.currentTarget.value = "";
        setError(null);
        for (const file of files) void add(file);
      }}
    />
  );
  return {
    picker,
    error,
    choose: () => inputRef.current?.click(),
  };
}
