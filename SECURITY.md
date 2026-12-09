# Security policy

## Reporting a vulnerability

Please **do not open a public issue** for a security problem.

Report it privately through GitHub: on this repository, go to **Security → Report a vulnerability** (<https://github.com/hipersonal/varcanvas/security/advisories/new>). Include what you found, how to reproduce it, and which version you tested.

We aim to acknowledge a report within a week and to keep you informed until it is fixed. Please give us a reasonable time to fix it before you disclose it yourself. We are glad to credit you in the advisory if you want.

## What is in scope

var(anvas reads and writes files in the workspace you open. Reports are welcome about anything that lets it, or a file it opens, do more than that, in particular:

- writing outside the workspace, or to a file you did not edit;
- running code or loading remote content from a token file, a Style Dictionary config or `varcanvas.meta.json`;
- script injection into the canvas webview or the Figma plugin;
- a dependency with a known vulnerability that is reachable from the extension.
