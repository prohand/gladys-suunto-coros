# Security policy

## Supported versions

Only the latest release of the Suunto / COROS integration receives security fixes. Update
the integration from Gladys before reporting a problem.

## Reporting a vulnerability

Please do **not** report a security problem in a public issue, pull request or
forum post.

Report it privately through GitHub: open the [Security tab](https://github.com/prohand/gladys-suunto-coros/security)
of this repository, then **Report a vulnerability**.

Include, when you can:

- the version of the integration and of Gladys;
- what an attacker can do, and the steps to reproduce it;
- the log lines that help (remove tokens, passwords and addresses first).

Never send your Suunto client secret, subscription key or tokens, nor your COROS
password, in a report: they are not needed to reproduce a problem.

The fix ships as a new version of the integration, and the advisory is published
once users can update.

## Scope

In scope: the code of this repository and the Docker image it publishes.

In particular: how the integration stores the Suunto OAuth2 tokens (integration
configuration) and the COROS session (`/data/state.json`), and what it sends to
the Suunto and COROS servers.

Out of scope: Gladys Assistant itself (report to
[GladysAssistant/Gladys](https://github.com/GladysAssistant/Gladys/security)) and
the third-party services this integration talks to (the Suunto Cloud API and the
COROS Training Hub: report to Suunto or COROS).
