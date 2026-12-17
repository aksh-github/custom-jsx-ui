import { state } from "../src/lib/ui-cla";
import { Head } from "../src/lib/head-cla";

export const handles = {};

function Page() {
  return (
    <>
      <Head
        title={() => handles.t.val}
        meta={[
          { name: "description", content: 'Say "hi" & <b>bye</b>' },
          { property: "og:title", content: "Page" },
          { name: "evil", content: "x", onload: "alert(1)" },
          { "bad name": "y", name: "weird", content: "z" },
        ]}
        link={[{ rel: "canonical", href: "https://x.test/page" }, { rel: "next", href: "javascript:alert(1)" }]}
        jsonLd={{ "@type": "Thing", name: "</script><script>alert(1)</script>" }}
      />
      <p id="page">page</p>
    </>
  );
}

export function App() {
  const t = state("Reactive");
  const showPage = state(true);
  Object.assign(handles, { t, showPage });
  return (
    <div>
      <Head
        titleTemplate="%s | Site"
        title="Default"
        meta={[{ name: "description", content: "Default desc" }, { property: "og:type", content: "website" }]}
        link={[{ rel: "canonical", href: "https://x.test/" }]}
      />
      {() => (showPage.val ? <Page /> : <p id="nopage">none</p>)}
    </div>
  );
}
