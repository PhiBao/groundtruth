import { Wordmark } from "./logo";
import { navigate } from "../lib/router";

export function Topbar() {
  return (
    <header className="topbar">
      <a
        href="/"
        className="brand"
        onClick={(e) => {
          e.preventDefault();
          navigate("/");
        }}
        aria-label="Groundtruth home"
      >
        <Wordmark />
      </a>
      <div className="topbar-right">
        <span className="meta">AGENT STACK 48 · lablab</span>
      </div>
    </header>
  );
}
