# Publish an approved ticket graph

Use `npm run issues:publish -- plan --parent NUMBER --manifest MANIFEST` to validate the approved list without contacting GitHub. Each manifest item has its ordered number `n`, parent issue number `source`, `title`, Markdown `body` starting with the Parent section, and `deps` containing the earlier ticket numbers it depends on.

After approval, use `npm run issues:publish -- publish --parent NUMBER --manifest MANIFEST --receipt RECEIPT`. The command creates issues in dependency order, links them natively, and applies `ready-for-agent` after the relationships exist. Use one publisher for a graph and keep the manifest and receipt in the task's persistent working area. Resume with the same command after an interruption. It recognizes approved issues by exact title and body, and verifies the graph against GitHub.

Use `npm run issues:publish -- verify --parent NUMBER --manifest MANIFEST` for a read-only comparison with GitHub. GitHub CLI authentication is required for publish and verify.
