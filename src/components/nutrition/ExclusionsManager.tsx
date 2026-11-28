"use client";
import { useLiveQuery } from "dexie-react-hooks";
import { Ban, Plus, X } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { repos } from "@/data";

/** Ausschlussliste: Diese Zutaten werden nie vorgeschlagen (auch nicht in KI-Ideen). */
export function ExclusionsManager() {
  const list = useLiveQuery(() => repos.food.exclusions(), []);
  const [term, setTerm] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  if (!list) return null;
  return (
    <div className="space-y-3">
      <Card>
        <p className="text-sm text-muted">
          Zutaten auf dieser Liste schlägt die App nie vor. Synonyme werden mitgeprüft (z. B. „Nüsse“ schliesst auch Mandeln
          und Haselnüsse aus). Ein neuer Eintrag entfernt passende Zutaten aus der Lieblingsliste.
        </p>
        <form
          className="mt-3 flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await repos.food.addExclusion(term);
              setTerm("");
              setError(null);
            } catch (err) {
              setError(err instanceof Error ? err.message : "Fehler");
            }
          }}
        >
          <label htmlFor="ex-term" className="sr-only">
            Zutat ausschliessen
          </label>
          <Input id="ex-term" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="z. B. Peperoni" />
          <Button type="submit" variant="primary" aria-label="Ausschluss hinzufügen">
            <Plus />
          </Button>
        </form>
        {error && (
          <p role="alert" className="mt-1 text-sm text-danger">
            {error}
          </p>
        )}
      </Card>
      <ul className="flex flex-wrap gap-2">
        {list.map((e) => (
          <li key={e.id}>
            <span className="inline-flex min-h-10 items-center gap-1 rounded-full border border-danger/50 pl-3 text-sm">
              <Ban className="size-4 text-danger" aria-hidden /> {e.term}
              <Button size="icon-sm" variant="ghost" aria-label={`${e.term} von der Ausschlussliste entfernen`} onClick={() => repos.food.removeExclusion(e.id)}>
                <X />
              </Button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
