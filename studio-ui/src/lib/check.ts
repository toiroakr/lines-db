import { useEffect, useState } from 'react';
import type { Batch, CheckResult } from '@lines-db/studio/client';
import type { Issue } from './types.js';
import { useStudioClient } from './client';

export type { CheckResult };

export function segmentKey(segment: NonNullable<Issue['path']>[number]): string {
  return typeof segment === 'object' && segment !== null && 'key' in segment ? String(segment.key) : String(segment);
}

export function issuePath(issue: Issue): string {
  return (issue.path ?? []).map(segmentKey).join('.') || 'row';
}

/** The issues about a field, nested values included */
export function fieldIssues(field: string, issues: Issue[]): Issue[] {
  return issues.filter((issue) => issue.path?.length && segmentKey(issue.path[0]) === field);
}

/** The issues a check found, a refusal SQLite gives, such as a unique constraint, being one with a message alone */
export function issuesOf(result: CheckResult | undefined): Issue[] {
  if (!result || result.ok || !('issues' in result)) return [];
  return result.issues.length > 0 || !result.message ? result.issues : [{ message: result.message }];
}

/** The issues about a field, nested values included, and those about no field in particular */
export function issuesFor(field: string, result: CheckResult | undefined): Issue[] {
  const issues = issuesOf(result);
  const scoped = issues.filter((issue) => !issue.path?.length || segmentKey(issue.path[0]) === field);
  // Not only the edited field's: the value can be refused through a check on another field
  return scoped.length > 0 ? scoped : issues;
}

/**
 * Check the batch a value would make once typing pauses, as the server would validate it on save.
 * Undefined while the value cannot be checked or the answer is pending.
 */
export function useLiveCheck(table: string, batch: Batch | undefined): { result?: CheckResult; checking: boolean } {
  const client = useStudioClient();
  const [completed, setCompleted] = useState<{
    client: typeof client;
    table: string;
    serialized: string;
    result: CheckResult;
  }>();
  const serialized = batch ? JSON.stringify(batch) : undefined;

  useEffect(() => {
    setCompleted(undefined);
    if (!serialized) return;
    const controller = new AbortController();
    const finish = (result: CheckResult) => {
      if (!controller.signal.aborted) setCompleted({ client, table, serialized, result });
    };
    const timer = setTimeout(() => {
      client
        .check(table, JSON.parse(serialized) as Batch, controller.signal)
        .then(finish, (error: unknown) =>
          finish({ ok: false, failed: error instanceof Error ? error.message : String(error) }),
        );
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [client, table, serialized]);

  const result =
    completed?.client === client && completed.table === table && completed.serialized === serialized
      ? completed.result
      : undefined;
  return { result, checking: Boolean(serialized && !result) };
}
