"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Timer } from "@/lib/records";
import { snippetFor } from "@/lib/snippet";
import { thumbBackground } from "@/lib/style";
import { buildTimerUrl } from "@/lib/timer";
import { copyName, messageOf, send } from "./api";
import { ConfirmButton } from "./confirm-button";
import { CopyButton } from "./copy-button";
import { Field } from "./fields";

const formatDate = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone }).format(new Date(iso));

export function TimerList({ designId, timers, origin, now }: {
  designId: string; timers: Timer[]; origin: string; now: number;
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [error, setError] = useState("");

  const run = async (action: () => Promise<void>) => {
    setError("");
    try {
      await action();
      router.refresh();
    } catch (reason) {
      setError(messageOf(reason));
    }
  };
  const duplicate = (timer: Timer) =>
    run(async () => {
      const copy = await send<Timer>("POST", "/api/timers", {
        ...timer, designId, name: copyName(timer.name), archived: false,
      });
      router.push(`/timers/${copy.id}`);
    });
  const archive = (timer: Timer) =>
    run(() => send("PUT", `/api/timers/${timer.id}`, { ...timer, archived: !timer.archived }));

  if (timers.length === 0) {
    return (
      <div className="empty">
        <p>This design has no timers yet.</p>
        <Link className="button primary" href={`/designs/${designId}/timers/new`}>Create a timer</Link>
      </div>
    );
  }

  const term = search.trim().toLowerCase();
  const group = timers.filter((timer) => timer.archived === showArchived);
  const visible = group.filter((timer) => timer.name.toLowerCase().includes(term));
  return (
    <>
      <div className="filters">
        <Field label="Search by name">
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
        </Field>
        <div className="segments" role="group" aria-label="Show timers">
          <button type="button" aria-pressed={!showArchived} onClick={() => setShowArchived(false)}>Active</button>
          <button type="button" aria-pressed={showArchived} onClick={() => setShowArchived(true)}>Archived</button>
        </div>
      </div>
      {showArchived && <p className="hint">Archived timers keep working in emails.</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {visible.length === 0 ? (
        <p className="empty">
          {term ? `No ${showArchived ? "archived" : "active"} timer matches "${search.trim()}".` : `No ${showArchived ? "archived" : "active"} timers.`}
        </p>
      ) : (
        <ul className="list">
          {visible.map((timer) => (
            <li key={timer.id}>
              <Link className="thumb" href={`/timers/${timer.id}`} aria-label={`Edit ${timer.name}`} style={{ background: thumbBackground(timer.style) }}>
                <img src={buildTimerUrl("", { ...timer, id: undefined })} width={240} alt="" />
              </Link>
              <div className="info">
                <Link href={`/timers/${timer.id}`}><strong>{timer.name}</strong></Link>
                <span>
                  {Date.parse(timer.end) <= now ? "Ended" : "Ends"} {formatDate(timer.end, timer.timeZone)} ({timer.timeZone.replace(/_/g, " ")})
                </span>
                <span className="hint">Created {formatDate(timer.createdAt, timer.timeZone)}</span>
              </div>
              <div className="actions">
                <CopyButton text={snippetFor(origin, timer)} />
                <Link className="button" href={`/timers/${timer.id}`}>Edit</Link>
                <button type="button" onClick={() => duplicate(timer)}>Duplicate</button>
                <button type="button" onClick={() => archive(timer)}>{timer.archived ? "Restore" : "Archive"}</button>
                <ConfirmButton
                  title={`Delete the timer "${timer.name}"?`}
                  text="This cannot be undone. Emails that contain this timer, including emails you already sent, will no longer show an image. If the timer is in a sent email, select Archive instead. Archived timers keep working."
                  onConfirm={async () => {
                    await send("DELETE", `/api/timers/${timer.id}`);
                    router.refresh();
                  }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
