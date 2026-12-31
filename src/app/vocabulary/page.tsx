import { AppHeader } from '@/components/AppHeader';
import { AppFooter } from '@/components/AppFooter';
import { LoginGate } from '@/components/LoginGate';
import { VocabularyView } from '@/components/VocabularyView';

export default function VocabularyPage() {
  return (
    <div className="flex min-h-[100svh] flex-col">
      <AppHeader />
      <LoginGate>
        <VocabularyView />
      </LoginGate>
      <AppFooter />
    </div>
  );
}
