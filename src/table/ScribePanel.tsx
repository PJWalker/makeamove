import type { Campaign } from "../campaign/campaign";
import { dismissIdea, forgetAll, forgetFact, setThreadResolved } from "../features/scribe/memory";
import type { ThreadView } from "../features/scribe/memory";
import type { Scribe, ScribeStatus } from "../features/scribe/scribe";
import type { VoiceStatus } from "../features/scribe/voice";
import type { ScribeStore } from "../features/scribe/schema";
import Button from "../ui/Button";
import { IconClose, IconMicrophone, IconScribe } from "../ui/icons";
import { useQuery } from "../ui/useQuery";
import { useCampaign } from "../workspace/campaignContext";

/*
 * The Scribe (features/scribe): what it suggests and remembers, and its
 * switches. Only the GM's device has one; the panel isn't offered to players.
 */

// eslint-disable-next-line import/prefer-default-export -- named, like the rest of the other panels
export function ScribePanel({ campaign }: { campaign: Campaign }) {
  const { scribe } = useCampaign();
  const memory = useQuery(campaign.vault)?.scribe;
  if (!scribe || !memory) return <p className="empty">Only the GM has Scribe.</p>;
  return <ScribeBody scribe={scribe} memory={memory} />;
}

/** How many of the GM's latest phrases to show. */
const HEARD_SHOWN = 30;

function ScribeBody({ scribe, memory }: { scribe: Scribe; memory: ScribeStore }) {
  const status = useQuery(scribe.status);
  const view = useQuery(scribe.view);
  const forgotten = view.threads.filter((t) => t.forgotten);
  const threads = view.threads.filter((t) => !t.forgotten);
  return (
    <div className="panel-scroll scribe-panel">
      <ScribeControls scribe={scribe} status={status} />
      {status.kind === "error" && <p className="scribe-error">{status.message}</p>}
      <section aria-label="Ideas">
        <h3>Complications</h3>
        {view.ideas.length > 0 ? (
          <ul className="scribe-list">
            {view.ideas.map((idea) => (
              <li key={idea.id} className="scribe-item">
                <span>{idea.text}</span>
                <Button
                  variant="icon"
                  icon={IconClose}
                  label="Dismiss"
                  onClick={() => {
                    dismissIdea(memory, idea.id);
                  }}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty">Nothing yet.</p>
        )}
      </section>
      {forgotten.length > 0 && (
        <section aria-label="Forgotten threads" className="scribe-forgotten">
          <h3>Forgotten threads</h3>
          <ThreadList threads={forgotten} memory={memory} />
        </section>
      )}
      <section aria-label="Plot threads">
        <h3>Plot threads</h3>
        {threads.length > 0 ? (
          <ThreadList threads={threads} memory={memory} />
        ) : (
          <p className="empty">None yet.</p>
        )}
      </section>
      <section aria-label="People, places and things">
        <h3>People, places and things</h3>
        {view.facts.length > 0 ? (
          <dl className="scribe-facts">
            {view.facts.map((f) => (
              <div key={f.id} className="scribe-item">
                <div>
                  <dt>{f.name}</dt>
                  <dd>{f.facts.join("; ")}</dd>
                </div>
                <Button
                  variant="icon"
                  icon={IconClose}
                  label={`Forget ${f.name}`}
                  onClick={() => {
                    forgetFact(memory, f.id);
                  }}
                />
              </div>
            ))}
          </dl>
        ) : (
          <p className="empty">None yet.</p>
        )}
      </section>
      {view.summary && (
        <section aria-label="The story so far">
          <h3>The story so far</h3>
          <p className="scribe-summary">{view.summary}</p>
        </section>
      )}
      {view.heard.length > 0 && (
        <details className="scribe-heard">
          <summary>What it heard you say ({view.heard.length})</summary>
          <ol>
            {view.heard.slice(-HEARD_SHOWN).map((l) => (
              <li key={l.at}>{l.text.replace(/^GM \(aloud\): /, "")}</li>
            ))}
          </ol>
        </details>
      )}
      <Button
        variant="danger"
        className="scribe-forget"
        onClick={() => {
          forgetAll(memory);
        }}
      >
        Forget Everything
      </Button>
    </div>
  );
}

function ThreadList({ threads, memory }: { threads: ThreadView[]; memory: ScribeStore }) {
  return (
    <ul className="scribe-list">
      {threads.map((t) => (
        <li key={t.id} className="scribe-item" data-resolved={t.resolved || undefined}>
          <span>{t.title}</span>
          <Button
            variant="ghost"
            onClick={() => {
              setThreadResolved(memory, t.id, !t.resolved);
            }}
          >
            {t.resolved ? "Reopen" : "Resolved"}
          </Button>
        </li>
      ))}
    </ul>
  );
}

const STATUS_TEXT: Record<ScribeStatus["kind"], string> = {
  checking: "Looking for Chrome's on-device model…",
  unavailable:
    "This browser can't run an on-device model. Scribe needs desktop Chrome with built-in AI.",
  downloadable: "Scribe runs on Chrome's on-device model, which needs a one-time download.",
  downloading: "Downloading the on-device model…",
  ready: "Ready.",
  thinking: "Thinking…",
  error: "Something went wrong.",
};

function ScribeControls({ scribe, status }: { scribe: Scribe; status: ScribeStatus }) {
  const watching = useQuery(scribe.watching);
  return (
    <div className="scribe-bar">
      <p className="scribe-status" aria-live="polite">
        {watching && status.kind === "ready" ? "Watching the table." : STATUS_TEXT[status.kind]}
        {status.kind === "downloading" && (
          <progress value={status.progress} max={1} aria-label="Model download" />
        )}
      </p>
      <div className="scribe-controls">
        <WatchButtons scribe={scribe} status={status} watching={watching} />
        <ListenButton scribe={scribe} />
      </div>
      <ListeningNote scribe={scribe} />
    </div>
  );
}

function watchLabel(watching: boolean, status: ScribeStatus) {
  if (watching) return "Stop Watching";
  return status.kind === "downloadable" ? "Download and Watch" : "Watch";
}

function WatchButtons({
  scribe,
  status,
  watching,
}: {
  scribe: Scribe;
  status: ScribeStatus;
  watching: boolean;
}) {
  if (status.kind === "unavailable" || status.kind === "checking") return null;
  return (
    <>
      <Button
        variant={watching ? "secondary" : "primary"}
        icon={IconScribe}
        pressed={watching}
        disabled={status.kind === "downloading"}
        onClick={() => {
          if (watching) scribe.pause();
          else void scribe.begin();
        }}
      >
        {watchLabel(watching, status)}
      </Button>
      {watching && status.kind === "ready" && (
        <Button
          variant="ghost"
          onClick={() => {
            void scribe.think();
          }}
        >
          Look Now
        </Button>
      )}
    </>
  );
}

const LISTEN_LABEL: Record<VoiceStatus["kind"], string> = {
  off: "Listen to Me",
  error: "Listen to Me",
  unavailable: "Listen to Me",
  installing: "Setting Up…",
  listening: "Stop Listening",
};

function ListenButton({ scribe }: { scribe: Scribe }) {
  const voice = useQuery(scribe.voice.status);
  if (voice.kind === "unavailable") return null;
  const on = voice.kind === "listening" || voice.kind === "installing";
  return (
    <Button
      variant={voice.kind === "listening" ? "danger" : "secondary"}
      icon={IconMicrophone}
      pressed={voice.kind === "listening"}
      onClick={() => {
        if (on) scribe.voice.stop();
        else void scribe.voice.start();
      }}
    >
      {LISTEN_LABEL[voice.kind]}
    </Button>
  );
}

/** Says plainly while the microphone is on, and why it went off if it failed. */
function ListeningNote({ scribe }: { scribe: Scribe }) {
  const voice = useQuery(scribe.voice.status);
  if (voice.kind === "error") return <p className="scribe-error">{voice.message}</p>;
  if (voice.kind !== "listening") return null;
  return (
    <output className="scribe-listening">
      <span className="scribe-listening-dot" aria-hidden="true" /> Listening to your microphone, on
      this device only
    </output>
  );
}
