import { AppHeader } from '@/components/AppHeader';
import { AppFooter } from '@/components/AppFooter';
import { LoginGate } from '@/components/LoginGate';
import { StatsView } from '@/components/StatsView';

export default function StatsPage() {
  return (
    <div className="flex min-h-[100svh] flex-col">
      <AppHeader />
      <LoginGate>
        <StatsView />
      </LoginGate>
      <AppFooter />
    </div>
  );
}
