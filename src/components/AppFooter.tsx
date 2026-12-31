export function AppFooter() {
  return (
    <footer className="mt-auto">
      <div className="mx-auto max-w-5xl px-5 pb-8 pt-6 sm:px-8">
        <div
          className="flex flex-col items-center justify-between gap-2 border-t pt-5 text-xs sm:flex-row"
          style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}
        >
          <span className="font-editorial text-sm italic">
            Index — Quiet English reading &amp; vocabulary studio
          </span>
          <span>EPUB 2 &amp; 3 · Portuguese Lookup · Personal Shelves</span>
        </div>
      </div>
    </footer>
  );
}
