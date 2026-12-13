// About page: shows the version (docs/version.js). Everything else is static;
// the guides live on the Docs page (docs-page.js, content in docs/sections.js).
import { showVersionBadge } from "./docs/version.js";

showVersionBadge(document.getElementById("about-version"));
