export const assistantTools = [
  'search_products',
  'get_keyword_metrics',
  'find_shops',
  'get_shop_profit',
  'list_competitor_changes',
  'optimize_listing',
] as const

export type AssistantTool = (typeof assistantTools)[number]
export type AssistantSource = { label: string; path: string }
export type AssistantAnswer = {
  summary: string
  columns: string[]
  rows: (string | number | null)[][]
  sources: AssistantSource[]
}
export type AssistantConversation = {
  id: string
  title: string
  updatedAt: string
}
export type AssistantTurn = {
  id: string
  prompt: string
  answer: AssistantAnswer
}
export type AssistantConnection = {
  id: string
  label: string
  scopes: AssistantTool[]
  expiresAt: string | null
}
export type AssistantEvent =
  | { type: 'status'; text: string }
  | { type: 'delta'; text: string }
  | { type: 'turn'; turn: AssistantTurn }
  | { type: 'error'; message: string }
