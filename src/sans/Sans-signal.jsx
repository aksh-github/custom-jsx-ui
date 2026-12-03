import { derived, effect, onCleanup, onMount, state, For } from "@dom-lib";
// import { For } from "../lib/ui-jsx-cla";
import "./sans-style.css";

const TABS = {
  VERBS: 0,
  WORDS: 1,
};

const INITIAL_RESULTS_LIMIT = 15;
const RESULTS_BATCH_SIZE = 15;

const dictionaryData = {
  words: { d: [], hash: 0, updateReqd: false },
  verbs: { d: [], hash: 0, updateReqd: false },
};

const env = import.meta.env;
const fileCache = new Map();

const localStore = () => {
  const keyFormat = `${window.location.host || "localhost"}:sans:`;

  return {
    updateData: (key, hash, data) => {
      localStorage.setItem(
        keyFormat + key,
        JSON.stringify({
          hash,
          d: data,
        }),
      );
    },
    get: (key) => JSON.parse(localStorage.getItem(keyFormat + key)),
  };
};

const shuffle = (arr) => {
  const result = [...arr];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
};

const searchText = (values, search) =>
  values.some((value) =>
    String(value ?? "")
      .toLowerCase()
      .includes(search),
  );

const VerbRow = ({ row: verb }) => (
  <div className="divrow search-result-borders">
    <h3>
      {verb?.ev} {verb?.mv?.join(", ")}
    </h3>
    <p>{verb?.sv?.join(", ")}</p>
    <p>{verb?.gana?.join(", ")}</p>
    <p>{verb?.roop?.join(", ")}</p>
    <p>{verb?.lyut?.join(", ")}</p>
    <p>{verb?.kta?.join(", ")}</p>
  </div>
);

const WordRow = ({ row: word }) => (
  <li className="search-result-borders">
    <h3>{word?.ew}</h3>
    <p>{word?.sw?.join(", ")}</p>
    <p>{word?.mw?.join(", ")}</p>
  </li>
);

const verbFilter = (verb, search) =>
  searchText(
    [
      verb?.ev,
      ...(Array.isArray(verb?.sv) ? verb.sv : []),
      ...(Array.isArray(verb?.mv) ? verb.mv : []),
      ...(Array.isArray(verb?.mv) ? verb.lyut : []),
    ],
    search,
  );

const wordFilter = (word, search) =>
  searchText(
    [
      word?.ew,
      ...(Array.isArray(word?.sw) ? word.sw : []),
      ...(Array.isArray(word?.mw) ? word.mw : []),
    ],
    search,
  );

const UIObj = {
  [TABS.VERBS]: {
    title: "Verbs",
    dkey: "verbs",
    jsonFile: env.VITE_VERBS,
    filterFunc: verbFilter,
    RowComponent: VerbRow,
  },
  [TABS.WORDS]: {
    title: "Words",
    dkey: "words",
    jsonFile: env.VITE_WORDS,
    filterFunc: wordFilter,
    RowComponent: WordRow,
    asList: true,
    setDatacb: (data) =>
      Object.values(data).reduce(
        (all, group) => all.concat(Array.isArray(group) ? group.slice(1) : []),
        [],
      ),
  },
};

const fetchData = (jsonFile, timeoutMs = 5000) => {
  if (typeof jsonFile !== "string" || jsonFile.length === 0) {
    return Promise.reject(new Error("Sans data URL is not configured."));
  }

  const url = `${env.VITE_BASEPATH ?? ""}${jsonFile}`;
  if (!fileCache.has(url)) {
    const controller = new AbortController();
    const timerId = setTimeout(() => controller.abort(), timeoutMs);

    const fetchPromise = fetch(url, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
        return res.json();
      })
      .catch((error) => {
        fileCache.delete(url);
        if (error.name === "AbortError") {
          console.error(`Fetch timed out after ${timeoutMs}ms for: ${url}`);
        } else {
          console.error(`Something went wrong in reading: ${url}`, error);
        }
        throw error;
      })
      .finally(() => clearTimeout(timerId));

    fileCache.set(url, fetchPromise);
  }

  return fileCache.get(url);
};

const loadLocalData = () => {
  const { get } = localStore();

  for (const { dkey } of Object.values(UIObj)) {
    const cached = get(dkey);
    const target = dictionaryData[dkey];

    if (cached) {
      target.d = Array.isArray(cached.d) ? shuffle(cached.d) : [];
      target.hash = cached.hash;
      target.updateReqd = false;
    } else {
      target.d = [];
      target.hash = 0;
      target.updateReqd = true;
    }
  }
};

const loadRemoteHashData = () =>
  fetchData(env.VITE_TS ? `${env.VITE_TS}?ts=${Date.now()}` : env.VITE_TS).then(
    (hashData) => {
      if (!hashData || typeof hashData !== "object") {
        throw new Error("Sans hash response is invalid.");
      }

      for (const key of Object.keys(UIObj)) {
        const { dkey } = UIObj[key];
        const target = dictionaryData[dkey];
        if (target.hash !== hashData[dkey]) {
          target.updateReqd = true;
          target.hash = hashData[dkey];
        }
      }
    },
  );

const checkProcessUpdates = () => {
  const updates = Object.values(UIObj).filter(
    ({ dkey }) => dictionaryData[dkey].updateReqd,
  );

  return Promise.all(
    updates.map(async ({ dkey, jsonFile, setDatacb }) => {
      const response = await fetchData(jsonFile);
      if (!response || response.type !== dkey || response.data == null) {
        throw new Error(`Sans data response for "${dkey}" is invalid.`);
      }

      const data = setDatacb ? setDatacb(response.data) : response.data;
      if (!Array.isArray(data)) {
        throw new Error(`Sans data for "${dkey}" must be an array.`);
      }

      const target = dictionaryData[dkey];
      target.d = data;
      target.updateReqd = false;
      localStore().updateData(dkey, target.hash, data);
    }),
  );
};

function GenericTab({ search, dataVersion, currentTab }) {
  const prop = currentTab.val;
  const { title, dkey, filterFunc, RowComponent, asList } = UIObj[prop];
  const filtered = derived(() => {
    dataVersion.val;
    const query = search.val.trim().toLowerCase();
    const data = dictionaryData[dkey].d;
    return query ? data.filter((item) => filterFunc(item, query)) : data;
  });
  const visibleLimit = state(INITIAL_RESULTS_LIMIT);
  const visibleResults = derived(() => filtered.val.slice(0, visibleLimit.val));
  const hasMoreResults = derived(() => visibleLimit.val < filtered.val.length);

  effect(() => {
    search.val;
    dataVersion.val;
    currentTab.val;
    visibleLimit.val = INITIAL_RESULTS_LIMIT;
  });

  const loadMore = () => {
    if (visibleLimit.val >= filtered.val.length) return;

    visibleLimit.val = Math.min(
      visibleLimit.val + RESULTS_BATCH_SIZE,
      filtered.val.length,
    );
  };

  let lazyLoadFrame = null;
  const loadMoreIfNearBottom = () => {
    if (lazyLoadFrame !== null || visibleLimit.val >= filtered.val.length) {
      return;
    }

    lazyLoadFrame = requestAnimationFrame(() => {
      lazyLoadFrame = null;

      const scrollBottom = window.innerHeight + window.scrollY;
      const pageBottom = document.documentElement.scrollHeight - 250;
      if (scrollBottom >= pageBottom) loadMore();
    });
  };

  onMount(() => {
    window.addEventListener("scroll", loadMoreIfNearBottom, { passive: true });
    const timeout = setTimeout(loadMoreIfNearBottom, 0);

    return () => {
      window.removeEventListener("scroll", loadMoreIfNearBottom);
      clearTimeout(timeout);
      if (lazyLoadFrame !== null) {
        cancelAnimationFrame(lazyLoadFrame);
        lazyLoadFrame = null;
      }
    };
  });

  effect(() => {
    filtered.val.length;
    visibleLimit.val;
    if (visibleLimit.val >= filtered.val.length) return;

    const timeout = setTimeout(loadMoreIfNearBottom, 0);
    onCleanup(() => clearTimeout(timeout));
  });

  return (
    <div>
      <h2 className="title">{title}</h2>
      <p className="data-ver">
        Data ver.:{" "}
        {() => {
          dataVersion.val;
          return dictionaryData[dkey].hash;
        }}
      </p>
      {() =>
        filtered.val.length === 0 && search.val ? (
          <p className="info">No results for your search: "{search.val}"</p>
        ) : null
      }
      {() =>
        filtered.val.length > 0 && search.val ? (
          <p className="info">Matching results: {filtered.val.length}</p>
        ) : null
      }
      {asList ? (
        <ul className="list">
          <For each={visibleResults} fallback={() => <p>No data yet</p>}>
            {(row) => <RowComponent row={row} />}
          </For>
        </ul>
      ) : (
        <div className="search">
          <For each={visibleResults} fallback={() => <p>No data yet</p>}>
            {(row) => <RowComponent row={row} />}
          </For>
        </div>
      )}
      {() =>
        hasMoreResults.val ? (
          <div className="load-more-sentinel">Loading more...</div>
        ) : null
      }
    </div>
  );
}

export function SansSignal() {
  const currTab = state(TABS.VERBS);
  const isLoaded = state(false);
  const dataVersion = state(0);
  const loadError = state("");
  const search = state("");
  let searchTimeout;

  effect(() => {
    currTab.val;
    const timeout = setTimeout(() => {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }, 0);
    onCleanup(() => clearTimeout(timeout));
  });

  onMount(() => {
    let disposed = false;
    loadLocalData();
    dataVersion.val++;
    isLoaded.val = true;

    loadRemoteHashData()
      .then(checkProcessUpdates)
      .then(() => {
        if (!disposed) dataVersion.val++;
      })
      .catch((error) => {
        console.error("Unable to load Sans dictionary data.", error);
        if (!disposed) loadError.val = error.message;
      });

    return () => {
      disposed = true;
      clearTimeout(searchTimeout);
    };
  });

  return (
    <div className="sans">
      <header className="sticky-header" role="banner">
        <h1 className="main-head">संस्कृतकोष:</h1>
        <a href="/pages/data/sanskrit/intro.html" className="back">
          ←
        </a>

        <div className="search-box">
          <input
            // value={() => search.val} // omit for debounced input
            type="search"
            name="search"
            placeholder="Search in English or Sanskrit..."
            onInput={(event) => {
              clearTimeout(searchTimeout);
              const value = event.target.value.trim();
              searchTimeout = setTimeout(() => {
                search.val = value;
              }, 500);
            }}
          />
        </div>

        <p className="tabs">
          <button onClick={() => (currTab.val = TABS.VERBS)}>Verbs</button>
          <button onClick={() => (currTab.val = TABS.WORDS)}>Words</button>
        </p>
      </header>
      {() => (loadError.val ? <p className="info">{loadError.val}</p> : null)}
      {() =>
        isLoaded.val ? (
          <main className="search-wrapper" role="main">
            {() => {
              currTab.val;
              return (
                <GenericTab
                  search={search}
                  dataVersion={dataVersion}
                  currentTab={currTab}
                />
              );
            }}
          </main>
        ) : (
          <p>Loading...</p>
        )
      }
    </div>
  );
}
