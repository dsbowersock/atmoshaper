function isCodeRabbit(review) {
  const login = review.author?.login ?? review.user?.login
  return login === "coderabbitai" || login === "coderabbitai[bot]"
}

/** Read completed receipts with their reviewed comparison and available paths.
 * A walkthrough can publish selected paths while the review is still running. */
export function readCodeRabbitGitHubReceipts(pr, reviews, comments) {
  const terminals = comments.filter((comment) =>
    isCodeRabbit(comment) && /review finished\./i.test(comment.body ?? ""),
  )

  return [...reviews, ...comments].filter(isCodeRabbit).flatMap((review) => {
    const body = review.body ?? ""
    const status = /<!-- recent_review_status_start -->([\s\S]*?)<!-- recent_review_status_end -->/.exec(body)?.[1]
    if (status && !/No actionable comments were generated in the recent review\./.test(status)) return []
    if (/<!-- review_in_progress|Review skipped|Rate limit exceeded/i.test(body)) return []

    const range = /\bbetween ([a-f0-9]{40}) and ([a-f0-9]{40})/.exec(body)
    const selected = /Files selected for processing(?::\s*|\s*\()(\d+)\)?\s*(?:<\/strong>)?<\/summary>([\s\S]*?)<\/details>/.exec(body)
    if (!range || !selected) return []

    const [, base, head] = range
    const isSubmission = Boolean(review.submitted_at && ["COMMENTED", "APPROVED", "CHANGES_REQUESTED"].includes(review.state))
    const finished = terminals.some((comment) =>
      Date.parse(comment.updated_at ?? comment.created_at) >= Date.parse(review.updated_at ?? review.created_at),
    )
    const risk = /<!-- final_review_risk_coverage:({[^\n]+}) -->/.exec(body)
    let coverage
    try {
      coverage = risk ? JSON.parse(risk[1]) : null
    } catch {
      return []
    }
    const reviewedHead = coverage?.kind === "reviewed"
      && coverage.sourceCommitId === head && coverage.coveredCommitId === head
    // Older receipts have no risk metadata. Their outcome and range must
    // appear together inside the same completed recent-review block.
    const legacyBlock = /<!-- recent_review_start -->([\s\S]*?)<!-- recent_review_end -->/.exec(body)?.[1]
    const legacyComplete = !status && legacyBlock?.includes(range[0]) && /No actionable comments were generated/.test(legacyBlock)
    if (!isSubmission && !(status && finished) && !reviewedHead && !legacyComplete) return []

    const paths = [...selected[2].matchAll(/^\* \`([^\`]+)\`/gm)].map((match) => match[1])
    const unavailable = new Set(
      [...body.matchAll(/Files not fully reviewed[^<]*<\/summary>([\s\S]*?)<\/details>/g)]
        .flatMap((match) => [...match[1].matchAll(/^\*\s+\`?([^\`\n]+)\`?\s*$/gm)].map((row) => row[1].trim())),
    )
    return [{
      pr, id: review.id, at: review.submitted_at ?? review.updated_at ?? review.created_at,
      base, head, selected: Number(selected[1]), parsed: paths.length,
      paths: paths.filter((path) => !unavailable.has(path)), unavailable: [...unavailable],
    }]
  })
}
