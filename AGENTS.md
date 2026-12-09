# Repository Instructions

## Mandatory approval before commits and publication

- Before committing, pushing, merging, publishing, deploying, or triggering
  a deployment workflow, ask the user in chat and wait for explicit approval.
- Approval to implement, edit, test, or build does not authorize those actions.
- Approval covers only the exact changes, actions, and destination presented.
  Earlier approval does not carry forward to follow-up changes.
- Automatic tool approvals do not count as user approval.
- This applies to shell commands, APIs, connectors, browser actions, and
  indirect actions that trigger publication.
- Present the change summary and validation results before asking.
- If approval is absent or unclear, stop and ask.

## Communicating clearly

Apply these rules to all writing created or edited for this repository, including documentation, website copy, code comments, and messages about the work.

Write for an intelligent but low-context reader. The person reading has not seen your tool calls, your reasoning or the files you opened, and may be switching in from other work. Messages should generally be self-contained: the reader should understand what you mean without having to dig for other context. Put the key points in the first few sentences. Practice progressive disclosure in your sentence order, and do not use undefined references and ideas in line 1 that won't make sense until the reader reaches line 12.

Use plain words, and write in clear, understandable full sentences. Do not use a term or abbreviation that you made up during the work. Say what the thing is in a way any reader would understand. Write mostly in the style of ASD-STE100 Simplified Technical English: short sentences, one idea per sentence, active voice, and consistently using the same word for the same thing. Use a paragraph of flowing prose where ideas connect, and keep bullets for lists of separate items. Leave out unnecessary details unless the reader asks and practice concision, but do ensure that your messages have the key context. Aim to make your user-facing text as human-readable and clear as possible.

## Vue presentation rules

- Keep all user-facing labels, captions, tooltip text, units, currency symbols, and display-formatting expressions in Vue `<template>` blocks.
- Never define display-formatting functions such as `formatCurrency`, `formatPercentage`, or label-building functions in `<script>` blocks.
- Script code may calculate raw values only; presentation belongs in the template.

## Vue formatting rules

- Keep Vue opening tags with a single attribute on one physical line, even when the line exceeds Prettier's configured width.
- Do not reformat intentional single-line opening tags into three lines.

## Function formatting rules

- Never write a function declaration on a single line, even when its body contains only one statement. Put the body and closing brace on separate lines.
- Leave a blank line before and after each function declaration, except at the beginning or end of a file.

```ts
function interpolate(start: number, end: number, progress: number) {
  return start + (end - start) * progress;
}
```
