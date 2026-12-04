#!/usr/bin/env python3
"""Publish or verify an approved AtmoShaper GitHub sub-issue manifest."""

import argparse
import json
import subprocess
import tempfile
import time
from pathlib import Path

REPO = "repos/dsbowersock/atmoshaper"
LABEL = "ready-for-agent"


def load_manifest(path, parent):
    """Validate the full graph before the first GitHub request."""
    tickets = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(tickets, list) or not tickets:
        raise ValueError("Expected a non-empty ticket list")
    seen, titles = set(), set()
    for ticket in tickets:
        if not isinstance(ticket, dict):
            raise ValueError("Expected a ticket object")
        number, title, body, deps = (
            ticket.get(key) for key in ("n", "title", "body", "deps")
        )
        if type(number) is not int or number != len(seen) + 1:
            raise ValueError("Number tickets in dependency order starting at 1")
        if not isinstance(title, str) or not title.strip() or title in titles:
            raise ValueError(f"Ticket {number} needs a unique title")
        if ticket.get("source") != parent or not isinstance(body, str) or not body.startswith(
            f"## Parent\n\n#{parent}\n"
        ):
            raise ValueError(f"Ticket {number} must reference parent #{parent}")
        if not isinstance(deps, list) or any(type(dep) is not int or dep not in seen for dep in deps):
            raise ValueError(f"Ticket {number} blocks on an unknown or later ticket")
        if len(set(deps)) != len(deps):
            raise ValueError(f"Ticket {number} repeats a blocker")
        seen.add(number)
        titles.add(title)
    return tickets


class GitHub:
    """Use authenticated gh requests without a shell or embedded credentials."""

    def __init__(self):
        self.last_write = float("-inf")

    def request(self, path, payload=None, paginate=False):
        method = "GET" if payload is None else "POST"
        args = [
            "gh", "api", "--method", method, "-H", "Accept: application/vnd.github+json",
            "-H", "X-GitHub-Api-Version: 2026-03-10",
        ]
        if paginate:
            args.append("--paginate")
        if payload is not None:
            args.extend(["--input", "-"])
            time.sleep(max(0, 1.05 - (time.monotonic() - self.last_write)))
            self.last_write = time.monotonic()
        args.append(f"{REPO}/{path}")
        result = subprocess.run(
            args, input=json.dumps(payload) if payload is not None else None,
            text=True, capture_output=True, check=False, timeout=60,
        )
        if result.returncode:
            raise RuntimeError(f"{method} {path}: {result.stderr.strip()[:450]}")
        if not paginate:
            return json.loads(result.stdout) if result.stdout.strip() else None

        pages = []
        decoder = json.JSONDecoder()
        remaining = result.stdout.lstrip()
        while remaining:
            page, offset = decoder.raw_decode(remaining)
            pages.extend(page)
            remaining = remaining[offset:].lstrip()
        return pages

    def read(self, path, paginate=False):
        for attempt in range(3):
            try:
                return self.request(path, paginate=paginate)
            except (RuntimeError, subprocess.TimeoutExpired):
                if attempt == 2:
                    raise
                time.sleep(3 * (attempt + 1))


def matches(issue, ticket):
    return issue["title"] == ticket["title"] and (issue.get("body") or "").rstrip() == ticket["body"].rstrip()


def find_existing(issues, ticket, parent):
    matches_in_repo = [
        issue for issue in issues if issue["number"] > parent and not issue.get("pull_request")
        and matches(issue, ticket)
    ]
    if len(matches_in_repo) > 1:
        raise RuntimeError(f"Multiple issues match ticket {ticket['n']}")
    return matches_in_repo[0] if matches_in_repo else None


def issue_record(issue, blockers):
    return {
        "id": issue["id"], "number": issue["number"], "title": issue["title"],
        "url": issue["html_url"], "blocked_by": [blocker["number"] for blocker in blockers],
    }


def save_receipt(path, parent, records):
    """Atomically keep a local recovery record after each discovered issue."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False) as output:
        temporary = Path(output.name)
        json.dump({"parent": parent, "issues": records}, output, indent=2)
        output.write("\n")
    temporary.replace(path)


def publish(github, parent, tickets, receipt):
    parent_issue = github.read(f"issues/{parent}")
    if parent_issue["state"] != "open":
        raise RuntimeError(f"Parent #{parent} must be open")
    sub_path = f"issues/{parent}/sub_issues"
    attached = {issue["id"]: issue for issue in github.read(f"{sub_path}?per_page=100", paginate=True)}
    issue_list = "issues?state=all&sort=created&direction=desc&per_page=100"
    known = github.read(issue_list, paginate=True)
    records = {}

    for ticket in tickets:
        if any(issue["title"] == ticket["title"] and not matches(issue, ticket) for issue in attached.values()):
            raise RuntimeError(f"Attached issue differs from approved ticket {ticket['n']}")
        issue = find_existing(known, ticket, parent)
        if issue is None:
            try:
                # Label after the graph edges exist so the issue enters the ready
                # queue only once the tracker can show its blockers.
                issue = github.request("issues", {"title": ticket["title"], "body": ticket["body"]})
            except (RuntimeError, subprocess.TimeoutExpired):
                # A response can fail after GitHub committed the mutation.
                known = github.read(issue_list, paginate=True)
                issue = find_existing(known, ticket, parent)
                if issue is None:
                    raise
        if issue["state"] != "open":
            raise RuntimeError(f"Matching issue #{issue['number']} is closed")
        blockers = [records[dep] for dep in ticket["deps"]]
        record = issue_record(issue, blockers)
        records[ticket["n"]] = record
        save_receipt(receipt, parent, records)

        if issue["id"] not in attached:
            github.request(sub_path, {"sub_issue_id": issue["id"]})
            attached[issue["id"]] = issue
        dependency_path = f"issues/{issue['number']}/dependencies/blocked_by"
        current = {item["id"] for item in github.read(f"{dependency_path}?per_page=100", paginate=True)}
        if current - {blocker["id"] for blocker in blockers}:
            raise RuntimeError(f"Issue #{issue['number']} has an unapproved blocker")
        for blocker in blockers:
            if blocker["id"] not in current:
                github.request(dependency_path, {"issue_id": blocker["id"]})
        if LABEL not in {label["name"] for label in issue["labels"]}:
            github.request(f"issues/{issue['number']}/labels", {"labels": [LABEL]})
        print(f"{ticket['n']:02} #{issue['number']} {issue['title']}", flush=True)

    return verify(github, parent, tickets)


def verify(github, parent, tickets):
    """Reconstruct the published graph and check labels and native edges."""
    attached = github.read(f"issues/{parent}/sub_issues?per_page=100", paginate=True)
    records = {}
    for ticket in tickets:
        issue = find_existing(attached, ticket, parent)
        if not issue or LABEL not in {label["name"] for label in issue["labels"]}:
            raise RuntimeError(f"Missing labelled sub-issue for approved ticket {ticket['n']}")
        blockers = [records[dep] for dep in ticket["deps"]]
        record = issue_record(issue, blockers)
        current = github.read(f"issues/{issue['number']}/dependencies/blocked_by?per_page=100", paginate=True)
        if {item["id"] for item in current} != {item["id"] for item in blockers}:
            raise RuntimeError(f"Native blockers differ for #{issue['number']}")
        records[ticket["n"]] = record
    return records


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("plan", "publish", "verify"))
    parser.add_argument("--parent", type=int, required=True)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--receipt", type=Path, help="Task-owned local receipt, required for publish")
    args = parser.parse_args()
    if args.parent <= 0 or (args.mode == "publish" and not args.receipt):
        parser.error("Use a positive parent issue and supply --receipt for publish")
    tickets = load_manifest(args.manifest, args.parent)
    edges = sum(len(ticket["deps"]) for ticket in tickets)
    if args.mode == "plan":
        for ticket in tickets:
            blockers = ", ".join(map(str, ticket["deps"])) or "none"
            print(f"{ticket['n']:02} {ticket['title']} (blocked by {blockers})")
        print(f"{len(tickets)} proposed sub-issues, {edges} native blocking edges.")
        return
    github = GitHub()
    records = publish(github, args.parent, tickets, args.receipt) if args.mode == "publish" else verify(
        github, args.parent, tickets
    )
    print(f"Verified {len(records)} ready-for-agent sub-issues and {edges} native blocking edges.")


if __name__ == "__main__":
    main()
