/** The signed-in app: the gate, the navigation and whichever section is open. */
import { Suspense, useMemo, useState } from "react";
import { CreditCard, FileText, History, KeyRound, LineChart, Lock, type LucideIcon, Menu, Settings as Cog, ShieldCheck, Users } from "lucide-react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { page } from "@/lib/page";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import "@fontsource-variable/archivo/wdth.css";
import "@fontsource-variable/martian-mono/wdth.css";
import "@/features/landing/landing.css";
import { EmergencyBanner } from "./Emergency";
import { Gate, SecondStepGate } from "./Gate";
import { practiceDue } from "./lib/emergency";
import { attention, urgent } from "./lib/attention";
import { MailBanner } from "./OwnerMail";
import { healthOf } from "./lib/health";
import { ofKind } from "./lib/items";
import { IconButton, Modal, Problem } from "./ui";
import { useVault, VaultProvider } from "./VaultContext";
import Activity from "./views/Activity";
import Banking from "./views/Banking";
import Documents from "./views/Documents";
import Passwords from "./views/Passwords";

const Codes = page(() => import("./views/Codes"));
const Family = page(() => import("./views/Family"));
const Finance = page(() => import("./views/Finance"));
const Settings = page(() => import("./views/Settings"));

const VIEWS: [string, string, LucideIcon][] = [
  ["passwords", "Passwords", KeyRound],
  ["documents", "Documents", FileText],
  ["banking", "Cards and banks", CreditCard],
  ["finance", "Finance", LineChart],
  ["family", "Family file", Users],
  ["authenticator", "2FA codes", ShieldCheck],
  ["activity", "Activity", History],
  ["settings", "Settings", Cog],
];

function Links({ view, alerts, onGo }: { view: string; alerts: Record<string, number>; onGo?: () => void }) {
  return (
    <ul className="grid gap-1">
      {VIEWS.map(([id, label, Icon]) => (
        <li key={id}>
          <Link to={`/dashboard/${id}`} onClick={onGo} aria-current={view === id ? "page" : undefined} className={cn("flex min-h-11 items-center gap-3 px-3 text-[15px] font-medium", view === id ? "bg-[hsl(var(--btn))] text-[hsl(var(--btn-ink))]" : "hover:bg-accent")}>
            <Icon aria-hidden className="h-[18px] w-[18px]" /> {label}
            {alerts[id] > 0 && <span className="ml-auto grid h-5 min-w-5 place-items-center rounded-full border border-current px-1 text-xs font-bold tabular-nums">{alerts[id]}<span className="sr-only"> need attention</span></span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Shell({ view, onSignOut }: { view: string; onSignOut: () => void }) {
  const vault = useVault();
  const { user } = useAuth();
  const [menu, setMenu] = useState(false);
  const family = useMemo(() => urgent(attention(vault.items)), [vault.items]) + (practiceDue(vault.emergency) ? 1 : 0);
  // Only leaked ones count here. A weak or reused password is worth changing, not worth a warning on every page
  const leaked = useMemo(() => [...healthOf(ofKind(vault.items, "password"), vault.prefs.leaks).values()].filter((h) => h.leaked).length, [vault.items, vault.prefs.leaks]);
  const alerts = { family, passwords: leaked };
  const total = family + leaked;
  const lock = (
    <button type="button" onClick={vault.lock} className="btn btn-sm btn-line"><Lock className="h-4 w-4" /> Lock</button>
  );
  return (
    <div className="kl min-h-dvh lg:grid lg:grid-cols-[15.5rem_1fr]">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:bg-white focus:px-3 focus:py-2 focus:text-black">Skip to content</a>
      <aside data-sheet="orange" className="grid-paper sticky top-0 hidden h-dvh flex-col border-r p-4 lg:flex">
        <Link to="/" className="mb-6 flex items-center gap-2.5 px-3 pt-2 text-xl font-extrabold [font-stretch:115%]">Kryptes</Link>
        <nav aria-label="Vault"><Links view={view} alerts={alerts} /></nav>
        <div className="mt-auto grid gap-3 px-1">
          <p className="truncate text-sm" title={user?.email}>{user?.email}</p>
          {lock}
        </div>
      </aside>
      <header data-sheet="orange" className="sticky top-0 z-30 flex h-14 items-center justify-between border-b pl-4 pr-3 lg:hidden">
        <Link to="/" className="text-lg font-extrabold [font-stretch:115%]">Kryptes</Link>
        <div className="flex items-center gap-1">
          {lock}
          <IconButton label={total ? `Menu, ${total} need attention` : "Menu"} className="relative h-11 w-11 !text-white hover:!text-white" onClick={() => setMenu(true)}><Menu className="h-5 w-5" />{total > 0 && <span aria-hidden className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-white" />}</IconButton>
        </div>
      </header>
      <main id="main" data-sheet="white" className="min-h-[calc(100dvh-3.5rem)] min-w-0 px-4 py-6 sm:px-8 lg:min-h-dvh lg:py-9">
        <div className="mx-auto max-w-6xl">
          <EmergencyBanner />
          <MailBanner />
          {vault.error && <div className="mb-5"><Problem>{vault.error}</Problem></div>}
          {!vault.ready && !vault.error ? (
            <p role="status" className="py-20 text-center text-sm text-muted-foreground">Opening your vault on this device…</p>
          ) : (
            <Suspense fallback={<p role="status" className="py-20 text-center text-sm text-muted-foreground">Loading…</p>}>
              {view === "passwords" && <Passwords />}
              {view === "documents" && <Documents />}
              {view === "banking" && <Banking />}
              {view === "finance" && <Finance />}
              {view === "family" && <Family />}
              {view === "authenticator" && <Codes />}
              {view === "activity" && <Activity />}
              {view === "settings" && <Settings onSignOut={onSignOut} />}
            </Suspense>
          )}
        </div>
      </main>
      {menu && (
        <Modal title="Go to" onClose={() => setMenu(false)}>
          <nav aria-label="Vault"><Links view={view} alerts={alerts} onGo={() => setMenu(false)} /></nav>
        </Modal>
      )}
    </div>
  );
}

export default function VaultApp() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { view = "passwords" } = useParams();
  if (!user) return null;
  if (!VIEWS.some(([id]) => id === view)) return <Navigate to="/dashboard/passwords" replace />;
  const signOut = async () => {
    // Local sign-out works even when the network does not, and leaves other devices signed in
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) toast.error(error.message);
    navigate("/", { replace: true });
  };
  return (
    // The key makes a change of account start from an empty vault
    <SecondStepGate key={user.id} onSignOut={() => void signOut()}>
      <VaultProvider userId={user.id}>
        <Gate onSignOut={() => void signOut()}>
          <Shell view={view} onSignOut={() => void signOut()} />
        </Gate>
      </VaultProvider>
    </SecondStepGate>
  );
}
