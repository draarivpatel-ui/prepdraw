// The one place that names the path the site is published under (the publishing base; not deployed). Pages
// and scripts use relative paths (docs/DECISIONS.md D1); only site/404.html uses this base, because a host serves
// the 404 page for a missing address at any depth, where relative paths would point somewhere else (D16).
// tools/build.js maps the base to the build's root when it checks local references, and tools/serve.js serves the
// build both at / and under this base, so the preview and the published site behave the same.

export const SITE_BASE = '/prepdraw/';
