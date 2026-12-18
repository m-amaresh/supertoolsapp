"use client";

import { faClock } from "@fortawesome/free-solid-svg-icons/faClock";
import { faEarthAmericas } from "@fortawesome/free-solid-svg-icons/faEarthAmericas";
import { faXmark } from "@fortawesome/free-solid-svg-icons/faXmark";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useEffect, useMemo, useState } from "react";
import { AlertBox } from "@/components/AlertBox";
import { CopyButton } from "@/components/CopyButton";
import {
  ToolbarCheckbox,
  ToolbarGroup,
  ToolbarSelect,
} from "@/components/Toolbar";
import { InputActions } from "@/components/tool/InputActions";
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
  ToolLiveRegion,
  ToolMeta,
  ToolOptionsBar,
  ToolPage,
  ToolStatusStack,
} from "@/components/tool/ToolScaffold";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAnnouncement } from "@/hooks/useAnnouncement";
import {
  currentZoneName,
  formatOffset,
  formatWallDate,
  formatWallTime,
  listTimeZones,
  parseWallTime,
  resolveWallTime,
  timeInZone,
  toInputValue,
  wallTimeAt,
  zoneAliases,
  zoneLabel,
  zoneParts,
} from "@/lib/timezone";
import { toolName } from "@/lib/tools";

const DEFAULT_TARGETS = [
  "UTC",
  "America/Los_Angeles",
  "America/New_York",
  "Europe/London",
  "Europe/Berlin",
  "Asia/Kolkata",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Sydney",
];

function dayShiftLabel(shift: number): string | null {
  if (shift === 0) return null;
  const days = Math.abs(shift);
  return `${shift > 0 ? "+" : "−"}${days} ${days === 1 ? "day" : "days"}`;
}

export default function TimeZoneConverter() {
  const [zones, setZones] = useState(() => listTimeZones());
  const [localZone, setLocalZone] = useState<string>();
  const zoneOptions = useMemo(
    () =>
      zones.map((zone) => ({
        value: zone,
        label: zoneLabel(zone),
        aliases: zoneAliases(zone, localZone),
      })),
    [zones, localZone],
  );
  // Set after mount: the prerendered page cannot know the visitor's clock
  // or zone, and guessing would mismatch on hydration.
  const [value, setValue] = useState("");
  const [source, setSource] = useState("UTC");
  const [targets, setTargets] = useState<string[]>(DEFAULT_TARGETS);
  const [hour12, setHour12] = useState(false);

  useEffect(() => {
    const local = currentZoneName(
      Intl.DateTimeFormat().resolvedOptions().timeZone,
    );
    setZones(listTimeZones(local));
    setLocalZone(local || undefined);
    setSource(local || "UTC");
  }, []);

  // Now keeps the instant it read, not only the wall time it shows: in the
  // hour that repeats when clocks go back, reading that wall time back would
  // give the first occurrence, an hour before now. The pin lasts until the
  // time or the zone is changed.
  const [pinned, setPinned] = useState<{
    value: string;
    source: string;
    instant: number;
  } | null>(null);
  const setNow = () => {
    const instant = Math.floor(Date.now() / 60_000) * 60_000;
    const next = toInputValue(wallTimeAt(instant, source));
    setValue(next);
    setPinned({ value: next, source, instant });
  };

  const wall = value ? parseWallTime(value) : null;
  const read = wall ? resolveWallTime(wall, source) : null;
  const pinnedInstant =
    pinned && pinned.value === value && pinned.source === source
      ? pinned.instant
      : null;
  const resolved =
    read && pinnedInstant !== null ? { ...read, instant: pinnedInstant } : read;
  const secondOccurrence =
    read?.status === "repeated" &&
    pinnedInstant !== null &&
    pinnedInstant !== read.instant;
  const rows =
    wall && resolved
      ? targets.map((zone) => timeInZone(resolved.instant, zone, wall))
      : [];

  const copyText = rows
    .map(
      (row) =>
        `${zoneLabel(row.zone)}: ${formatWallDate(row.wall)} ${formatWallTime(row.wall, hour12)} (UTC${formatOffset(row.offset)})`,
    )
    .join("\n");

  // The token is the copied text itself, so any change to what is shown,
  // the clock format included, announces again.
  const announcement = useAnnouncement(
    rows.length > 0 ? `Converted to ${rows.length} time zones.` : "",
    600,
    copyText,
  );

  const addable = zoneOptions.filter(
    (option) => !targets.includes(option.value),
  );

  return (
    <ToolPage>
      <ToolHeader
        title={toolName("/tools/time/timezone")}
        description="See one date and time across time zones, with daylight saving handled by your browser's time-zone database"
      />

      <ToolCard>
        <ToolOptionsBar
          primary={
            <ToolbarGroup label="From" htmlFor="tz-source">
              <ToolbarSelect
                id="tz-source"
                value={source}
                onChange={(zone) => {
                  setPinned(null);
                  setSource(zone);
                }}
                options={zoneOptions}
              />
            </ToolbarGroup>
          }
        >
          <ToolbarCheckbox
            checked={hour12}
            onChange={setHour12}
            label="12-hour clock"
          />
        </ToolOptionsBar>

        <ToolStatusStack>
          {value && !wall && (
            <AlertBox variant="error">
              <span>Enter a complete date and time.</span>
            </AlertBox>
          )}
          {resolved?.status === "skipped" && (
            <AlertBox variant="warn">
              <span>
                That time does not exist in {zoneLabel(source)}: the clocks
                jumped forward then. It is shown as the same moment after the
                jump.
              </span>
            </AlertBox>
          )}
          {resolved?.status === "repeated" && (
            <AlertBox variant="warn">
              <span>
                That time happens twice in {zoneLabel(source)}, because the
                clocks went back.{" "}
                {secondOccurrence
                  ? "The second occurrence, which is now, is shown."
                  : "The first occurrence is shown."}
              </span>
            </AlertBox>
          )}
        </ToolStatusStack>

        <ToolBody>
          <section>
            <ToolFieldHeader
              label="Date and Time to Convert"
              htmlFor="tz-datetime"
            >
              <InputActions
                onClear={
                  value
                    ? () => {
                        setPinned(null);
                        setValue("");
                      }
                    : undefined
                }
              >
                <ToolAction icon={faClock} onClick={setNow}>
                  Now
                </ToolAction>
              </InputActions>
            </ToolFieldHeader>
            <Input
              id="tz-datetime"
              type="datetime-local"
              value={value}
              onChange={(e) => {
                setPinned(null);
                setValue(e.target.value);
              }}
              className="h-10 font-mono"
            />
          </section>
        </ToolBody>

        {rows.length > 0 ? (
          <div className="border-t border-border">
            <ToolFieldHeader
              label="In Other Time Zones"
              className="mb-0 px-4 py-3"
            >
              <CopyButton text={copyText} />
            </ToolFieldHeader>
            <ul className="divide-y divide-border" data-slot="tz-rows">
              {rows.map((row) => {
                const shift = dayShiftLabel(row.dayShift);
                return (
                  <li
                    key={row.zone}
                    data-zone={row.zone}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto_auto]"
                  >
                    <div className="min-w-0 wrap-anywhere">
                      <span className="block text-sm font-medium text-foreground">
                        {zoneParts(row.zone).city}
                      </span>
                      <ToolMeta>
                        {[
                          zoneParts(row.zone).region,
                          `UTC${formatOffset(row.offset)}`,
                          row.abbreviation &&
                          !row.abbreviation.startsWith("GMT") &&
                          row.abbreviation !== "UTC"
                            ? row.abbreviation
                            : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </ToolMeta>
                    </div>
                    <div className="col-start-1 sm:col-auto sm:text-right">
                      <span className="block font-mono text-base text-foreground tabular-nums">
                        {formatWallTime(row.wall, hour12)}
                      </span>
                      <ToolMeta>
                        {formatWallDate(row.wall)}
                        {shift && ` (${shift})`}
                      </ToolMeta>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="col-start-2 row-span-2 row-start-1 sm:col-auto sm:row-auto"
                      aria-label={`Remove ${zoneLabel(row.zone)}`}
                      onClick={() =>
                        setTargets((current) =>
                          current.filter((zone) => zone !== row.zone),
                        )
                      }
                    >
                      <FontAwesomeIcon
                        icon={faXmark}
                        className="h-3 w-3"
                        aria-hidden="true"
                      />
                    </Button>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : (
          wall === null &&
          !value && (
            <ToolEmptyState icon={faEarthAmericas} className="mx-4 mb-4">
              Times in other zones appear here as you type
            </ToolEmptyState>
          )
        )}

        <div className="flex flex-wrap items-center gap-2 border-t border-border px-4 py-3">
          <ToolbarGroup label="Add a time zone" htmlFor="tz-add">
            <ToolbarSelect
              id="tz-add"
              value=""
              placeholder="Choose a zone"
              onChange={(zone) =>
                setTargets((current) =>
                  current.includes(zone) ? current : [...current, zone],
                )
              }
              options={addable}
            />
          </ToolbarGroup>
          {targets.length === 0 && (
            <ToolMeta>Add at least one zone to convert to.</ToolMeta>
          )}
        </div>
        <ToolLiveRegion message={announcement} />
      </ToolCard>

      <ToolFootnote>
        Offsets and daylight-saving dates come from your browser&apos;s own
        time-zone database, so they are as current as your browser. A time
        skipped or repeated by a clock change is flagged. Nothing is sent
        anywhere.
      </ToolFootnote>
    </ToolPage>
  );
}
