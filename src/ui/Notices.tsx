import { useEffect, useRef } from "react";
import { dismissNotice, notices } from "../lib/notices";
import type { Notice } from "../lib/notices";
import Button from "./Button";
import { IconClose } from "./icons";
import { leave } from "./morph";
import { useQuery } from "./useQuery";
import "./Notices.css";

/** The notices showing (lib/notices.ts), over everything else, until they're dismissed. */
export default function Notices() {
  const showing = useQuery(notices);
  return (
    <div className="notices">
      {showing.map((notice) => (
        <NoticeCard key={notice.text} notice={notice} />
      ))}
    </div>
  );
}

/** How long a notice with nothing to do about it stays, in ms. */
const STAY_MS = 12_000;

function NoticeCard({ notice }: { notice: Notice }) {
  const cardRef = useRef<HTMLDivElement>(null);
  const { text, action } = notice;
  const handleAction = action?.onChoose;
  useEffect(() => {
    if (action) return undefined;
    const timer = setTimeout(() => {
      if (cardRef.current)
        void leave(cardRef.current, () => {
          dismissNotice(notice);
        });
    }, STAY_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [notice, action]);
  return (
    <div className="notice panel" role="alert" ref={cardRef}>
      <span>{text}</span>
      {action && <Button onClick={handleAction}>{action.label}</Button>}
      <Button
        variant="icon"
        label="Dismiss"
        onClick={() => {
          if (cardRef.current)
            void leave(cardRef.current, () => {
              dismissNotice(notice);
            });
        }}
      >
        <IconClose size={22} />
      </Button>
    </div>
  );
}
