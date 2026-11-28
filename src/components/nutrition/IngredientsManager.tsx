"use client";
import { useLiveQuery } from "dexie-react-hooks";
import { Plus, Star, Trash2 } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Badge, Card, SectionTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/input";
import { repos } from "@/data";
import { parseNumber } from "@/domain/parse";
import { DEPARTMENTS, FOOD_CATEGORIES, FOOD_CATEGORY_LABELS, isExcluded, type Department, type FoodCategory } from "@/domain/food";

/** Lieblingsliste (Zutaten und ganze Gerichte) und Zutatendatenbank. */
export function IngredientsManager() {
  const data = useLiveQuery(async () => {
    const [ingredients, prefs, terms] = await Promise.all([repos.food.ingredients(), repos.food.prefs(), repos.food.exclusionTerms()]);
    return { ingredients, prefs, terms };
  }, []);
  const [pick, setPick] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [newOpen, setNewOpen] = React.useState(false);
  const [dishOpen, setDishOpen] = React.useState(false);
  if (!data) return <p className="py-6 text-muted">Lädt …</p>;

  const ingById = new Map(data.ingredients.map((i) => [i.id, i]));
  const favIds = new Set(data.prefs.filter((p) => p.kind === "ingredient").map((p) => p.ingredientId));
  const available = data.ingredients.filter((i) => !favIds.has(i.id) && !isExcluded(i, data.terms));

  async function add() {
    if (!pick) return;
    setError(null);
    try {
      await repos.food.addFavoriteIngredient(pick);
      setPick("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Fehler");
    }
  }

  return (
    <div>
      <Card className="space-y-2">
        <Field label="Zutat zur Lieblingsliste hinzufügen" htmlFor="fav-pick">
          <div className="flex gap-2">
            <Select id="fav-pick" value={pick} onChange={(e) => setPick(e.target.value)}>
              <option value="">Zutat wählen …</option>
              {FOOD_CATEGORIES.map((c) => (
                <optgroup key={c} label={FOOD_CATEGORY_LABELS[c]}>
                  {available
                    .filter((i) => i.category === c)
                    .map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name}
                      </option>
                    ))}
                </optgroup>
              ))}
            </Select>
            <Button variant="primary" onClick={add} disabled={!pick} aria-label="Hinzufügen">
              <Plus />
            </Button>
          </div>
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => setNewOpen(true)}>
            <Plus aria-hidden /> Eigene Zutat (Etikettwerte)
          </Button>
          <Button size="sm" variant="outline" onClick={() => setDishOpen(true)}>
            <Plus aria-hidden /> Lieblingsgericht
          </Button>
        </div>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </Card>

      {FOOD_CATEGORIES.map((c) => {
        const prefs = data.prefs.filter((p) => p.kind === "ingredient" && ingById.get(p.ingredientId!)?.category === c);
        if (prefs.length === 0) return null;
        return (
          <section key={c}>
            <SectionTitle>{FOOD_CATEGORY_LABELS[c]}</SectionTitle>
            <ul className="space-y-2">
              {prefs.map((p) => {
                const i = ingById.get(p.ingredientId!)!;
                return (
                  <li key={p.id}>
                    <Card className="flex items-center gap-2 p-3">
                      <div className="min-w-0 flex-1">
                        <p className="font-medium">{i.name}</p>
                        <p className="tabular text-xs text-muted">
                          pro 100 g: {i.per100.kcal} kcal · P {i.per100.protein} g · KH {i.per100.carbs} g · F {i.per100.fat} g
                        </p>
                        <Badge className="mt-1">{i.source === "own" ? "eigene Angabe" : "Richtwert, generisch"}</Badge>
                      </div>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-pressed={p.favorite}
                        aria-label={p.favorite ? `${i.name}: Favorit entfernen` : `${i.name} als Favorit markieren`}
                        className={p.favorite ? "text-warning" : "text-muted"}
                        onClick={() => repos.food.togglePrefFavorite(p.id)}
                      >
                        <Star className={p.favorite ? "fill-current" : ""} />
                      </Button>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        className="text-muted hover:text-danger"
                        aria-label={`${i.name} aus Lieblingsliste entfernen`}
                        onClick={() => repos.food.removePref(p.id)}
                      >
                        <Trash2 />
                      </Button>
                    </Card>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}

      {data.prefs.some((p) => p.kind === "dish") && (
        <section>
          <SectionTitle>Lieblingsgerichte</SectionTitle>
          <ul className="space-y-2">
            {data.prefs
              .filter((p) => p.kind === "dish")
              .map((p) => (
                <li key={p.id}>
                  <Card className="flex items-center gap-2 p-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{p.dishName}</p>
                      <p className="text-xs text-muted">
                        {(p.dishIngredientIds ?? []).map((id) => ingById.get(id)?.name ?? "?").join(", ")}
                      </p>
                    </div>
                    <Button size="icon-sm" variant="ghost" aria-label={`${p.dishName} entfernen`} onClick={() => repos.food.removePref(p.id)}>
                      <Trash2 />
                    </Button>
                  </Card>
                </li>
              ))}
          </ul>
        </section>
      )}

      {newOpen && <NewIngredientDialog onClose={() => setNewOpen(false)} />}
      {dishOpen && (
        <FavoriteDishDialog
          onClose={() => setDishOpen(false)}
          options={data.ingredients.filter((i) => !isExcluded(i, data.terms))}
        />
      )}
    </div>
  );
}

function NewIngredientDialog({ onClose }: { onClose: () => void }) {
  const [name, setName] = React.useState("");
  const [cat, setCat] = React.useState<FoodCategory>("protein");
  const [dep, setDep] = React.useState<Department>("Fleisch & Fisch");
  const [v, setV] = React.useState({ kcal: "", protein: "", carbs: "", fat: "", pack: "" });
  const [error, setError] = React.useState<string | null>(null);
  const field = (k: keyof typeof v, label: string) => (
    <Field label={label} htmlFor={`ni-${k}`}>
      <Input id={`ni-${k}`} inputMode="decimal" value={v[k]} onChange={(e) => setV((x) => ({ ...x, [k]: e.target.value }))} />
    </Field>
  );
  async function save() {
    try {
      const n = (s: string, label: string) => {
        const x = parseNumber(s);
        if (x === null) throw new Error(`${label}: bitte Zahl eingeben.`);
        return x;
      };
      await repos.food.addIngredient({
        name,
        category: cat,
        department: dep,
        per100: { kcal: n(v.kcal, "kcal"), protein: n(v.protein, "Protein"), carbs: n(v.carbs, "Kohlenhydrate"), fat: n(v.fat, "Fett") },
        packSizeG: v.pack ? n(v.pack, "Packung") : undefined,
      });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Fehler");
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Eigene Zutat"
      description="Werte vom Etikett pro 100 g (Rohgewicht bzw. wie verkauft)."
      footer={
        <>
          <Button onClick={onClose}>Abbrechen</Button>
          <Button variant="primary" onClick={save}>
            Speichern
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Name" htmlFor="ni-name">
          <Input id="ni-name" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Kategorie" htmlFor="ni-cat">
            <Select id="ni-cat" value={cat} onChange={(e) => setCat(e.target.value as FoodCategory)}>
              {FOOD_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {FOOD_CATEGORY_LABELS[c]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Abteilung" htmlFor="ni-dep">
            <Select id="ni-dep" value={dep} onChange={(e) => setDep(e.target.value as Department)}>
              {DEPARTMENTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </Select>
          </Field>
          {field("kcal", "kcal / 100 g")}
          {field("protein", "Protein g / 100 g")}
          {field("carbs", "Kohlenhydrate g / 100 g")}
          {field("fat", "Fett g / 100 g")}
          {field("pack", "Packung (g, optional)")}
        </div>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}

function FavoriteDishDialog({ onClose, options }: { onClose: () => void; options: { id: string; name: string }[] }) {
  const [name, setName] = React.useState("");
  const [ids, setIds] = React.useState<string[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Lieblingsgericht"
      description="Name und Zutaten. Die Zutaten landen auch in der Lieblingsliste, damit der Generator sie verwenden kann."
      footer={
        <>
          <Button onClick={onClose}>Abbrechen</Button>
          <Button
            variant="primary"
            onClick={async () => {
              try {
                await repos.food.addFavoriteDish(name, ids);
                for (const id of ids) await repos.food.addFavoriteIngredient(id);
                onClose();
              } catch (e) {
                setError(e instanceof Error ? e.message : "Fehler");
              }
            }}
          >
            Speichern
          </Button>
        </>
      }
    >
      <Field label="Name" htmlFor="fd-name">
        <Input id="fd-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Poulet-Curry mit Reis" />
      </Field>
      <fieldset className="mt-3">
        <legend className="mb-1 text-sm font-medium text-muted">Zutaten</legend>
        <div className="grid max-h-64 grid-cols-2 gap-1 overflow-y-auto">
          {options.map((o) => (
            <label key={o.id} className="flex min-h-10 items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-5 accent-[var(--accent)]"
                checked={ids.includes(o.id)}
                onChange={(e) => setIds((x) => (e.target.checked ? [...x, o.id] : x.filter((y) => y !== o.id)))}
              />
              {o.name}
            </label>
          ))}
        </div>
      </fieldset>
      {error && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
    </Dialog>
  );
}
