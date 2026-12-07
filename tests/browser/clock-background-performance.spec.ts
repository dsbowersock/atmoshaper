import { expect, test } from "@playwright/test"

const route = "/dev/clock/background-performance"

test("Bubbles keeps the customized movement speed and blend in the comparison", async ({ page }) => {
  const effect = "massage-lab-bubble"
  await page.goto(`${route}?effect=${effect}&settings=custom`)
  const scene = page.getByRole("region", { name: "Bubbles baseline" })
  await expect(scene).toBeVisible()
  const orbs = scene.locator('[class*="bubbleOrbOne"]')
  await expect(orbs).toHaveCSS("animation-duration", "16.6667s")
  await expect(scene.locator("feColorMatrix")).toHaveAttribute("values", / 10 0$/)
})

test("Roaming Sweep keeps all fifty staggered arcs in the grouped-glow candidate", async ({ page }) => {
  const effect = "massage-lab-background-beams"
  for (const variant of ["baseline", "candidate"]) {
    await page.goto(`${route}?effect=${effect}&variant=${variant}&settings=custom`)
    const scene = page.getByRole("region", { name: `Roaming Sweep ${variant}` })
    await expect(scene).toBeVisible()
    await expect(scene.locator("path")).toHaveCount(50)
    await expect(scene.locator("linearGradient animate").first()).toHaveAttribute("dur", "6.111111111111111s")
    await expect(scene.locator("path").first()).toHaveCSS("stroke-width", "2px")
    await expect(scene.locator("path").first()).toHaveCSS("filter", variant === "candidate" ? "none" : /drop-shadow/)
    if (variant === "candidate") {
      await expect(scene.locator("g").first()).toHaveCSS("filter", /drop-shadow.*20px/)
    }
  }
})
