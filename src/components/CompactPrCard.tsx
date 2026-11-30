import { formatDistanceToNowStrict } from "date-fns";
import { ExternalLink, Eye, EyeOff, GitMerge, Sparkles } from "lucide-react";
import type { CompactPrItem } from "../lib/compactBoard";
import { useIsNewPr } from "../lib/newPrs";
import { deriveStatus, statusColorClass, statusLabel } from "../lib/status";
import {
  CheckIcon,
  MergeIcon,
  ReviewIcon,
  checksLabel,
  mergeLabel,
  reviewLabel,
} from "./StatusIcons";

interface CompactPrCardProps {
  item: CompactPrItem;
  onToggleIgnore: () => void;
}

export function CompactPrCard({ item, onToggleIgnore }: CompactPrCardProps) {
  const { pr, repo, group, ignored } = item;
  const status = deriveStatus(pr);
  const isNew = useIsNewPr()(pr.createdAt);
  const age = formatDistanceToNowStrict(new Date(pr.createdAt));
  const opened = formatDistanceToNowStrict(new Date(pr.createdAt), { addSuffix: true });
  const updated = formatDistanceToNowStrict(new Date(pr.updatedAt), { addSuffix: true });

  return (
    <article
      className={
        "card group/card flex overflow-hidden transition-colors " +
        (isNew
          ? "border-sky-300 bg-sky-50 hover:border-sky-400 dark:border-sky-800 dark:bg-sky-950/40 dark:hover:border-sky-700"
          : "hover:border-slate-300 dark:hover:border-slate-700") +
        (ignored ? " opacity-60" : "")
      }
    >
      <div
        className={`w-1 flex-shrink-0 ${statusColorClass(status.overall)}`}
        title={statusLabel(status.overall)}
        aria-label={statusLabel(status.overall)}
      />

      <div className="min-w-0 flex-1 px-2.5 py-2">
        <div className="flex items-center gap-2">
          {pr.author?.avatarUrl ? (
            <img
              src={pr.author.avatarUrl}
              alt={pr.author.login}
              className="h-5 w-5 flex-shrink-0 rounded-full"
              loading="lazy"
            />
          ) : (
            <div className="h-5 w-5 flex-shrink-0 rounded-full bg-slate-200 dark:bg-slate-700" />
          )}
          <a
            href={pr.url}
            target="_blank"
            rel="noreferrer"
            className="group/title min-w-0 flex-1 truncate text-sm font-medium leading-snug hover:underline"
            title={pr.title}
          >
            {pr.title}
            <ExternalLink className="ml-1 inline h-3 w-3 opacity-0 transition-opacity group-hover/title:opacity-60" />
          </a>
          {status.readyToMerge && (
            <span
              className="pill flex-shrink-0 bg-emerald-50 px-1.5 py-0 text-xs text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
              title="Approved, checks passing and mergeable"
            >
              <GitMerge className="h-3 w-3" />
              Ready
            </span>
          )}
          {isNew && (
            <span
              className="pill flex-shrink-0 bg-sky-100 px-1.5 py-0 text-xs text-sky-700 dark:bg-sky-950 dark:text-sky-300"
              title={`Opened ${opened}`}
            >
              <Sparkles className="h-3 w-3" />
              New
            </span>
          )}
          {pr.isDraft && (
            <span className="pill flex-shrink-0 bg-slate-100 px-1.5 py-0 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              Draft
            </span>
          )}
          <button
            type="button"
            onClick={onToggleIgnore}
            aria-pressed={ignored}
            aria-label={ignored ? "Stop ignoring this pull request" : "Ignore this pull request"}
            title={ignored ? "Stop ignoring this pull request" : "Hide this pull request from the board"}
            className="flex-shrink-0 rounded p-0.5 text-slate-400 opacity-0 transition hover:bg-slate-100 hover:text-slate-700 focus:opacity-100 group-hover/card:opacity-100 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            {ignored ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
          </button>
        </div>

        <div className="mt-1 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">
            <span className="max-w-[55%] flex-shrink-0 truncate font-mono" title={`${repo.owner}/${repo.name}`}>
              {repo.name}
              <span className="text-slate-400 dark:text-slate-500"> #{pr.number}</span>
            </span>
            <span
              className="flex-shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-slate-600 dark:bg-slate-800 dark:text-slate-300"
              title={`Group: ${group}`}
            >
              {group}
            </span>
            <span aria-hidden>&middot;</span>
            <span className="flex-shrink-0" title={`Opened ${opened} \u00b7 updated ${updated}`}>
              {age}
            </span>
          </div>

          <span className="flex flex-shrink-0 items-center gap-1.5">
            <span title={checksLabel(status.checks)} aria-label={checksLabel(status.checks)}>
              <CheckIcon state={status.checks} />
            </span>
            <span title={reviewLabel(status.review)} aria-label={reviewLabel(status.review)}>
              <ReviewIcon state={status.review} />
            </span>
            <span
              title={mergeLabel(status.mergeable, status.isDraft)}
              aria-label={mergeLabel(status.mergeable, status.isDraft)}
            >
              <MergeIcon state={status.mergeable} isDraft={status.isDraft} />
            </span>
          </span>
        </div>
      </div>
    </article>
  );
}
