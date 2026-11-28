import { ChefHat, ChevronRight, Dumbbell, HeartPulse, History, Settings } from "lucide-react";
import Link from "next/link";
import { Card } from "@/components/ui/card";

const ITEMS = [
  { href: "/mealprep/", label: "Meal-Prep", text: "Wochenplan, Kochsessions, Einkaufsliste", icon: ChefHat },
  { href: "/cardio/", label: "Cardio", text: "Zone 2, Garmin-Import, Schritte, Ruhepuls", icon: HeartPulse },
  { href: "/verlauf/", label: "Verlauf", text: "Alle Trainingseinheiten, Korrekturen", icon: History },
  { href: "/geraete/", label: "Geräte", text: "Gerätekatalog, Fotos, Einstellungen", icon: Dumbbell },
  { href: "/einstellungen/", label: "Einstellungen", text: "Programm, Wochenplan, Backup", icon: Settings },
];

export default function MorePage() {
  return (
    <div>
      <h1 className="mb-3 text-2xl font-semibold">Mehr</h1>
      <ul className="space-y-2">
        {ITEMS.map(({ href, label, text, icon: Icon }) => (
          <li key={href}>
            <Link href={href}>
              <Card className="flex items-center gap-3 p-3 hover:border-accent/60">
                <span className="inline-flex size-11 items-center justify-center rounded-xl bg-surface-2 text-accent">
                  <Icon className="size-5" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{label}</span>
                  <span className="block text-sm text-muted">{text}</span>
                </span>
                <ChevronRight className="size-5 text-muted" aria-hidden />
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
