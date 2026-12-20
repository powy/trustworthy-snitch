import { Button } from '@/components/ui/button';
import { messages } from '@/messages/fr';
import { extractionViewOf, runTokenUsageLabelOf } from './extraction-view';
import { useLatestExtraction, useStartExtraction } from './queries';

type ExtractionPanelProps = Readonly<{ meetingId: string }>;

export function ExtractionPanel({ meetingId }: ExtractionPanelProps) {
  const latest = useLatestExtraction(meetingId);
  const start = useStartExtraction(meetingId);
  const tokenUsageLabel = runTokenUsageLabelOf(latest.data ?? null);

  return (
    <section className="space-y-2">
      <h2 className="font-semibold">{messages.extraction.title}</h2>
      {latest.isPending ? <p>{messages.common.loading}</p> : null}
      {latest.isError ? <p role="alert">{messages.common.loadError}</p> : null}
      {latest.data !== undefined ? (
        <ExtractionState
          view={extractionViewOf(latest.data)}
          isStarting={start.isPending}
          onStart={() => start.mutate()}
        />
      ) : null}
      {tokenUsageLabel !== null ? <p>{tokenUsageLabel}</p> : null}
      {start.isError ? (
        <p role="alert">{messages.extraction.startError}</p>
      ) : null}
    </section>
  );
}

type ExtractionStateProps = Readonly<{
  view: ReturnType<typeof extractionViewOf>;
  isStarting: boolean;
  onStart: () => void;
}>;

function ExtractionState({ view, isStarting, onStart }: ExtractionStateProps) {
  switch (view.kind) {
    case 'notStarted':
      return (
        <>
          <p>{messages.extraction.notStarted}</p>
          <StartButton
            label={messages.extraction.start}
            disabled={isStarting}
            onClick={onStart}
          />
        </>
      );
    case 'inProgress':
      return (
        <>
          <p role="status">{view.statusLabel}</p>
          <StartButton
            label={messages.extraction.start}
            disabled
            onClick={onStart}
          />
        </>
      );
    case 'done':
      return (
        <>
          <p role="status">{view.statusLabel}</p>
          {view.isNothingDetected ? (
            <p>{messages.extraction.nothingDetected}</p>
          ) : null}
          <StartButton
            label={messages.extraction.start}
            disabled={isStarting}
            onClick={onStart}
          />
        </>
      );
    case 'failed':
      return (
        <>
          <p role="status">{view.statusLabel}</p>
          <p>{view.errorMessage}</p>
          <StartButton
            label={messages.extraction.retry}
            disabled={isStarting}
            onClick={onStart}
          />
        </>
      );
  }
}

type StartButtonProps = Readonly<{
  label: string;
  disabled: boolean;
  onClick: () => void;
}>;

function StartButton({ label, disabled, onClick }: StartButtonProps) {
  return (
    <Button
      type="button"
      variant="outline"
      disabled={disabled}
      onClick={onClick}
    >
      {label}
    </Button>
  );
}
