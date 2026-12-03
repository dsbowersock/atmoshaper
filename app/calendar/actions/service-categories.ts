import type { Prisma } from "@prisma/client"
import { ServiceCatalogSaveError } from "@/lib/service-variant-editor"
import { fieldString } from "./access"

const invalidChoice = "Choose a valid category or subcategory for this practice."

/**
 * Resolves one category intent for an authorized workspace inside its service
 * transaction. The string remains the display/snapshot value used by Calendar.
 */
export async function resolveServiceCategory(
  tx: Prisma.TransactionClient,
  practiceId: string,
  formData: FormData,
) {
  const submitted = formData.get("categorySelection")
  // An already-open editor can still submit the original flat category field.
  let selection: unknown
  if (submitted === null) {
    const name = fieldString(formData, "category")
    if (!formData.has("category")) return undefined
    selection = name ? { kind: "create", name } : { kind: "clear" }
  } else {
    try {
      selection = JSON.parse(typeof submitted === "string" ? submitted : "")
    } catch {
      throw new ServiceCatalogSaveError(invalidChoice)
    }
  }

  if (!selection || typeof selection !== "object" || !("kind" in selection)) throw new ServiceCatalogSaveError(invalidChoice)
  if (selection.kind === "keep") return undefined
  if (selection.kind === "clear") return { categoryId: null, category: null }

  if (selection.kind === "select" && "id" in selection && typeof selection.id === "string") {
    const choice = await tx.serviceCategory.findFirst({
      where: { practiceId, id: selection.id },
      include: { parent: { select: { name: true } } },
    })
    if (!choice) throw new ServiceCatalogSaveError(invalidChoice)
    return {
      categoryId: choice.id,
      category: choice.parent ? `${choice.parent.name} / ${choice.name}` : choice.name,
    }
  }

  if (selection.kind !== "create" || !("name" in selection) || typeof selection.name !== "string") {
    throw new ServiceCatalogSaveError(invalidChoice)
  }

  const name = selection.name.trim()
  if (!name) throw new ServiceCatalogSaveError("Enter a category name.")

  const parentId = "parentId" in selection ? selection.parentId : null
  if (parentId !== null && (typeof parentId !== "string" || !parentId)) throw new ServiceCatalogSaveError(invalidChoice)
  const parent = parentId === null ? null : await tx.serviceCategory.findFirst({
    where: { practiceId, id: parentId, parentId: null },
  })
  if (parentId !== null && !parent) throw new ServiceCatalogSaveError(invalidChoice)

  // Match the migration's PostgreSQL case folding. The unique key and
  // ON CONFLICT DO NOTHING also cover independent concurrent service saves.
  const [{ nameKey }] = await tx.$queryRaw<Array<{ nameKey: string }>>`SELECT encode(sha256(convert_to(lower(${name}::text), 'UTF8')), 'hex') AS "nameKey"`
  const key = { practiceId, parentId, nameKey }
  await tx.serviceCategory.createMany({
    data: { ...key, name },
    skipDuplicates: true,
  })
  const canonical = await tx.serviceCategory.findFirst({ where: key })
  if (!canonical) throw new ServiceCatalogSaveError(invalidChoice)
  const [{ sameName }] = await tx.$queryRaw<Array<{ sameName: boolean }>>`SELECT lower(${name}::text) = lower(${canonical.name}::text) AS "sameName"`
  if (!sameName) throw new ServiceCatalogSaveError(invalidChoice)

  return {
    categoryId: canonical.id,
    category: parent ? `${parent.name} / ${canonical.name}` : canonical.name,
  }
}
