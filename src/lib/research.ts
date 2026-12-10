import { formatDelta, formatInt, formatRatio } from "./format";
import { formatLongDate, formatWeekend } from "./dates";
import {
  ageRatios,
  average,
  kidVolunteerRatio,
  lastN,
  metricValue,
  retentionAround,
  seasonDip,
  shiftAdjustedKids,
} from "./metrics";
import type { Dataset, Filters, ServiceKey, Weekend } from "./types";
import { SERVICE_LABELS } from "./types";

export interface PlaybookCard {
  id: string;
  pillar: string;
  title: string;
  defaultPriority: "High" | "Medium";
  signal: string;
  research: string;
  sourceLabel: string;
  sourceUrl: string;
  sourceDate: string;
  extraSource?: { label: string; url: string; date: string };
  actions: string[];
  watch: string;
}

const SERVICE_ORDER = ["sat5", "sun9", "sun1045"] as const;

function kidsOf(weekend: Weekend, key: ServiceKey): number {
  const slice = weekend.services[key];
  return slice.elem + slice.prek + slice.nursery;
}

function pool(dataset: Dataset, filters: Filters): Weekend[] {
  return dataset.weekends.filter((weekend) => {
    if (!weekend.counted) return false;
    if (filters.excludeOutliers && weekend.outlier) return false;
    return true;
  });
}

function currentWindow(dataset: Dataset, filters: Filters): Weekend[] {
  const rows = pool(dataset, filters).filter((weekend) => {
    if (filters.year !== "all" && weekend.year !== filters.year) return false;
    if (filters.from && weekend.sunday < filters.from) return false;
    if (filters.to && weekend.sunday > filters.to) return false;
    return true;
  });
  return rows;
}

function priorMatch(all: Weekend[], recent: Weekend[]): Weekend[] {
  if (recent.length === 0) return [];
  const year = recent[recent.length - 1].year - 1;
  const weeks = new Set(recent.map((weekend) => weekend.weekOfYear));
  return all.filter((weekend) => weekend.year === year && weeks.has(weekend.weekOfYear));
}

export function buildPlaybook(dataset: Dataset, filters: Filters): PlaybookCard[] {
  const all = pool(dataset, filters);
  const viewed = currentWindow(dataset, filters);
  const recent = lastN(viewed, 12);
  const service = filters.service;
  const recentKids = recent.reduce((sum, weekend) => sum + metricValue(weekend, "kids", service), 0);
  const recentVol = recent.reduce((sum, weekend) => sum + metricValue(weekend, "volunteer", service), 0);
  const recentAdults = recent.reduce((sum, weekend) => {
    const keys: ServiceKey[] = service === "all" ? ["sat5", "sun9", "sun1045", "other"] : [service];
    return sum + keys.reduce((inner, key) => inner + weekend.services[key].volAdult, 0);
  }, 0);
  const recentStudents = recent.reduce((sum, weekend) => {
    const keys: ServiceKey[] = service === "all" ? ["sat5", "sun9", "sun1045", "other"] : [service];
    return sum + keys.reduce((inner, key) => inner + weekend.services[key].volStudent, 0);
  }, 0);
  const ages = ageRatios(recent, service);
  const thinnest = [...ages].sort((a, b) => (b.ratio ?? 0) - (a.ratio ?? 0))[0];
  const overall = kidVolunteerRatio(recentKids, recentVol);
  const adultRatio = kidVolunteerRatio(recentKids, recentAdults);

  const easter = [...viewed].reverse().find((weekend) => weekend.tags.includes("easter"));
  const easterRetention = easter
    ? retentionAround(all, easter.sunday, "Easter", "kids", service)
    : null;
  const winter = retentionAround(all, "2022-12-04", "Winter Blast", "kids", service);
  const blast = retentionAround(all, "2023-05-07", "Kids Blast", "kids", service);

  const focusYear = viewed.at(-1)?.year ?? 2026;
  const summer = seasonDip(all, focusYear, "kids", service);
  const priorSummer = seasonDip(all, focusYear - 1, "kids", service);

  const shareRows = recent.map((weekend) => {
    const parts = SERVICE_ORDER.map((key) => kidsOf(weekend, key));
    const total = parts.reduce((sum, value) => sum + value, 0);
    return { weekend, parts, total };
  });
  const shareTotals = SERVICE_ORDER.map((_, index) => shareRows.reduce((sum, row) => sum + row.parts[index], 0));
  const shareKids = shareTotals.reduce((sum, value) => sum + value, 0);
  const shares = SERVICE_ORDER.map((key, index) => ({
    key,
    kids: shareTotals[index],
    share: shareKids ? shareTotals[index] / shareKids : 0,
  })).sort((a, b) => b.share - a.share);
  const priorRecent = priorMatch(all, recent);
  const priorByService = SERVICE_ORDER.map((key) => average(priorRecent, "kids", key));
  const nowByService = SERVICE_ORDER.map((key) => average(recent, "kids", key));

  const ec = (rows: Weekend[], adjust: boolean) => {
    let early = 0;
    let elem = 0;
    for (const weekend of rows) {
      if (adjust) {
        const shifted = shiftAdjustedKids(weekend);
        early += shifted.nursery + shifted.prek;
        elem += shifted.elem;
      } else {
        early += weekend.nursery + weekend.prek;
        elem += weekend.elem;
      }
    }
    const kids = early + elem;
    return { early, elem, share: kids ? early / kids : 0 };
  };
  const ecNow = ec(recent, false);
  const ecPrior = ec(priorRecent, false);
  const adjustedNow = recent.map(shiftAdjustedKids);
  const adjustedNursery = adjustedNow.reduce((sum, row) => sum + row.nursery, 0) / (recent.length || 1);
  const adjustedPrek = adjustedNow.reduce((sum, row) => sum + row.prek, 0) / (recent.length || 1);
  const rawNursery = recent.reduce((sum, weekend) => sum + weekend.nursery, 0) / (recent.length || 1);
  const rawPrek = recent.reduce((sum, weekend) => sum + weekend.prek, 0) / (recent.length || 1);

  const open = dataset.anomalies.filter((anomaly) => anomaly.category === "Unexplained" || anomaly.status === "Ask staff");
  const explained = dataset.anomalies.filter((anomaly) => anomaly.category === "Explained").length;
  const corrected = dataset.anomalies.filter((anomaly) => anomaly.category === "Error: corrected").length;
  const filled = dataset.anomalies.filter((anomaly) => anomaly.category === "Filled from MP").length;

  const retentionText = (window: ReturnType<typeof retentionAround>, name: string) => {
    if (!window || window.beforeAvg == null || window.afterAvg == null) return `${name} is outside the current filter.`;
    return `${name} (${formatLongDate(window.sunday)}) drew ${formatInt(window.eventKids)} kids. The four weekends before averaged ${formatInt(window.beforeAvg)}; weeks 2–4 after averaged ${formatInt(window.afterAvg)} (${formatDelta(window.afterVsBefore)} versus the prior month).`;
  };

  const heaviest = shares[0];
  const lightest = shares[shares.length - 1];
  const saturdayIndex = SERVICE_ORDER.indexOf("sat5");
  const saturdayDelta =
    nowByService[saturdayIndex] != null && priorByService[saturdayIndex]
      ? nowByService[saturdayIndex]! / priorByService[saturdayIndex]! - 1
      : null;

  const thinPriority: "High" | "Medium" =
    ages.some((age) => age.tone === "thin" || age.tone === "watch") ? "High" : "Medium";

  return [
    {
      id: "first-time",
      pillar: "First-time family retention",
      title: "Follow up within 24 hours, and start counting guests",
      defaultPriority: "High",
      signal: easterRetention
        ? `${retentionText(easterRetention, "The latest Easter in view")} Headcount cannot see which of those children were first-time guests. The workbook has no guest list, so a spike that fades is the closest signal this file can give.`
        : "No Easter weekend falls inside the current filter. The attendance file also has no first-time guest field, so return rate cannot be computed until check-in starts recording it.",
      research:
        "Faith Perceptions found that only 24% of first-time guests who left contact information received any follow-up within 30 days. Following up within 24 hours — prompt, personal, and pleasant — raises return rates compared with waiting 72 hours or more. One kids ministry that paired a check-in escort with a handwritten postcard and a return-visit invitation moved its second-visit rate from 7% to 38%. About 60% of guests who return a third time connect long-term.",
      sourceLabel: "Lewis Center for Church Leadership — 3 Key Components of Effective Visitor Follow-Up",
      sourceUrl: "https://www.churchleadership.com/leading-ideas/3-key-components-of-effective-visitor-follow-up/",
      sourceDate: "Cites Faith Perceptions' 30-day follow-up finding",
      extraSource: {
        label: "Relevant Children's Ministry — how one ministry moved second visits from 7% to 38%",
        url: "http://www.relevantchildrensministry.com/2022/10/how-to-double-number-of-guests-that.html",
        date: "October 2022",
      },
      actions: [
        "At Saturday 5:00, Sunday 9:00, and Sunday 10:45, ask check-in to mark first-time families. A name, a service, and a child's age is enough to start.",
        "The host who walks them to the room sends a personal note within 24 hours and a handwritten postcard that mentions the conversation, plus a simple invitation to come back.",
        "Review last Sunday's guest names in the Monday team huddle. Do not wait for a monthly report.",
      ],
      watch: "Once guests are logged, watch second-visit rate. Until then, watch weeks 2–4 after Easter and Kids Blast against the four weekends before the event.",
    },
    {
      id: "volunteer-capacity",
      pillar: "Volunteer capacity ahead of growth",
      title: "Recruit the bench before the children arrive",
      defaultPriority: thinPriority,
      signal: `Over the last ${recent.length} weekends in view, SMK is at ${formatRatio(overall)} kids per volunteer overall. Nursery classrooms are at ${formatRatio(ages[0]?.ratio)} (benchmark 1:2–3 for infants and 1:3–4 for toddlers). Preschool is at ${formatRatio(ages[1]?.ratio)} (1:5–6). Elementary is at ${formatRatio(ages[2]?.ratio)} (1:8–10). ${thinnest ? `${thinnest.label} is the tightest room right now.` : ""} Check-in volunteers are outside these classroom ratios.`,
      research:
        "Staff the room at 1:2–3 in the nursery (birth–1), 1:3–4 for toddlers, 1:5–6 in preschool, and 1:8–10 in elementary. Plan a 20–25% absence buffer, and a roster 1.5× to 2× the Sunday team when people serve on a rotation, or the same people burn out. Keep about one team leader per 5–8 volunteers, and about one paid staff per 20–30 active volunteers. Recruitment lands better as “come watch for an hour,” with food and a peer story, than as “we need a teacher.”",
      sourceLabel: "Nick Blevins — Staff & Volunteer Ratios",
      sourceUrl: "https://nickblevins.com/staff-volunteer-ratios/",
      sourceDate: "March 2026",
      extraSource: {
        label: "Lifeway Kids Ministry — recruitment, training, and retention",
        url: "https://kidsministry.lifeway.com/2026/06/26/how-to-make-volunteer-recruitment-training-and-retention-fun-in-kids-ministry/",
        date: "June 26, 2026",
      },
      actions: [
        `Use the planner on the Volunteers tab before a growth push. Start with ${thinnest?.label ?? "the tightest room"} and the safer end of its ratio.`,
        "Run a one-hour Invite to Learn during a live service: tour, food, and a volunteer telling the truth about the role. Offer greeting, check-in, and coach roles, not only teaching.",
        "Appreciate in three layers: a Sunday huddle thank-you, a personal text or postcard each month, and praise in the staff meeting when the volunteer is not in the room. Keep an annual appreciation event.",
      ],
      watch: "Kids per volunteer by age group, and the recruiting gap on the planner when the growth slider moves.",
    },
    {
      id: "parent-events",
      pillar: "Parent partnership and events",
      title: "Invite parents to a moment, not a newsletter",
      defaultPriority: "Medium",
      signal: `${retentionText(winter, "Winter Blast")} ${retentionText(blast, "Kids Blast")} Kids Blast Launch on April 16, 2023 was ${formatInt(all.find((weekend) => weekend.sunday === "2023-04-16")?.kids)} kids. These events are inside the official total. The file cannot see whether parents were personally invited.`,
      research:
        "In Lifeway's November 2025 study of 1,000 ministry leaders and 1,000 parents, 90% of church-going parents say yes when they are specifically invited to a ministry event — an open house, a moment where kids lead or sing, a parent-child experience — rather than only receiving a newsletter. Barna and Awana's September 2025 research found that 64% of kids ministry leaders say churches cannot grow without effective children's ministry, and 62% of parents of 5–14-year-olds say kids ministry was very important in choosing their church.",
      sourceLabel: "Lifeway Research — From Spiritual Childcare to True Partnership",
      sourceUrl: "https://research.lifeway.com/2025/11/06/from-spiritual-childcare-to-true-partnership-empowering-parents-and-student-ministers/",
      sourceDate: "November 6, 2025",
      extraSource: {
        label: "Barna Group and Awana — Children's Ministry in a New Reality",
        url: "https://www.barna.com/research/how-best-to-disciple-children/",
        date: "September 2025",
      },
      actions: [
        "For the next family event, invite specific parents by name to watch their child lead, sing, or share. Do not rely on the newsletter alone.",
        "Schedule the event on a weekend you can compare: four ordinary weekends before, the event, then weeks 2–4 after. That is the retention test already on this dashboard.",
        "Tell parents what their child is learning in a sentence they can repeat at home. Barna found 95% of leaders say discipleship starts at home, while 51% of parents expect the church to lead and 86% say kids learn spiritual lessons at church that parents feel unequipped to teach.",
      ],
      watch: "Kids in weeks 2–4 after the next family event, compared with the four weekends before it.",
    },
    {
      id: "service-load",
      pillar: "Service load balancing",
      title: "Put the strongest welcome where the children already are",
      defaultPriority: heaviest && heaviest.share >= 0.45 ? "High" : "Medium",
      signal: recent.length
        ? `${SERVICE_LABELS[heaviest.key]} carried ${formatInt(heaviest.share * 100)}% of kids across the three regular hours over the last ${recent.length} weekends (${formatInt(heaviest.kids / recent.length)} kids a week). ${SERVICE_LABELS[lightest.key]} carried ${formatInt(lightest.share * 100)}%. Saturday 5:00 is ${formatDelta(saturdayDelta)} versus the same weeks last year.`
        : "Not enough weekends in the current filter to compare service load.",
      research:
        "Lifeway reported in March 2025 that post-pandemic attendance gains — 52% of churches up at least 4%, and 62% among churches of 250 or more — were largely people coming back. The next gains depend on reaching brand-new families and raising new leaders. A new family meets the hour they attend. If that hour is the fullest and the thinnest on volunteers, the church's front door is its hardest room.",
      sourceLabel: "Lifeway Research — Half of Churches Experiencing Post-Pandemic Attendance Growth",
      sourceUrl: "https://research.lifeway.com/2025/03/18/half-of-churches-experiencing-post-pandemic-attendance-growth/",
      sourceDate: "March 18, 2025",
      actions: [
        `Staff and train ${SERVICE_LABELS[heaviest?.key ?? "sun1045"]} first. That is where a guest is most likely to walk in, and where a missing volunteer is felt by the most children.`,
        "Look at Saturday on its own trend, not as a failed Sunday. If it is lighter, say so in guest communication so new families know 5:00 is a real option.",
        "Move a team leader toward the hour with the weakest kid-to-volunteer ratio before asking that hour to grow.",
      ],
      watch: "Service share and kids-per-volunteer by hour on the Services tab, especially Sunday 10:45 against Saturday 5:00.",
    },
    {
      id: "seasonal-dip",
      pillar: "Seasonal dip recovery",
      title: "Plan summer as a smaller room, not a closed one",
      defaultPriority: "Medium",
      signal:
        summer.spring != null && summer.summer != null
          ? `In ${focusYear}, spring weekends (March–May) averaged ${formatInt(summer.spring)} kids and summer (June–August) averaged ${formatInt(summer.summer)}, a ${formatDelta(summer.delta)} change across ${summer.springN} spring and ${summer.summerN} summer weekends. ${priorSummer.delta != null ? `${focusYear - 1} summer versus spring was ${formatDelta(priorSummer.delta)}.` : ""}`
          : `${focusYear} does not yet have both a spring and a summer in this file.`,
      research:
        "The March 2025 Lifeway study is explicit that the post-pandemic rebound was mostly returning people. Future growth means new families. Summer is when a guest's second visit is easiest to lose, because the room looks different and the team is thinner.",
      sourceLabel: "Lifeway Research — Half of Churches Experiencing Post-Pandemic Attendance Growth",
      sourceUrl: "https://research.lifeway.com/2025/03/18/half-of-churches-experiencing-post-pandemic-attendance-growth/",
      sourceDate: "March 18, 2025",
      actions: [
        "In May, tell families what summer kids ministry actually is: which hours, which rooms, and that they are expected.",
        "Use June, while the spring team is still around, to recruit the fall roster. The planner's rotation math is the ask.",
        "Give summer guests the same 24-hour follow-up as Easter guests. A small Sunday is not a reason to skip the postcard.",
      ],
      watch: "Summer average kids versus the March–May baseline, by year, on the monthly heatmap.",
    },
    {
      id: "mentoring",
      pillar: "Adult-to-kid mentoring density",
      title: "Count adults who can know a child's name",
      defaultPriority: adultRatio != null && adultRatio > 8 ? "High" : "Medium",
      signal: `Over the last ${recent.length} weekends, ${formatInt(recentAdults)} adult volunteer-slots and ${formatInt(recentStudents)} student volunteer-slots served alongside ${formatInt(recentKids)} kids. That is ${formatRatio(adultRatio)} kids per adult volunteer. Student leaders are in the overall ${formatRatio(overall)} kids-per-volunteer figure, and they should stay — they are not a substitute for an adult who recognizes a child.`,
      research:
        "Barna and Awana found that only 39% of kids ages 5–14 have a meaningful relationship with another caring adult at church. Separately, 95% of leaders say discipleship starts at home, yet 51% of parents expect the church to lead and 86% say their kids learn spiritual lessons at church that the parents feel unequipped to teach. Only 8% of leaders say it is very easy to evaluate that kind of impact.",
      sourceLabel: "Barna — How Best to Disciple Children",
      sourceUrl: "https://www.barna.com/research/how-best-to-disciple-children/",
      sourceDate: "September 2025",
      extraSource: {
        label: "Barna — Children's Ministry in a New Reality",
        url: "https://production.barna.com/articles/childrens-ministry",
        date: "September 2025",
      },
      actions: [
        "When a room looks “covered,” check the adult column, not only the total volunteer column. Gravity students are a gift and a different role.",
        "Ask each elementary team to greet, by name, the kids who have been there three weeks running. That is the mentoring load this ratio can actually carry.",
        "Give parents one sentence they can ask at lunch. The relationship at church and the conversation at home are the same outcome.",
      ],
      watch: "Adult volunteers per kid on the Volunteers tab, kept separate from student leaders.",
    },
    {
      id: "pipeline",
      pillar: "Early childhood pipeline",
      title: "Read nursery and preschool as one pipeline, then as a room move",
      defaultPriority: ecPrior.share && ecNow.share < ecPrior.share - 0.03 ? "High" : "Medium",
      signal: `Early childhood (nursery + preschool) is ${formatInt(ecNow.share * 100)}% of kids over the last ${recent.length} weekends, versus ${formatInt(ecPrior.share * 100)}% in the same weeks a year earlier. Combining the two ages cancels the August 23, 2026 room move. On the sheet, nursery is averaging ${formatInt(rawNursery)} and preschool ${formatInt(rawPrek)}. Count the 3's back with preschool and those averages become nursery ${formatInt(adjustedNursery)} and preschool ${formatInt(adjustedPrek)}.`,
      research:
        "Barna and Awana's September 2025 research found 64% of kids ministry leaders saying churches cannot grow without effective children's ministry, and 62% of parents saying kids ministry was very important in why they chose a church. A smaller early-childhood share today is a smaller elementary room in a few years. A nursery jump that is really 3-year-olds changing columns is not growth.",
      sourceLabel: "Barna — How Best to Disciple Children",
      sourceUrl: "https://www.barna.com/research/how-best-to-disciple-children/",
      sourceDate: "September 2025",
      actions: [
        "Any time fall 2026 nursery or preschool is shown to leadership, say in the same breath that rooms 111 and 113 moved on August 23. The Age Groups tab has the dashed marker and the shift-adjusted view.",
        "Judge the pipeline on nursery plus preschool together. Judge staffing on the rooms as they are actually assigned now.",
        "If the combined early-childhood share is sliding, recruit infants and preschool before recruiting more elementary teachers.",
      ],
      watch: "Early-childhood share of kids, with the 3's adjustment turned on when comparing to years before August 2026.",
    },
    {
      id: "measurement",
      pillar: "Know whether it is working",
      title: "Close the five open questions, then count something besides heads",
      defaultPriority: open.length > 0 ? "High" : "Medium",
      signal: `This master audited ${formatInt(dataset.anomalies.length)} flags: ${formatInt(explained)} explained, ${formatInt(corrected)} corrected in the master, ${formatInt(filled)} filled from Ministry Platform, and ${formatInt(open.length)} still open for staff. ${open
        .map((anomaly) => `${anomaly.date ? formatLongDate(anomaly.date) : anomaly.period || "Undated"} — ${anomaly.type}`)
        .join("; ")}.`,
      research:
        "Only 8% of kids ministry leaders told Barna and Awana it is very easy to evaluate impact. Headcount is the number this workbook can defend. It is not a discipleship outcome. Awana's retention writing makes the same point from the volunteer side: people stay where they are known, appreciated, and not left to guess whether the work matters.",
      sourceLabel: "Barna — How Best to Disciple Children",
      sourceUrl: "https://www.barna.com/research/how-best-to-disciple-children/",
      sourceDate: "September 2025",
      extraSource: {
        label: "Awana — Retain Volunteer Leaders with These 21 Ideas",
        url: "https://www.awana.org/2023/12/20/retain-volunteer-leaders-with-these-21-ideas/",
        date: "December 20, 2023",
      },
      actions: [
        "Settle the open Ask Staff rows on the Anomalies tab: the two versions of August 5–6, 2023; the February 4, 2024 weekend; the June 7, 2026 preschool student-volunteer count; and the March 29, 2026 Palm Sunday volunteer drop.",
        "Keep dropping each new weekend into Update Data the week it is counted, and export JSON when the number should become the shared master.",
        "Add one question a room leader can answer: which children had an adult, besides a parent, say their name today? Track that beside headcount.",
      ],
      watch: "Open anomaly count, and — when you add it — kids known by name by an adult who is not their parent.",
    },
  ];
}

export function weekendLabel(weekend: Weekend): string {
  return formatWeekend(weekend.saturday, weekend.sunday);
}
