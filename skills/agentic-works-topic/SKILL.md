---
name: agentic-works-topic
description: Save, change, show or drop this Agentic Works tab's topic rule, which says how the few words on its working line are picked and how many there may be. Use when the user tells you how topics should be chosen ("when deciding topic, …", "name the topic after the ticket", "topics of up to eight words"), or asks to see or drop that rule.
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

Then tell the user in one line what the rule is now, with its length if it has one, and that it applies from their
next message.

## Show the rule

Say the rule, and its length if it has one. With no file, this tab has no rule of its own. The AI sidebar's Rules tab
shows it too, with the company's rule and Agentic Works' own.

## Drop the rule

Delete the file. The tab is back to the company's rule if there is one, else to Agentic Works' own; the AI sidebar's
Rules tab shows which.
