# Shadow Mountain Kids — attendance and growth

Executive attendance dashboard for Shadow Mountain Kids, the children’s ministry of Shadow Mountain Community Church in El Cajon. Children’s Pastor Jesse Abeel and the ministry team can read the weekly pattern, compare years on the same weekend count, and track a short growth plan.

The numbers come from `workbook/SMK Attendance Master 2021-2026.xlsx`. Official totals include every in-grid row: Kids Elementary, Preschool, Nursery, Volunteer, Staff, Elevate, and Guests. Out-of-grid guests, AWANA, special-event memos, and Christmas Eve services kept off the grid stay out of the total. Kids per volunteer does not include Elevate.

## Develop

```bash
npm install
npm test
npm run dev
```

`npm test` checks the parser against the workbook: annual and monthly totals, the December 5–6, 2026 weekend (673), all 154 anomalies, and the August 23, 2026 move of rooms 111/113.

## Weekly refresh

Update the master workbook, regenerate the bundled data, commit, and deploy.

1. Add the new weekend to the bottom of the Data table (same columns, In Grid = Y, and Weekend Flag = 1 on one row of that weekend). Save in Excel so the year tab recalculates. Later dates on the 2026 tab need no code change. In January, add a sheet named for the new year (`2027`, then `2028`, and so on) with the same monthly layout as the other year tabs.
2. Regenerate `src/data/attendance-data.json` with the same parser the in-browser **Update data** upload uses:

```bash
npm run import-master -- "workbook/SMK Attendance Master 2021-2026.xlsx"
```

The command prints how many weekends were added or changed versus the current JSON, plus the latest weekend date and total. It rewrites the JSON only when the import differs. If a Data column or a year tab is not the expected layout, it stops with an error instead of dropping a weekend.

3. Commit the workbook and `src/data/attendance-data.json`.
4. Push. Netlify rebuilds the connected site (`npm run build`, publish `dist`).

`npm run import-data` runs the same command.

A newer master, a single weekend sheet, or that JSON file can also be dropped into **Update data** in the browser. The preview shows new weekends and changed totals before anything is applied. Uploads stay in this browser until **Reset to built-in master**. **Export dataset (.json)** is the file to commit if the update should ship to Netlify.

## Deploy

`netlify.toml` builds with `npm run build` and publishes `dist`, with a SPA fallback to `index.html`. Connect the repository in Netlify. Node 22 is set for the build.

TypeScript is kept on 5.9. The current TypeScript 7 release breaks the Netlify Vite plugin’s file tracer, so the project stays on the newest 5.x release that still builds.
