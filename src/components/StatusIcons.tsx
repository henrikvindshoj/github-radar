import {
  CheckCircle2,
  XCircle,
  Clock,
  MinusCircle,
  AlertCircle,
  GitMerge,
  GitPullRequestDraft,
} from "lucide-react";
import type { StatusBreakdown } from "../lib/status";

export function CheckIcon({ state }: { state: StatusBreakdown["checks"] }) {
  switch (state) {
    case "SUCCESS":
      return <CheckCircle2 className="h-3.5 w-3.5 text-status-success" />;
    case "FAILURE":
    case "ERROR":
      return <XCircle className="h-3.5 w-3.5 text-status-failure" />;
    case "PENDING":
    case "EXPECTED":
      return <Clock className="h-3.5 w-3.5 text-status-pending" />;
    case "NONE":
    default:
      return <MinusCircle className="h-3.5 w-3.5 text-status-neutral" />;
  }
}

export function ReviewIcon({ state }: { state: StatusBreakdown["review"] }) {
  switch (state) {
    case "APPROVED":
      return <CheckCircle2 className="h-3.5 w-3.5 text-status-success" />;
    case "CHANGES_REQUESTED":
      return <AlertCircle className="h-3.5 w-3.5 text-status-changes" />;
    case "REVIEW_REQUIRED":
      return <Clock className="h-3.5 w-3.5 text-status-pending" />;
    default:
      return <MinusCircle className="h-3.5 w-3.5 text-status-neutral" />;
  }
}

export function MergeIcon({
  state,
  isDraft,
}: {
  state: StatusBreakdown["mergeable"];
  isDraft: boolean;
}) {
  if (isDraft) {
    return <GitPullRequestDraft className="h-3.5 w-3.5 text-status-neutral" />;
  }
  switch (state) {
    case "MERGEABLE":
      return <GitMerge className="h-3.5 w-3.5 text-status-success" />;
    case "CONFLICTING":
      return <AlertCircle className="h-3.5 w-3.5 text-status-failure" />;
    case "UNKNOWN":
    default:
      return <Clock className="h-3.5 w-3.5 text-status-neutral" />;
  }
}

export function reviewLabel(state: StatusBreakdown["review"]): string {
  switch (state) {
    case "APPROVED":
      return "Approved";
    case "CHANGES_REQUESTED":
      return "Changes requested";
    case "REVIEW_REQUIRED":
      return "Awaiting review";
    default:
      return "No review";
  }
}

export function checksLabel(state: StatusBreakdown["checks"]): string {
  switch (state) {
    case "SUCCESS":
      return "Checks passing";
    case "FAILURE":
      return "Checks failing";
    case "ERROR":
      return "Checks errored";
    case "PENDING":
    case "EXPECTED":
      return "Checks running";
    case "NONE":
    default:
      return "No checks";
  }
}

export function mergeLabel(
  state: StatusBreakdown["mergeable"],
  isDraft: boolean,
): string {
  if (isDraft) return "Draft";
  switch (state) {
    case "MERGEABLE":
      return "Mergeable";
    case "CONFLICTING":
      return "Conflicts";
    case "UNKNOWN":
    default:
      return "Mergeable: unknown";
  }
}
