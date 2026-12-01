#!/usr/bin/env node
/**
 * PostToolUse (Edit, Write, MultiEdit, NotebookEdit): note the file Claude just
 * wrote, so the Stop lint checks only Claude's own edits, not files changed by
 * the user, git or a sync tool. Appends one line, so parallel edits don't race.
 */
import { loadSession, readInput, trackTouched } from './common.mjs'

try {
  const input = await readInput()
  const file = input.tool_input?.file_path || input.tool_input?.notebook_path
  if (file && loadSession(input.session_id)) trackTouched(input.session_id, file)
} catch {}
process.exit(0)
