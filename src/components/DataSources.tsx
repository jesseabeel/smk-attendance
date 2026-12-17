import { formatWeekend } from "../lib/dates";
import { Eyebrow } from "./ui";

export function DataSources({ latest }: { latest: { saturday: string | null; sunday: string } | null }) {
  return (
    <footer className="mt-10 border-t border-line pt-5" data-sources>
      <Eyebrow>Data sources</Eyebrow>
      <div className="mt-3 max-w-3xl space-y-2 text-sm leading-6 text-slate">
        <p>
          Weekend counts come from SMK’s weekly attendance reports: kids by service and room, plus adult and student volunteers and staff. Those reports are gathered in the workbook SMK Attendance Master 2021-2026.xlsx, on the SMCC-Kids Teams site under General &gt; Attendance. This dashboard is refreshed from that workbook after each weekend.
        </p>
        <p>
          Years from 2021 on were compiled from those weekly reports. Where a report was missing, the weekend was filled from Ministry Platform. Corrections and notes are kept in the master workbook.
        </p>
        <p>Year totals include kids, volunteers, staff, and guests. Elevate is tracked separately and is not included.</p>
        {latest ? <p>Last updated through the weekend of {formatWeekend(latest.saturday, latest.sunday)}.</p> : null}
      </div>
    </footer>
  );
}
