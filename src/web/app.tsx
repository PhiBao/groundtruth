import { match, usePath } from "./lib/router";
import { Topbar } from "./components/topbar";
import { Inbox } from "./routes/inbox";
import { Case } from "./routes/case";
import { Proof } from "./routes/proof";

export function App() {
  const path = usePath();
  const proofParams = match(path, "/cases/:id/proof");
  const caseParams = match(path, "/cases/:id");

  let body: React.ReactNode;
  if (match(path, "/")) body = <Inbox />;
  else if (proofParams) body = <Proof id={proofParams.id!} />;
  else if (caseParams) body = <Case id={caseParams.id!} />;
  else
    body = (
      <div className="empty">
        <div className="big">Nothing filed here.</div>
        <p>
          <a href="/">Back to the docket</a>
        </p>
      </div>
    );

  return (
    <div className="shell">
      <a className="skip" href="#main">
        Skip to content
      </a>
      <Topbar />
      <main className="page" id="main">
        {body}
      </main>
    </div>
  );
}
