import { Stethoscope } from "lucide-react";

/** Hinweis auf ärztlichen Check – keine Diagnosen. */
export function MedicalNotice() {
  return (
    <div role="note" className="rounded-2xl border border-warning/50 p-3 text-sm">
      <p className="flex items-center gap-2 font-medium">
        <Stethoscope className="size-4 text-warning" aria-hidden /> Vor dem Start: ärztlicher Check
      </p>
      <p className="mt-1 text-muted">
        Lass vor einem grösseren Kaloriendefizit Blutdruck, Blutzucker und Blutfette ärztlich prüfen. Die App berechnet
        Richtwerte nach Standardformeln und stellt keine medizinischen Diagnosen.
      </p>
    </div>
  );
}
