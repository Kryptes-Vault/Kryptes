import { Link } from "react-router-dom";
import { Sheet } from "@/features/auth/AuthPage";

export default function NotFound() {
  return (
    <Sheet>
      <h1 className="text-xl font-bold [font-stretch:108%]">This page does not exist</h1>
      <p className="my-3 text-sm leading-relaxed text-muted-foreground">The address may be mistyped, or the page has moved.</p>
      <Link to="/" className="btn btn-sm">Go to the start page</Link>
    </Sheet>
  );
}
