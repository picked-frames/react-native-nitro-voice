import type { ToolCall } from 'llama.rn'
import { appearance } from './appearance'
import { calculator } from './calculator'
import { calendar } from './calendar'
import { timer } from './timer'
import type { Tool, ToolResult } from './tool'

export type { Tool, ToolNote, ToolResult } from './tool'

const TOOLS: Tool[] = [timer, calculator, calendar, appearance]

/** A question that only adds to the last one, like "And on Saturday?" */
const FOLLOW_UP = /^\s*(?:and|also|then|what about|how about|make it|change it|same|another|one more|again)\b/i

/**
 * The tools to show the model for the latest question: those it is about, or
 * for a follow-up, those the question before it was about. Shown every tool
 * every time, a 1.2B model takes them as the limit of what it may do and
 * turns down a recipe because none of them is for recipes.
 */
export function toolsFor(questions: string[]): Tool[] {
  const [latest = '', before = ''] = [...questions].reverse()
  const about = (text: string) => TOOLS.filter((tool) => tool.topic.test(text))
  const tools = about(latest)
  return tools.length || !FOLLOW_UP.test(latest) ? tools : about(before)
}

/** Tools in the form llama.rn passes to the model's chat template. */
export const schemas = (tools: Tool[]) =>
  tools.map((tool) => ({
    type: 'function',
    function: { name: tool.name, description: tool.description, parameters: tool.inputSchema },
  }))

/** Runs what the model asked for. A failure is told to the model, which can then explain it. */
export async function runTool(call: ToolCall): Promise<ToolResult> {
  const tool = TOOLS.find((t) => t.name === call.function.name)
  if (!tool) {
    return {
      result: `There is no tool called ${call.function.name}.`,
      note: { icon: 'alert-circle', text: `No tool called ${call.function.name}` },
    }
  }
  let args: Record<string, unknown>
  try {
    const parsed: unknown = JSON.parse(call.function.arguments || '{}')
    args = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
  } catch {
    return {
      result: `The arguments for ${tool.name} were not valid JSON.`,
      note: { icon: 'alert-circle', text: `Couldn't run ${tool.name}` },
    }
  }
  try {
    return await tool.run(args)
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e)
    return { result: `${tool.name} failed: ${reason}`, note: { icon: 'alert-circle', text: `${tool.name} failed` } }
  }
}
