# Security Policy

See also: [the root SECURITY.md policy for all my
repositories](https://github.com/isaacs/.github/blob/main/SECURITY.md).

All the rules in that policy apply to this project as well.

## Report a vulnerability

Use the [private report
form](https://github.com/isaacs/node-tar/security/advisories/new)
of GitHub. Do not open a public issue. Do not report through a
third-party bounty service.

**No third-party reporting or bounty services are authorized to
act on behalf of or as proxy to this project. Only _direct_
vulnerability reports via the private GitHub Security Advisory
reporting system will be accepted.**

## What is a vulnerability

This is a recursive file system deletion utility. This entails
some unavoidable risk.

As stipulated in the README.md file, the following things are
**not** vulnerabilities, and are the responsibility of the user
of this library.

As server-side JavaScript platforms do not offer a
`openat`/`unlinkat` binding,
[TOCTOU](https://cwe.mitre.org/data/definitions/367.html) is
unavoidable, as the only way to accomplish this objective is
through file-system path computation.

Also, the intended goal is to delete files and folders.

If a security finding is merely "a TOCTOU window exists" or
"files are deleted", without any other user-surprising exploit,
then it will be closed **with no CVE issued**.
