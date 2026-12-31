import { AppHeader } from '@/components/AppHeader';
import { AppFooter } from '@/components/AppFooter';
import { LoginGate } from '@/components/LoginGate';
import { LibraryView } from '@/components/LibraryView';

export default function HomePage() {
  return (
    <div className="flex min-h-[100svh] flex-col">
      <AppHeader />
      <LoginGate>
        <LibraryView />
      </LoginGate>
      <AppFooter />
    </div>
  );
}
