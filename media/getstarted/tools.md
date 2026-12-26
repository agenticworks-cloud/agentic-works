**{{tool}}** is one of the tools {{title}} has set up for Claude: an MCP server. Once it is connected, every Claude tab,
and `claude` in a terminal, can use it.

{{if tokenPage}} **Open the page**, copy the token it gives you, paste it in this step and press **Check and save**. The
token is kept in `~/.config/agentic-works/tokens/`, readable by you alone.

{{if command}} **{{button}}** runs the tool's own sign-in in a terminal. Once that is done, this step checks the tool.

{{if mcpTool}} **{{button}}** shows a code in this step. **Copy code and open** copies it and opens the sign-in page in
your browser: paste the code there.

{{if none}} There is nothing to sign in to: **{{button}}** checks the tool.

{{if install}} If the tool isn't on this computer yet, it is downloaded first, with your GitHub sign-in.

{{if teams}} This sign-in is the **Teams** view's too, so Teams has no step of its own.

{{if jira}} This sign-in is the **Jira and Confluence** view's too, so that view has no step of its own.

If Claude Code already has another server of the same name, this step offers **Replace**.

This step is ticked once the tool is connected, or with **Not Now**. **Agentic Works: Connect Your Tools** shows every
tool later.
