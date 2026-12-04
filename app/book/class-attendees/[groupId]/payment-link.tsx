"use client"

import { useId, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

export function PaymentLink({ href, attendeeName }: { href: string; attendeeName: string }) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(href)
      setCopied(true)
    } catch {
      input.current?.focus()
      input.current?.select()
    }
  }

  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="sr-only">Payment link for {attendeeName}</Label>
      <div className="flex flex-wrap gap-2 sm:flex-nowrap">
        <Input id={id} ref={input} value={href} readOnly className="min-w-0 flex-1" />
        <Button type="button" size="sm" variant="outline" onClick={copy}>Copy payment link</Button>
      </div>
      {copied && <span className="text-sm text-muted-foreground" role="status">Payment link copied.</span>}
    </div>
  )
}
