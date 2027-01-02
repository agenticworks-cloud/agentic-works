---
name: agentic-works-topic
description: Save, change, show, switch off or on, or drop this Agentic Works tab's topic rule, which says how the few words on its working line are picked and how many there may be. Use when the user tells you how topics should be chosen ("when deciding topic, …", "name the topic after the ticket", "topics of up to eight words"), or asks to see, switch off or on, or drop that rule.
---

# This tab's topic rule

While you work, Agentic Works shows a topic on this tab's working line: a few words a small model picks from the user's
longer messages. You don't pick it. The user can give this tab a rule for it, and Agentic Works sends the rule with
every later topic question for this tab, after the company's rule if there is one, winning over it.

The rule lives in one file, which the environment variable `AGENTIC_WORKS_TOPIC_RULE` names
(`printenv AGENTIC_WORKS_TOPIC_RULE`). If it is empty, this session isn't in an Agentic Works tab, or its Agentic Works
is older than topic rules: say so, and stop. Otherwise read the file, if there is one: a change keeps what it doesn't
change.

## Save or change the rule

Write the whole file, making its folder if it isn't there:

    ---
    words: 8
    ---
    If it's a handoff note, use the name of the session the work was done in, like works4.

- The text is the rule: an instruction to the model that names the topic, not to you. Keep the user's meaning, names
  and examples, and leave out the words that were for you ("when deciding topic", "if you're working on"). At most
  500 characters, not counting the `---` lines, as Agentic Works reads no more: shorten a longer one, keeping its
  meaning, and say so.
- The `words` lines hold a length, only when the user asked for one: the most words a topic may have, a whole number
  from 2 to 12. Asked for more than 12, write 12, or for fewer than 2, write 2, and say so. With no length, the file
  is the text alone, with no `---` lines.
- A new instruction replaces the old text and keeps the length; a new length keeps the text. When the user adds to the
  rule ("also, …"), keep the old text and add the new after it.
- A line `off: true` between the `---` lines means that the rule is switched off (below). Saving a new instruction or a
  new length switches it on again: leave that line out.

Then tell the user in one line what the rule is now, with its length if it has one; that it is on again, if it was
switched off; and that it applies from their next message.

## Switch the rule off, or on

    ---
    off: true
    words: 8
    ---
    If it's a handoff note, use the name of the session the work was done in, like works4.

With `off: true` between the `---` lines, the rule is off: its text and its length stay in the file, and the model gets
neither.

- **Off** ("switch the topic rule off for now"): add that line, with the two `---` lines around it when there are none,
  and change nothing else in the file.
- **On:** take that line out, the `---` lines too when nothing is left between them, and change nothing else.

Then tell the user in one line that the rule is off, or on again, from their next message.

Two more switches are lines under *Topic* in the Rules tab of the AI Agents side bar: *Names each tab's work*, for
topics altogether, and the company's rule for them. When the user wants one of those off or on, name the line and leave
the click to them: write no setting for it.

## Show the rule

Say the rule, its length if it has one, and that it is switched off when it is. With no file, this tab has no rule of
its own. The Rules tab of the AI Agents side bar shows it too, and the company's, each with its switch.

## Drop the rule

Delete the file. The tab is back to the company's rule, if there is one and it isn't switched off, else to Agentic
Works' own.
