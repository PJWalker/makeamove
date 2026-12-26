import { Component, useState } from "react";
import type { ReactNode } from "react";
import { notify } from "../lib/notices";
import Button from "./Button";
import "./ErrorBoundary.css";

/** A part of the app that couldn't be fetched, as after an update replaced the files this page was loaded with. */
const isMissingCode = (error: unknown) =>
  error instanceof Error &&
  /dynamically imported module|importing a module script failed|unable to preload/i.test(
    error.message,
  );

const reload = () => {
  location.reload();
};

interface CatcherProperties {
  onError: () => void;
  /** What takes the place of what broke. */
  instead: (error: unknown) => ReactNode;
  children: ReactNode;
}

/** Only a class can catch what's thrown while rendering. */
class Catcher extends Component<CatcherProperties, { error: unknown }> {
  static displayName = "Catcher";

  static getDerivedStateFromError(error: unknown) {
    return { error: error ?? new Error("Unknown problem") };
  }

  constructor(properties: CatcherProperties) {
    super(properties);
    this.state = { error: null };
  }

  override componentDidCatch() {
    this.props.onError();
  }

  override render() {
    const { error } = this.state;
    return error === null ? this.props.children : this.props.instead(error);
  }
}

interface Properties {
  /** What's inside, to name it when it breaks: "The chat". */
  what: string;
  /**
   * What takes its place when it breaks: by default, a message with a way to
   * try again. Given anything else, a notice says what happened instead.
   */
  fallback?: ReactNode;
  /** Further ways out, offered beside trying again. */
  actions?: ReactNode;
  children: ReactNode;
}

/**
 * Keeps a problem in one part of the app from taking the rest down with it:
 * whatever throws while rendering inside is replaced, and everything outside
 * carries on. React logs the error itself.
 */
export default function ErrorBoundary({ what, fallback, actions, children }: Properties) {
  const [attempt, setAttempt] = useState(0);
  const handleRetry = () => {
    setAttempt((n) => n + 1);
  };
  const handleError = () => {
    if (fallback !== undefined)
      notify({ text: `${what} hit a problem.`, action: { label: "Reload", onChoose: reload } });
  };
  const instead = (error: unknown) => {
    if (fallback !== undefined) return fallback;
    const missing = isMissingCode(error);
    return (
      <div className="broken" role="alert">
        <p>{missing ? `${what} couldn't be loaded.` : `${what} hit a problem.`}</p>
        <p className="muted">
          {missing
            ? "Make a Move may have been updated since you opened it. Reload to carry on."
            : "Everything else still works."}
        </p>
        <div className="broken-actions">
          {actions}
          {!missing && <Button onClick={handleRetry}>Try Again</Button>}
          <Button variant={missing ? "primary" : "ghost"} onClick={reload}>
            Reload
          </Button>
        </div>
      </div>
    );
  };
  return (
    <Catcher key={attempt} onError={handleError} instead={instead}>
      {children}
    </Catcher>
  );
}
