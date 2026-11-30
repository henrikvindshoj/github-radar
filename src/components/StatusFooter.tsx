import { PrChecks } from "./PrChecks";
import type { StatusBreakdown } from "../lib/status";
import { statusColorClass, statusLabel } from "../lib/status";
import {
  CheckIcon,
  MergeIcon,
  ReviewIcon,
  checksLabel,
  mergeLabel,
  reviewLabel,
} from "./StatusIcons";

interface StatusFooterProps {
  status: StatusBreakdown;
  owner: string;
  name: string;
  sha?: string;
  prUrl: string;
}

export function StatusFooter({ status, owner, name, sha, prUrl }: StatusFooterProps) {
  return (
    <div className="mt-auto">
      <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs text-slate-600 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800">
        <PrChecks owner={owner} name={name} sha={sha} prUrl={prUrl} label={checksLabel(status.checks)}>
          <CheckIcon state={status.checks} />
          <span className="hidden sm:inline">Checks</span>
        </PrChecks>
        <div
          className="flex items-center gap-1"
          title={reviewLabel(status.review)}
          aria-label={reviewLabel(status.review)}
        >
          <ReviewIcon state={status.review} />
          <span className="hidden sm:inline">Review</span>
        </div>
        <div
          className="flex items-center gap-1"
          title={mergeLabel(status.mergeable, status.isDraft)}
          aria-label={mergeLabel(status.mergeable, status.isDraft)}
        >
          <MergeIcon state={status.mergeable} isDraft={status.isDraft} />
          <span className="hidden sm:inline">Merge</span>
        </div>
      </div>
      <div
        className={`status-bar ${statusColorClass(status.overall)}`}
        title={statusLabel(status.overall)}
        aria-label={statusLabel(status.overall)}
      />
    </div>
  );
}
