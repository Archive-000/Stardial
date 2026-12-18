"use client";
import { useId, useState } from "react";
import { clsx } from "clsx";
import { sanitizeText } from "@/lib/security";
import type { SplitProject } from "@/lib/stellar";

export interface ProjectCardProps {
  project: SplitProject;
  userEarnings?: string;
  onDistribute?: () => void;
  onSelect?: () => void;
  isSelected?: boolean;
  /**
   * True while the contract admin has paused distributions globally (#1116).
   *
   * Pause is a contract-wide emergency stop, not a per-project flag, so it is
   * passed in from the caller's `adminStatus` rather than read off the project.
   * A paused card that still offered an enabled "Trigger Distribution" button
   * would promise an action the contract rejects.
   */
  distributionPaused?: boolean;
  /** True for an archived project: shows a badge and blocks distribution. */
  isArchived?: boolean;
}

export function ProjectCard({
  project,
  userEarnings,
  onDistribute,
  onSelect,
  isSelected,
  distributionPaused = false,
  isArchived = false,
}: ProjectCardProps) {
  const Compact = Boolean(userEarnings);
  const pausedNoteId = useId();
  const archivedNoteId = useId();
  const [keyboardPressed, setKeyboardPressed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonId = useId();
  const menuId = useId();

  const describedBy = clsx(
    distributionPaused && pausedNoteId,
    isArchived && archivedNoteId,
  );

  const outerClass = clsx(
    Compact
      ? "bg-white/5 rounded-2xl p-5 border border-white/5 flex justify-between items-center"
      : "glass-card rounded-[2.5rem] p-8 text-left",
    onSelect && "interactive-card",
  );

  const Content = (
    <>
      <div className="space-y-1">
        <div className="flex items-center gap-3">
          <h3 className={clsx(Compact ? "font-bold text-xs truncate max-w-[120px]" : "font-display text-xl mb-1")}>
            {sanitizeText(project.title)}
          </h3>
          <span className="rounded-full bg-white/5 px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-muted border border-white/5">
            {sanitizeText(project.projectType)}
          </span>
          {project.locked && (
            <span className="ml-2 rounded-full bg-amber-400/10 px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-amber-300 border border-amber-400/20">
              Locked
            </span>
          )}
          {distributionPaused && (
            <span
              data-testid="project-card-paused-badge"
              className="shrink-0 whitespace-nowrap rounded-full border border-red-500/20 bg-red-500/10 px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-red-300"
            >
              Paused
            </span>
          )}
          {isArchived && (
            <span
              data-testid="project-card-archived-badge"
              className="shrink-0 whitespace-nowrap rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-muted"
            >
              <div className="relative ml-auto shrink-0">
            <button
              type="button"
              id={menuButtonId}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-controls={menuId}
              aria-label="Project actions"
              onClick={(e) => {
                e.stopPropagation();
                setMenuOpen((open) => !open);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.stopPropagation();
                  setMenuOpen(false);
                }
              }}
              className="rounded-xl border border-white/10 bg-white/5 px-2 py-1 text-xs font-bold text-muted"
            >
              ⋯
            </button>
            {menuOpen && (
              <ul
                id={menuId}
                role="menu"
                aria-labelledby={menuButtonId}
                className="absolute right-0 z-10 mt-2 min-w-[10rem] rounded-xl border border-white/10 bg-[#121210] p-1 shadow-lg"
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.stopPropagation();
                    setMenuOpen(false);
                  }
                }}
              >
                <li role="none">
                  <button
                    type="button"
                    role="menuitem"
                    className="w-full rounded-lg px-3 py-2 text-left text-xs"
                    onClick={(e) => {
                      e.stopPropagation();
                      setMenuOpen(false);
                      onSelect?.();
                    }}
                  >
                    View project
                  </button>
                </li>
              </ul>
            )}
          </div>
              Archived
            </span>
          )}
        </div>

        {!Compact && <p className="font-mono text-[10px] text-muted mb-4">{project.projectId}</p>}

        <div className={clsx(Compact ? "flex items-center justify-between w-full" : "flex justify-between border-t border-white/5 pt-4")}>
          <div>
            <p className={clsx(Compact ? "text-xl font-display" : "text-xl font-display text-greenBright")}>
              {Number(project.balance).toLocaleString()}
            </p>
            {Compact && <p className="text-[10px] font-mono text-muted">{userEarnings ? `+${Number(userEarnings).toLocaleString()}` : ""}</p>}
          </div>

          <div className="text-right">
            <p className="text-[10px] uppercase text-muted">{Compact ? "Earnings" : "Available"}</p>
            <p className="text-[10px] text-muted">{project.collaborators.length} collaborator{project.collaborators.length !== 1 ? "s" : ""}</p>
          </div>
        </div>

        {!Compact && onDistribute && (
          <div className="mt-4">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDistribute();
              }}
              disabled={Number(project.balance) <= 0 || distributionPaused || isArchived}
              aria-describedby={describedBy || undefined}
              className="premium-button rounded-2xl bg-greenBright py-3 px-6 text-xs font-black uppercase tracking-[0.3em] text-[#0a0a09] shadow-xl shadow-greenBright/10 disabled:opacity-30"
            >
              Trigger Distribution
            </button>
            {distributionPaused && (
              <p
                id={pausedNoteId}
                className="mt-2 text-[10px] font-bold uppercase tracking-widest text-red-300"
              >
                Distributions are paused by the contract admin
              </p>
            )}
            {isArchived && (
              <p
                id={archivedNoteId}
                className="mt-2 text-[10px] font-bold uppercase tracking-widest text-muted"
              >
                This project is archived
              </p>
            )}
          </div>
        )}
      </div>
    </>
  );

  if (onSelect) {
    return (
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={isSelected}
        data-pressed={keyboardPressed || undefined}
        onKeyDown={(event) => {
          if (event.target === event.currentTarget && (event.key === " " || event.key === "Enter")) {
            setKeyboardPressed(true);
          }
        }}
        onKeyUp={() => setKeyboardPressed(false)}
        onBlur={() => setKeyboardPressed(false)}
        className={outerClass}
      >
        {Content}
      </button>
    );
  }

  return <div className={outerClass}>{Content}</div>;
}
