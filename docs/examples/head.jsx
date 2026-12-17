import { state } from "@dom-lib";
import { Head } from "@dom-head";

export function App() {
  const page = state("home");
  return (
    <div>
      {/* Defaults for every page */}
      <Head
        titleTemplate="%s · My site"
        title="Site"
        meta={[{ name: "description", content: "Default description" }]}
      />
      <button id="toggle" onClick={() => (page.val = page.val === "home" ? "post" : "home")}>
        toggle
      </button>
      {/* While this is mounted, its tags win; when it goes away the defaults come back */}
      {() =>
        page.val === "post" && (
          <Head
            title="A post"
            meta={[{ name: "description", content: "About the post" }]}
            link={[{ rel: "canonical", href: "https://example.com/post" }]}
          />
        )
      }
    </div>
  );
}
