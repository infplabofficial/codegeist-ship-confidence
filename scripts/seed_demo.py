"""Seed the Ship Confidence demo project (ACME) on a Jira Cloud site.

Usage:
  JIRA_SITE=https://infplabofficial.atlassian.net \
  JIRA_EMAIL=infp.lab.official@gmail.com \
  JIRA_TOKEN=... python3 scripts/seed_demo.py

Creates a team-managed software project with the key ACME, an epic ACME-100 and the
six child issues the demo script expects. Idempotent enough to be re-run by hand:
it stops if the project already exists.
"""

import base64
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

SITE = os.environ["JIRA_SITE"].rstrip("/")
EMAIL = os.environ["JIRA_EMAIL"]
TOKEN = os.environ["JIRA_TOKEN"]
AUTH = base64.b64encode(f"{EMAIL}:{TOKEN}".encode()).decode()


def call(method, path, body=None):
    url = SITE + path
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header("Authorization", "Basic " + AUTH)
    req.add_header("Accept", "application/json")
    if data:
        req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req) as resp:
            raw = resp.read().decode()
            return resp.status, (json.loads(raw) if raw else {})
    except urllib.error.HTTPError as err:
        raw = err.read().decode()
        print(f"HTTP {err.code} on {method} {path}: {raw[:600]}", file=sys.stderr)
        raise


def main():
    status, me = call("GET", "/rest/api/3/myself")
    account_id = me["accountId"]
    print("acting as", me.get("displayName"), account_id)

    status, projects = call("GET", "/rest/api/3/project")
    existing = {p["key"] for p in projects}
    if "ACME" in existing:
        print("ACME already exists, seeding into it")
        project = {}
    else:
        status, project = call(
            "POST",
            "/rest/api/3/project",
            {
                "name": "ACME",
                "key": "ACME",
                "projectTypeKey": "software",
                "projectTemplateKey": "com.pyxis.greenhopper.jira:gh-simplified-agility-scrum",
                "leadAccountId": account_id,
                "description": "Demo project seeded for the Ship Confidence walkthrough.",
            },
        )
        print("project created", project.get("key"), project.get("id"))

    status, meta = call("GET", "/rest/api/3/issue/createmeta/ACME/issuetypes")
    raw_types = meta.get("issueTypes", meta.get("values", []))
    print("issue types", {t["name"]: t["id"] for t in raw_types})
    aliases = {
        "epic": ("epic", "\uc5d0\ud53d"),
        "story": ("story", "\uc2a4\ud1a0\ub9ac"),
        "bug": ("bug", "\ubc84\uadf8"),
        "task": ("task", "\uc791\uc5c5"),
    }
    types = {}
    for t in raw_types:
        name = t["name"].lower()
        for key, names in aliases.items():
            if name in names:
                types[key] = t["id"]

    def create(summary, type_name, parent=None):
        fields = {
            "project": {"key": "ACME"},
            "summary": summary,
            "issuetype": {"id": types[type_name]},
        }
        if parent:
            fields["parent"] = {"key": parent}
        status, issue = call("POST", "/rest/api/3/issue", {"fields": fields})
        print("created", issue["key"], summary)
        return issue["key"]

    def transition(key, target_name):
        status, data = call("GET", f"/rest/api/3/issue/{key}/transitions")
        wanted = {
            "done": ("done", "\uc644\ub8cc"),
            "in progress": ("in progress", "in progress (", "\uc9c4\ud589 \uc911", "\uc9c4\ud589"),
        }
        names = wanted.get(target_name.lower(), (target_name.lower(),))
        for t in data["transitions"]:
            if t["name"].lower() in names or t.get("to", {}).get("name", "").lower() in names:
                call("POST", f"/rest/api/3/issue/{key}/transitions", {"transition": {"id": t["id"]}})
                print("moved", key, "to", t.get("to", {}).get("name", t["name"]))
                return
        print("no transition", target_name, "for", key, [t["name"] for t in data["transitions"]], file=sys.stderr)

    epic = create("Checkout v2", "epic")
    transition(epic, "In progress")

    kids = [
        ("New cart", "story", "Done"),
        ("Tax rules", "story", "Done"),
        ("Saved cards", "story", "In progress"),
        ("Gift cards", "story", "To do"),
    ]
    for summary, type_name, target in kids:
        key = create(summary, type_name, parent=epic)
        if target.lower() != "to do":
            transition(key, target)

    bug = create("Payment retry loop", "bug", parent=epic)
    transition(bug, "In progress")

    done_bug = create("Tax rounding", "bug", parent=epic)
    transition(done_bug, "Done")

    # ACME-105 blocks ACME-100: outwardIssue blocks inwardIssue.
    call(
        "POST",
        "/rest/api/3/issueLink",
        {
            "type": {"name": "Blocks"},
            "outwardIssue": {"key": bug},
            "inwardIssue": {"key": epic},
        },
    )
    print("linked", bug, "blocks", epic)

    status, found = call(
        "POST",
        "/rest/api/3/search/jql",
        {
            "jql": f'parent = "{epic}" ORDER BY status ASC, key ASC',
            "fields": ["summary", "status", "issuetype", "assignee"],
            "maxResults": 50,
        },
    )
    for issue in found.get("issues", []):
        print("child", issue["key"], issue["fields"]["status"]["name"], issue["fields"]["summary"])


if __name__ == "__main__":
    main()
