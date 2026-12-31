import { AppHeader } from '@/components/AppHeader';
import { LibraryView } from '@/components/LibraryView';

export default function HomePage() {
  return (
    <div className="min-h-screen">
      <AppHeader />
      <LibraryView />
    </div>
  );
}
