import { Suspense } from 'react';
import { Loader2 } from 'lucide-react';
import { LoginGate } from '@/components/LoginGate';
import { ReaderView } from '@/components/ReaderView';

export default async function ReadPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <LoginGate>
      <Suspense
        fallback={
          <div className="flex min-h-screen items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin" style={{ color: 'var(--muted)' }} />
          </div>
        }
      >
        <ReaderView bookId={id} />
      </Suspense>
    </LoginGate>
  );
}
