import type { ReactNode } from 'react';
import { AlertTriangle, Lock, RefreshCw, Save, X } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { cn } from '@/lib/utils';
import { useController } from './controller.js';
import type { StudioNotice, StudioPartProps } from './model.js';

export function StudioNotifications({
  className,
  style,
  text,
  renderNotice,
}: StudioPartProps & {
  text?: {
    dismiss?: string;
    title?: (notice: StudioNotice) => ReactNode;
    description?: (notice: StudioNotice) => ReactNode;
  };
  renderNotice?: (notice: StudioNotice, dismiss: () => void) => ReactNode;
}) {
  const { state, actions } = useController();
  return (
    <div className={cn('grid gap-2 empty:hidden', className)} style={style} data-studio-part="notifications">
      {state.notices.map((notice) => {
        const dismiss = () => actions.dismissNotice(notice.id);
        const Icon =
          notice.id === 'read-only'
            ? Lock
            : notice.id === 'files-changed'
              ? RefreshCw
              : notice.kind === 'success'
                ? Save
                : AlertTriangle;
        return (
          <Alert
            key={notice.id}
            variant={notice.kind === 'error' ? 'destructive' : notice.kind === 'warning' ? 'warning' : 'default'}
          >
            {renderNotice ? (
              <div className="col-span-full min-w-0">{renderNotice(notice, dismiss)}</div>
            ) : (
              <>
                <Icon />
                <AlertTitle className="flex items-start justify-between gap-2">
                  {text?.title ? text.title(notice) : notice.title}
                  {notice.id === 'operation' && (
                    <button type="button" onClick={dismiss} aria-label={text?.dismiss ?? 'Dismiss'}>
                      <X className="size-4 opacity-60" />
                    </button>
                  )}
                </AlertTitle>
                {(notice.details || notice.description || text?.description) && (
                  <AlertDescription>
                    {notice.details && (
                      <ul className="list-inside list-disc font-mono text-xs">
                        {notice.details.map((detail, index) => (
                          <li key={index}>{detail}</li>
                        ))}
                      </ul>
                    )}
                    {text?.description ? text.description(notice) : notice.description && <p>{notice.description}</p>}
                  </AlertDescription>
                )}
              </>
            )}
          </Alert>
        );
      })}
    </div>
  );
}
