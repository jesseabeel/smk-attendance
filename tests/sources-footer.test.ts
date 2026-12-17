import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DataSources } from "../src/components/DataSources";

describe("data sources footer", () => {
  it("renders the source notes and the latest weekend", () => {
    const html = renderToStaticMarkup(
      createElement(DataSources, { latest: { saturday: "2026-12-12", sunday: "2026-12-13" } }),
    );
    expect(html).toContain("Data sources");
    expect(html).toContain("SMK Attendance Master 2021-2026.xlsx");
    expect(html).toContain("SMCC-Kids");
    expect(html).toContain("General &gt; Attendance");
    expect(html).toContain("Ministry Platform");
    expect(html).toContain("kids, volunteers, staff, Elevate, and guests");
    expect(html).not.toContain("Elevate is tracked separately");
    expect(html).toContain("Dec 12–13, 2026");
  });

  it("omits the latest-weekend line when the dataset has no counted weekend", () => {
    const html = renderToStaticMarkup(createElement(DataSources, { latest: null }));
    expect(html).toContain("Data sources");
    expect(html).not.toContain("Last updated");
  });
});
