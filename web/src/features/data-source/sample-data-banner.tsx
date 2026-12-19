import { messages } from '@/messages/fr';
import { useMeta } from '@/features/session/queries';

// BASE-R17: shown when the loaded data is the invented sample.
export function SampleDataBanner() {
  const meta = useMeta();
  if (meta.data?.dataSource !== 'sample') {
    return null;
  }
  return (
    <div className="bg-amber-100 px-4 py-2 text-sm text-amber-950">
      {messages.dataSource.sampleBanner}
    </div>
  );
}
