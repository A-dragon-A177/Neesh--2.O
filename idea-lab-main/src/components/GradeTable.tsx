import { PioneerGradeBadge } from "@/components/pioneer/PioneerGradeBadge";
import { VISIBLE_GRADE_ROWS } from "@/constants/gradeLadder";

/** What each Explorer grade needs. Cards on a phone, a table on wider screens. */
export function GradeTable() {
  return (
    <>
      <ul className="space-y-3 md:hidden">
        {VISIBLE_GRADE_ROWS.map((g) => (
          <li key={g.grade} className="rounded-2xl border border-border p-4">
            <div className="flex items-center justify-between gap-3">
              <PioneerGradeBadge grade={g.grade} size="sm" />
              <span className="text-sm font-bold text-link">{g.priceLabel}</span>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {g.grade === "NEW"
                ? "Everyone starts here."
                : `${g.founders} Signatures, ${g.huddles} Huddles${g.paidHuddles ? ` (${g.paidHuddles} paid)` : ""}, ${g.minRating?.toFixed(1)}+ rating, ${g.days} days, ${g.streak}-day streak.`}
            </p>
          </li>
        ))}
      </ul>
      <table className="hidden w-full text-left text-[15px] md:table">
        <thead>
          <tr className="border-b border-border text-sm text-muted-foreground">
            {["Grade", "Signatures", "Huddles", "Rating", "Days active", "Streak", "Highest Huddle price"].map((h) => (
              <th key={h} scope="col" className="px-3 py-3 font-semibold first:pl-0">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {VISIBLE_GRADE_ROWS.map((g) => (
            <tr key={g.grade}>
              <td className="py-3 pr-3">
                <PioneerGradeBadge grade={g.grade} size="sm" />
              </td>
              <td className="px-3 py-3">{g.founders}</td>
              <td className="px-3 py-3">
                {g.huddles}
                {g.paidHuddles > 0 && ` (${g.paidHuddles} paid)`}
              </td>
              <td className="px-3 py-3">{g.minRating === null ? "None" : `${g.minRating.toFixed(1)}+`}</td>
              <td className="px-3 py-3">{g.days}</td>
              <td className="px-3 py-3">{g.streak} days</td>
              <td className="px-3 py-3 font-bold text-link">{g.priceLabel}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
