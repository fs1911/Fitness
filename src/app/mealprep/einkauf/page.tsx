"use client";
import { useLiveQuery } from "dexie-react-hooks";
import { ArrowLeft, Copy, Download, Printer } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, SectionTitle } from "@/components/ui/card";
import { repos } from "@/data";
import { loadWeek, toggleShopping } from "@/data/mealPrepService";
import { formatDate } from "@/domain/format";
import { addDays, cycleStart, shoppingList, shoppingListText } from "@/domain/mealPrep";
import { useQueryParam } from "@/hooks/useQueryParam";
import { downloadText } from "@/lib/utils";

export default function ShoppingPage() {
  return (
    <React.Suspense fallback={<p className="py-10 text-center text-muted">Lädt …</p>}>
      <Shopping />
    </React.Suspense>
  );
}

function Shopping() {
  const param = useQueryParam("woche");
  const weekStart = param && /^\d{4}-\d{2}-\d{2}$/.test(param) ? cycleStart(param) : cycleStart(new Date());
  const [msg, setMsg] = React.useState<string | null>(null);
  const data = useLiveQuery(async () => {
    const w = await loadWeek(repos, weekStart).catch(() => null);
    if (!w) return null;
    const groups = shoppingList(w.meals, await repos.food.ingredientMap());
    const checked = new Set((await repos.db.shoppingChecks.get(weekStart))?.checked ?? []);
    return { groups, checked, empty: w.meals.length === 0 };
  }, [weekStart]);

  if (data === undefined) return <p className="py-10 text-center text-muted">Lädt …</p>;
  if (data === null || data.empty) {
    return (
      <EmptyState
        title="Noch keine geplanten Mahlzeiten"
        action={
          <Button asChild>
            <Link href="/mealprep/">Woche planen</Link>
          </Button>
        }
      />
    );
  }
  const text = `Einkaufsliste ${formatDate(weekStart)} – ${formatDate(addDays(weekStart, 6))}\n\n${shoppingListText(data.groups, data.checked)}`;

  return (
    <div>
      <Link href="/mealprep/" className="mb-2 inline-flex min-h-11 items-center gap-1 text-sm text-muted print:hidden">
        <ArrowLeft className="size-4" aria-hidden /> Meal-Prep
      </Link>
      <h1 className="text-2xl font-semibold">Einkaufsliste</h1>
      <p className="text-sm text-muted">
        Zyklus ab {formatDate(weekStart)} · nur Planungstage (keine Freestyle-Tage) · auf Packungen gerundet
      </p>

      <div className="mt-3 flex flex-wrap gap-2 print:hidden">
        <Button
          size="sm"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text);
              setMsg("In die Zwischenablage kopiert.");
            } catch {
              setMsg("Kopieren nicht möglich – bitte als Datei herunterladen.");
            }
          }}
        >
          <Copy aria-hidden /> Text kopieren
        </Button>
        <Button size="sm" onClick={() => downloadText(`einkaufsliste-${weekStart}.txt`, text, "text/plain;charset=utf-8")}>
          <Download aria-hidden /> Als Text
        </Button>
        <Button size="sm" onClick={() => window.print()}>
          <Printer aria-hidden /> PDF / Drucken
        </Button>
      </div>
      {msg && (
        <p role="status" className="mt-1 text-sm text-muted print:hidden">
          {msg}
        </p>
      )}

      {data.groups.map((g) => (
        <section key={g.department}>
          <SectionTitle>{g.department}</SectionTitle>
          <Card className="p-0">
            <ul className="divide-y divide-border">
              {g.items.map((i) => {
                const isChecked = data.checked.has(i.ingredientId);
                return (
                  <li key={i.ingredientId}>
                    <label className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2">
                      <input
                        type="checkbox"
                        className="size-5 accent-[var(--accent)]"
                        checked={isChecked}
                        onChange={() => toggleShopping(repos, weekStart, i.ingredientId)}
                      />
                      <span className={`min-w-0 flex-1 ${isChecked ? "text-muted line-through" : ""}`}>{i.name}</span>
                      <span className="tabular text-right text-sm text-muted">
                        {i.packs && i.packSizeG ? (
                          <>
                            {i.packs} × {i.packSizeG} g
                            <span className="block text-xs">benötigt {i.neededG} g</span>
                          </>
                        ) : (
                          `${i.neededG} g`
                        )}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </Card>
        </section>
      ))}
      <p className="mt-3 text-xs text-muted print:hidden">Abgehakt = vorrätig oder gekauft; erscheint nicht im Text-Export.</p>
    </div>
  );
}
