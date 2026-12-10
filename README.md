# Shadow Mountain Kids — attendance and growth

Executive attendance dashboard for Shadow Mountain Kids, the children’s ministry of Shadow Mountain Community Church in El Cajon. Children’s Pastor Jesse Abeel and the ministry team can read the weekly pattern, compare years on the same weekend count, and track a short growth plan.

The numbers come from `workbook/SMK Attendance Master 2021-2026.xlsx`. Official totals include only in-grid Kids Elementary, Preschool, Nursery, Volunteer, and Staff. Elevate, parents and other adults, AWANA, special-event memos, and Christmas Eve services kept off the grid stay out of the total.

## Develop

```bash
npm install
npm test
npm run dev
```

`npm test` checks the parser against the workbook: annual and monthly totals, the December 5–6, 2026 weekend (673), all 154 anomalies, and the August 23, 2026 move of rooms 111/113.

## Refresh the built-in master

```bash
npm run import-data
```

That rewrites `src/data/attendance-data.json`. Commit the JSON with the workbook when the shared site should change.

A newer master, a single weekend sheet, or that JSON file can also be dropped into **Update data** in the browser. The preview shows new weekends and changed totals before anything is applied. Uploads stay in this browser until **Reset to built-in master**. **Export dataset (.json)** is the file to commit if the update should ship to Netlify.

## Deploy

`netlify.toml` builds with `npm run build` and publishes `dist`, with a SPA fallback to `index.html`. Connect the repository in Netlify. Node 22 is set for the build.

TypeScript is kept on 5.9. The current TypeScript 7 release breaks the Netlify Vite plugin’s file tracer, so the project stays on the newest 5.x release that still builds.
