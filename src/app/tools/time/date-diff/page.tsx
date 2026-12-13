"use client";

import { faCalendarDay } from "@fortawesome/free-solid-svg-icons/faCalendarDay";
import { faCalendarDays } from "@fortawesome/free-solid-svg-icons/faCalendarDays";
import { useEffect, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { CopyButton } from "@/components/CopyButton";
import {
  SegmentedControl,
  ToolbarCheckbox,
  ToolbarGroup,
  ToolbarSelect,
} from "@/components/Toolbar";
import {
  ToolAction,
  ToolEmptyState,
  ToolFieldHeader,
} from "@/components/tool/ToolFields";
import {
  ToolBody,
  ToolCard,
  ToolFootnote,
  ToolHeader,
  ToolHint,
  ToolLiveRegion,
  ToolMeta,
  ToolOptionsBar,
  ToolPage,
  ToolStatusStack,
} from "@/components/tool/ToolScaffold";
import { Input } from "@/components/ui/input";
import { useAnnouncement } from "@/hooks/useAnnouncement";
import {
  type DurationUnit,
  dateDifference,
  describeDifference,
  formatLongDate,
  type PlainDate,
  parsePlainDate,
  shiftDate,
  toDateValue,
} from "@/lib/date-diff";
import { toolName } from "@/lib/tools";
import { parseNonNegativeInt } from "@/lib/utils";

type Mode = "between" | "shift";

const unitOptions: { value: DurationUnit; label: string }[] = [
  { value: "days", label: "Days" },
  { value: "weeks", label: "Weeks" },
  { value: "months", label: "Months" },
  { value: "years", label: "Years" },
];

/** Today in the visitor's own calendar. */
function today(): PlainDate {
  const now = new Date();
  return {
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
  };
}

function plural(n: number, word: string) {
  return `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;
}

export default function DateCalculator() {
  const [mode, setMode] = useState<Mode>("between");
  // Filled after mount: the prerendered page cannot know today's date.
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [includeEnd, setIncludeEnd] = useState(false);
  const [direction, setDirection] = useState<"add" | "subtract">("add");
  const [amount, setAmount] = useState("30");
  const [unit, setUnit] = useState<DurationUnit>("days");

  useEffect(() => {
    setStart((current) => current || toDateValue(today()));
  }, []);

  const startDate = start ? parsePlainDate(start) : null;
  const endDate = end ? parsePlainDate(end) : null;
  const count = parseNonNegativeInt(amount);

  const diff =
    mode === "between" && startDate && endDate
      ? dateDifference(startDate, endDate, includeEnd)
      : null;
  const shifted =
    mode === "shift" && startDate && count !== null && count <= 100_000
      ? shiftDate(startDate, direction === "add" ? count : -count, unit)
      : null;
  const shiftedValid =
    shifted !== null && shifted.date.year >= 1 && shifted.date.year <= 9999;

  const inputError =
    (start && !startDate) || (mode === "between" && end && !endDate)
      ? "Enter a complete date."
      : mode === "shift" && (count === null || count > 100_000)
        ? "Enter a whole number from 0 to 100,000."
        : shifted && !shiftedValid
          ? "The result falls outside the years 1 to 9999."
          : null;

  const rows = diff
    ? [
        {
          label: "Difference",
          value: `${diff.negative ? "−" : ""}${describeDifference(diff)}`,
        },
        { label: "Total days", value: plural(diff.totalDays, "day") },
        {
          label: "Weeks",
          value: `${plural(diff.weeks, "week")}${diff.weekDays ? ` and ${plural(diff.weekDays, "day")}` : ""}`,
        },
        {
          label: "Business days",
          value: plural(diff.businessDays, "day"),
        },
      ]
    : [];

  const announcement = useAnnouncement(
    diff
      ? `${describeDifference(diff)}, ${plural(diff.totalDays, "day")} in total.`
      : shifted && shiftedValid
        ? `${formatLongDate(shifted.date)}.`
        : "",
    500,
    `${mode}|${start}|${end}|${includeEnd}|${direction}|${amount}|${unit}`,
  );

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/time/date-diff")}
        description="Count the days, weeks, months and business days between two dates, or add and subtract time from a date"
      />

      <ToolCard>
        <ToolOptionsBar
          primary={
            <ToolbarGroup label="Calculate">
              <SegmentedControl
                value={mode}
                onChange={setMode}
                ariaLabel="Calculation"
                options={[
                  { value: "between", label: "Between dates" },
                  { value: "shift", label: "Add / subtract" },
                ]}
              />
            </ToolbarGroup>
          }
        >
          {mode === "between" ? (
            <ToolbarCheckbox
              checked={includeEnd}
              onChange={setIncludeEnd}
              label="Include end date"
            />
          ) : (
            <ToolbarGroup label="Unit" htmlFor="date-unit">
              <ToolbarSelect
                id="date-unit"
                value={unit}
                onChange={(value) => setUnit(value as DurationUnit)}
                options={unitOptions}
              />
            </ToolbarGroup>
          )}
        </ToolOptionsBar>

        <ToolStatusStack>
          {inputError && (
            <AlertBox variant="error">
              <span>{inputError}</span>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolBody>
          <div className="grid gap-4 sm:grid-cols-2">
            <section>
              <ToolFieldHeader label="Start Date" htmlFor="date-start">
                <ToolAction
                  icon={faCalendarDay}
                  onClick={() => setStart(toDateValue(today()))}
                >
                  Today
                </ToolAction>
              </ToolFieldHeader>
              <Input
                id="date-start"
                type="date"
                value={start}
                onChange={(e) => setStart(e.target.value)}
                className="h-10 font-mono"
              />
            </section>
            {mode === "between" ? (
              <section>
                <ToolFieldHeader label="End Date" htmlFor="date-end">
                  <ToolAction
                    icon={faCalendarDay}
                    onClick={() => setEnd(toDateValue(today()))}
                  >
                    Today
                  </ToolAction>
                </ToolFieldHeader>
                <Input
                  id="date-end"
                  type="date"
                  value={end}
                  onChange={(e) => setEnd(e.target.value)}
                  className="h-10 font-mono"
                />
              </section>
            ) : (
              <section>
                <ToolFieldHeader label="Amount" htmlFor="date-amount" />
                <div className="flex items-center gap-2">
                  <SegmentedControl
                    value={direction}
                    onChange={setDirection}
                    ariaLabel="Add or subtract"
                    options={[
                      { value: "add", label: "Add" },
                      { value: "subtract", label: "Subtract" },
                    ]}
                  />
                  <Input
                    id="date-amount"
                    type="text"
                    inputMode="numeric"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="h-10 w-28 font-mono"
                    spellCheck={false}
                  />
                </div>
              </section>
            )}
          </div>
        </ToolBody>

        {diff ? (
          <div className="border-t border-border">
            <ToolFieldHeader label="Result" className="mb-0 px-4 py-3">
              <CopyButton
                text={rows
                  .map((row) => `${row.label}: ${row.value}`)
                  .join("\n")}
              />
            </ToolFieldHeader>
            <dl className="divide-y divide-border">
              {rows.map((row) => (
                <div
                  key={row.label}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3"
                >
                  <dt>
                    <ToolMeta>{row.label}</ToolMeta>
                  </dt>
                  <dd className="font-mono text-sm text-foreground">
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        ) : shifted && shiftedValid ? (
          <div className="border-t border-border px-4 py-4">
            <ToolFieldHeader label="Resulting Date">
              <CopyButton text={toDateValue(shifted.date)} />
            </ToolFieldHeader>
            <output className="block text-lg font-semibold text-foreground">
              {formatLongDate(shifted.date)}
            </output>
            <ToolMeta className="mt-1 block font-mono">
              {toDateValue(shifted.date)}
            </ToolMeta>
            {shifted.clamped && (
              <ToolHint id="date-clamped">
                The start day does not exist in that month, so the result is its
                last day.
              </ToolHint>
            )}
          </div>
        ) : (
          !inputError && (
            <ToolEmptyState icon={faCalendarDays} className="mx-4 mb-4">
              {mode === "between"
                ? "The difference appears here as you type"
                : "The resulting date appears here as you type"}
            </ToolEmptyState>
          )
        )}
        <ToolLiveRegion message={announcement} />
      </ToolCard>

      <ToolFootnote>
        Dates are whole calendar days, so daylight saving never shifts a result.
        Months are counted from the start date: 31 January plus one month is the
        last day of February. Business days are Monday to Friday; public
        holidays are not known, so subtract any that apply. Nothing is sent
        anywhere.
      </ToolFootnote>
    </ToolPage>
  );
}
