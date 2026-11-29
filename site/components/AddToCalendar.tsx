import { googleCalendarUrl, outlookCalendarUrl, type CalGig } from "@/lib/calendar";

/**
 * Add to calendar as a small menu: Google and Outlook open their "new event" page already
 * filled in; Apple and everything else get the .ics file. Plain <details>, so it works without JavaScript.
 */
export default function AddToCalendar({ g, compact }: { g: CalGig; compact?: boolean }) {
  const google = googleCalendarUrl(g);
  if (!google) return null; // no settled date yet
  const ics = `/gigs/${g.slug}/calendar.ics`;
  return (
    <details className={`cal${compact ? " compact" : ""}`}>
      <summary className={compact ? "cal-btn" : "act"} aria-label={compact ? "Add to calendar" : undefined}
        title="Add to calendar">
        {compact ? <CalIcon /> : "Add to calendar"}
      </summary>
      <ul className="cal-menu">
        <li><a href={google} target="_blank" rel="noopener nofollow">Google Calendar</a></li>
        <li><a href={ics}>Apple Calendar</a></li>
        <li><a href={outlookCalendarUrl(g)!} target="_blank" rel="noopener nofollow">Outlook.com</a></li>
        <li><a href={outlookCalendarUrl(g, true)!} target="_blank" rel="noopener nofollow">Outlook (work or school)</a></li>
        <li><a href={ics} download>Download .ics file</a></li>
      </ul>
    </details>
  );
}

function CalIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="5" width="18" height="16" rx="1" />
      <path d="M3 10h18M8 3v4M16 3v4M12 13v5M9.5 15.5h5" />
    </svg>
  );
}
