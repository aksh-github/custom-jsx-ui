import { createContext } from "@dom-context";

// Site-wide settings for the pages below the provider in App.jsx: { name, origin }. No default: a
// page rendered without the provider is a bug, and useContext() says so.
export const Site = createContext();
Site.displayName = "Site";
