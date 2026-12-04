import importlib.util
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

MODULE = Path(__file__).resolve().parents[1] / "scripts" / "publish-issue-graph.py"
spec = importlib.util.spec_from_file_location("publish_issue_graph", MODULE)
publisher = importlib.util.module_from_spec(spec)
spec.loader.exec_module(publisher)


def make_ticket(number, deps):
    return {
        "n": number, "source": 12, "title": f"Ticket {number}", "deps": deps,
        "body": f"## Parent\n\n#12\n\nApproved behavior {number}\n",
    }


class FakeGitHub:
    def __init__(self):
        self.issues = [{"id": 120, "number": 12, "state": "open", "title": "Parent", "body": "Spec"}]
        self.attached = []
        self.edges = {}
        self.fail_after_create = False
        self.fail_attach = False

    def read(self, path, paginate=False):
        if path.startswith("issues?"):
            return self.issues
        if path.startswith("issues/12/sub_issues"):
            return self.attached
        number = int(path.split("/")[1])
        if path.split("?")[0].endswith("blocked_by"):
            blockers = self.edges.get(number, [])
            return blockers if paginate else blockers[:30]
        return next(issue for issue in self.issues if issue["number"] == number)

    def request(self, path, payload):
        if path == "issues":
            number = 12 + len(self.issues)
            issue = {
                "id": number * 10, "number": number, "title": payload["title"],
                "body": payload["body"], "state": "open", "labels": [],
                "html_url": f"https://example.invalid/issues/{number}",
            }
            self.issues.append(issue)
            if self.fail_after_create:
                self.fail_after_create = False
                raise RuntimeError("Connection lost after request")
            return issue
        if path.endswith("/sub_issues"):
            if self.fail_attach:
                self.fail_attach = False
                raise RuntimeError("Attachment temporarily unavailable")
            self.attached.append(next(row for row in self.issues if row["id"] == payload["sub_issue_id"]))
        elif path.endswith("/blocked_by"):
            self.edges.setdefault(int(path.split("/")[1]), []).append(
                next(row for row in self.issues if row["id"] == payload["issue_id"])
            )
        elif path.endswith("/labels"):
            issue = self.read(path.removesuffix("/labels"))
            issue["labels"].extend({"name": label} for label in payload["labels"])
        else:
            raise AssertionError(f"Unexpected write {path}")


class IssueGraphTest(unittest.TestCase):
    def test_manifest_rejects_later_blocker(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "graph.json"
            path.write_text(json.dumps([make_ticket(1, [2]), make_ticket(2, [])]))
            with self.assertRaisesRegex(ValueError, "unknown or later"):
                publisher.load_manifest(path, 12)

    def test_resume_after_ambiguous_create_and_attachment_interruption(self):
        github = FakeGitHub()
        github.fail_after_create = True
        github.fail_attach = True
        tickets = [make_ticket(1, []), make_ticket(2, [1])]
        with TemporaryDirectory() as directory:
            receipt = Path(directory) / "receipt.json"
            with self.assertRaisesRegex(RuntimeError, "temporarily unavailable"):
                publisher.publish(github, 12, tickets, receipt)
            self.assertEqual(json.loads(receipt.read_text())["issues"]["1"]["number"], 13)
            records = publisher.publish(github, 12, tickets, receipt)
            self.assertEqual(records[2]["blocked_by"], [13])
            self.assertEqual(publisher.publish(github, 12, tickets, receipt), records)
        self.assertEqual(len(github.issues), 3)
        self.assertEqual(len(github.attached), 2)
        self.assertEqual(len(github.edges[14]), 1)
        self.assertEqual(github.issues[0]["body"], "Spec")

    def test_verification_rejects_missing_native_dependency(self):
        github = FakeGitHub()
        tickets = [make_ticket(1, []), make_ticket(2, [1])]
        with TemporaryDirectory() as directory:
            publisher.publish(github, 12, tickets, Path(directory) / "receipt.json")
        github.edges[14] = []
        with self.assertRaisesRegex(RuntimeError, "Native blockers differ"):
            publisher.verify(github, 12, tickets)

    def test_publish_and_resume_with_more_than_one_page_of_blockers(self):
        github = FakeGitHub()
        tickets = [make_ticket(number, []) for number in range(1, 32)]
        tickets.append(make_ticket(32, list(range(1, 32))))
        with TemporaryDirectory() as directory:
            receipt = Path(directory) / "receipt.json"
            records = publisher.publish(github, 12, tickets, receipt)
            self.assertEqual(len(records[32]["blocked_by"]), 31)
            self.assertEqual(publisher.publish(github, 12, tickets, receipt), records)
        self.assertEqual(len(github.edges[44]), 31)


if __name__ == "__main__":
    unittest.main()
