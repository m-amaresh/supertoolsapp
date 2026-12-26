import type {
  CategoryComparisonContent,
  ComparisonTableContent,
} from "@/lib/category-comparison";
import { cn } from "@/lib/utils";

function ComparisonTable({ caption, columns, rows }: ComparisonTableContent) {
  const [nameColumn, ...valueColumns] = columns;
  return (
    <div className="overflow-x-auto rounded-md border border-border">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-muted/40 text-muted-foreground">
          <tr>
            <th scope="col" className="px-3 py-2 font-medium whitespace-nowrap">
              {nameColumn.label}
            </th>
            {valueColumns.map((column) => (
              <th
                key={column.label}
                scope="col"
                className={cn(
                  "px-3 py-2 font-medium whitespace-nowrap",
                  column.kind === "number" && "text-right",
                )}
              >
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, ...values]) => (
            <tr key={name} className="border-t border-border">
              <th
                scope="row"
                className={cn(
                  "px-3 py-2 font-normal whitespace-nowrap",
                  nameColumn.kind !== "text" && "font-mono",
                )}
              >
                {name}
              </th>
              {valueColumns.map((column, i) => (
                <td
                  key={column.label}
                  className={cn(
                    "px-3 py-2",
                    column.kind === "text"
                      ? "whitespace-nowrap md:min-w-32 md:whitespace-normal"
                      : "font-mono whitespace-nowrap",
                    column.kind === "number" && "text-right",
                  )}
                >
                  {values[i]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The comparison every category hub shows below its tools. */
export function CategoryComparison({
  heading,
  intro,
  tables,
  note,
}: CategoryComparisonContent) {
  return (
    <section aria-labelledby="category-comparison" className="mt-8 max-w-3xl">
      <h2
        id="category-comparison"
        className="text-lg font-semibold tracking-tight text-foreground"
      >
        {heading}
      </h2>
      <p className="mt-2 max-w-prose text-base leading-relaxed text-muted-foreground">
        {intro}
      </p>
      {tables.map((table) => (
        <div key={table.title}>
          <h3 className="mt-6 mb-2 text-base font-semibold text-foreground">
            {table.title}
          </h3>
          <ComparisonTable {...table} />
        </div>
      ))}
      <p className="mt-3 max-w-prose text-sm text-muted-foreground">{note}</p>
    </section>
  );
}
