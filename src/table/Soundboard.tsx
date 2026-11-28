import { useState } from "react";
import type { Campaign } from "../campaign/campaign";
import { soundEffectsOf } from "../features/sound/music";
import type { SoundEffectView } from "../features/sound/music";
import { useQuery } from "../ui/useQuery";
import { Button } from "../ui/Button";
import { CommitInput } from "../ui/CommitInput";
import { List } from "../ui/List";
import { IconAdd, IconDelete } from "../ui/icons";
import { useCampaign } from "../workspace/campaignContext";
import {
  addSoundEffectCommand,
  deleteSoundEffectCommand,
  playSoundEffect,
  updateSoundEffectCommand,
} from "../workspace/commands/sound";
import { nameOf, useAudioFiles } from "./useAudioFiles";

/* The GM's soundboard: a pad per sound, played for everyone at a click; Edit names, levels and removes them. */

export function Soundboard({ campaign }: { campaign: Campaign }) {
  const context = useCampaign();
  const effects = useQuery(campaign.soundboard, () => soundEffectsOf(campaign));
  const [editing, setEditing] = useState(false);
  const files = useAudioFiles((file, audio) => {
    context.execute(addSoundEffectCommand, { name: nameOf(file), audio });
  });
  return (
    <section className="sound-section" aria-label="Soundboard">
      <h3 className="sound-heading">
        Soundboard
        {files.picker}
        <Button
          variant="ghost"
          icon={IconAdd}
          onClick={() => {
            files.choose();
          }}
        >
          Add Sounds
        </Button>
        {effects.length > 0 && (
          <Button
            variant="ghost"
            pressed={editing}
            onClick={() => {
              setEditing(!editing);
            }}
          >
            {editing ? "Done" : "Edit"}
          </Button>
        )}
      </h3>
      {files.error && <p className="sound-error">{files.error}</p>}
      {effects.length === 0 && (
        <p className="muted sound-empty">Add short sounds here to play for everyone at a click.</p>
      )}
      {editing ? (
        <List label="Soundboard">
          {effects.map((effect) => (
            <EffectEditor key={effect.id} effect={effect} />
          ))}
        </List>
      ) : (
        <div className="soundboard">
          {effects.map((effect) => (
            <Button
              key={effect.id}
              className="soundboard-pad"
              data-tip="Play for everyone"
              onClick={() => context.execute(playSoundEffect, { id: effect.id })}
            >
              {effect.name}
            </Button>
          ))}
        </div>
      )}
    </section>
  );
}

function EffectEditor({ effect }: { effect: SoundEffectView }) {
  const context = useCampaign();
  return (
    <li className="list-row sound-effect-edit">
      <CommitInput
        value={effect.name}
        aria-label="Sound name"
        onCommit={(name) => {
          if (name) context.execute(updateSoundEffectCommand, { id: effect.id, name });
        }}
      />
      <input
        type="range"
        min={0}
        max={100}
        value={Math.round(effect.volume * 100)}
        aria-label={`${effect.name} volume`}
        onChange={(e) => {
          context.execute(updateSoundEffectCommand, {
            id: effect.id,
            volume: Number(e.currentTarget.value) / 100,
          });
        }}
      />
      <Button
        variant="icon"
        icon={IconDelete}
        label="Delete Sound"
        onClick={() => context.execute(deleteSoundEffectCommand, { id: effect.id })}
      />
    </li>
  );
}
