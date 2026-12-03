import { Link } from "react-router-dom";
import "./PublicPages.css";

export default function About() {
  return (
    <div className="public-page">
      <h1>About</h1>
      <div className="public-prose">
        <p>
          This app exists because personal finance software usually organizes itself
          around what's easy to build — a dashboard here, a calculator there — rather
          than around the order in which your finances actually improve. You end up
          with every tool in front of you and no sense of which one to reach for first.
        </p>
        <p>
          So instead of grouping features by software category, this app is organized
          as a sequence: set up your accounts, get your transaction history in, see
          the truth of where you stand, stop the leaks, clear the debt that's costing
          you guaranteed interest, then build goals, grow your savings, shelter what
          grows from tax, protect the household, and project whether today's plan
          reaches the future you want. Each stage depends on the one before it, so the
          sidebar always points at the next sensible thing to do.
        </p>
        <p>
          It's built with Canadian accounts and rules in mind — TFSA, RRSP, FHSA, RESP,
          CPP and OAS — rather than adapted from a template written for another
          country. Every general education page in the app is written to explain why
          a stage matters and how to use it well, without pretending to replace a
          qualified accountant, financial planner, or tax professional for decisions
          that carry real consequences.
        </p>
        <p>
          Have a question, found something that looks wrong, or want to suggest a
          feature? The <Link to="/contact">Contact</Link> page reaches a real inbox.
        </p>
      </div>
    </div>
  );
}
