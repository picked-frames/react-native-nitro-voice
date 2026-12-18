import type Feather from '@expo/vector-icons/Feather'
import type { ComponentProps } from 'react'

/** What a tool did, for the screen: an icon and a few words. */
export interface ToolNote {
  icon: ComponentProps<typeof Feather>['name']
  text: string
}

export interface ToolResult {
  /** What the model is told. */
  result: string
  note: ToolNote
}

/**
 * Something the model can ask the app to do. Shaped like an MCP tool (a name,
 * a description and a JSON Schema for the arguments), so the same definitions
 * could be served over MCP later.
 */
export interface Tool {
  name: string
  description: string
  inputSchema: {
    type: 'object'
    properties: Record<string, { type: string; description: string; enum?: string[] }>
    required?: string[]
  }
  /** Words that show a question is about this tool: see `toolsFor`. */
  topic: RegExp
  run(args: Record<string, unknown>): Promise<ToolResult>
}

/** A number argument, which a small model sometimes sends as a string. */
export function numberArg(value: unknown): number | undefined {
  const n = typeof value === 'string' ? Number(value.trim()) : value
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined
}
