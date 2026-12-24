import "@fontsource-variable/archivo/wdth.css";
import "@fontsource-variable/martian-mono/wdth.css";
import { ArrowRight, Github } from "lucide-react";
import { Link } from "react-router-dom";
import { Cover } from "./Cover";
import { SheetIndex } from "./SheetIndex";
import { CardsSheet, CodesSheet, DocumentsSheet, FamilySheet, FinanceSheet, PasswordsSheet, REPO, SharingSheet, TrustSheet, VaultSheet } from "./Sheets";
import { Mark } from "./sheet";
import "./landing.css";

function Closing() {
  return (
    <section data-sheet="white" className="grid-paper border-t">
      <div className="mx-auto max-w-7xl px-5 pb-10 pt-20 md:px-10 md:pt-28">
        <div data-sheet="orange" className="grid-paper p-2">
          <div className="flex flex-col gap-8 border border-foreground px-6 py-10 md:flex-row md:items-end md:justify-between md:px-10 md:py-14">
            <h2 className="display max-w-[15ch] text-[clamp(2.1rem,4.6vw,4rem)]">Start with the one thing you can't lose.</h2>
            <div className="flex flex-wrap gap-3">
              <a href="#signup" className="btn">Create vault <ArrowRight className="h-4 w-4" /></a>
              <a href={REPO} target="_blank" rel="noreferrer" className="btn btn-line"><Github className="h-4 w-4" /> Read the source</a>
            </div>
          </div>
        </div>
        <footer className="mt-14 flex flex-col gap-5 border-t pt-7 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <span className="text-foreground"><Mark /></span>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2">
            <Link to="/privacy" className="underline-offset-4 hover:underline">Privacy</Link>
            <Link to="/terms" className="underline-offset-4 hover:underline">Terms</Link>
            <a href={REPO} target="_blank" rel="noreferrer" className="underline-offset-4 hover:underline">GitHub</a>
            <Link to="/emergency" className="underline-offset-4 hover:underline">Use an emergency sheet</Link>
            <Link to="/auth" className="underline-offset-4 hover:underline">Sign in</Link>
          </nav>
        </footer>
      </div>
    </section>
  );
}

export default function Landing() {
  return (
    <div data-sheet="orange" className="kl min-h-screen">
      <a href="#signup" className="btn sr-only focus:not-sr-only focus:!fixed focus:left-3 focus:top-3 focus:z-50">Skip to sign up</a>
      <main>
        <Cover />
        <SheetIndex />
        <VaultSheet />
        <PasswordsSheet />
        <DocumentsSheet />
        <CardsSheet />
        <FinanceSheet />
        <FamilySheet />
        <CodesSheet />
        <SharingSheet />
        <TrustSheet />
        <Closing />
      </main>
    </div>
  );
}
