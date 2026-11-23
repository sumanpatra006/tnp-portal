'use client';

import { MyAnnouncements } from './my-announcements';

/** The student's home page: the newest announcements from their T&P cell. */
export function StudentHome() {
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="type-headline text-ink">Home</h1>
        <p className="max-w-measure type-body text-ink-muted">
          What your T&P cell has told you lately.
        </p>
      </header>
      <section aria-labelledby="home-announcements" className="flex flex-col gap-3">
        <h2 id="home-announcements" className="type-title text-ink">
          Announcements
        </h2>
        <MyAnnouncements limit={3} />
      </section>
    </div>
  );
}

export function AnnouncementsPageBody() {
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="type-headline text-ink">Announcements</h1>
        <p className="max-w-measure type-body text-ink-muted">
          Messages from your T&P cell for you, newest first.
        </p>
      </header>
      <MyAnnouncements />
    </div>
  );
}
