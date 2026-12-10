# The Agents part: its checks and tests, and Agentic Works Audio's development install and packaging
#
# Agentic Works is installed and released from the root Makefile, and the root's 'make release-publish' publishes
# the audio extension too (note 115). Nothing here publishes.

VSCE = npx --yes @vscode/vsce

AUDIO_ID = agenticworks.agentic-works-audio-$(shell node -p "require('./audio/package.json').version")
# Agentic Works Audio records from the microphone, so it belongs where the user sits: the desktop's extensions
AUDIO_DIRS = $(HOME)/.vscode/extensions $(HOME)/.local/share/code-server/extensions

## Install node dependencies (both agent SDKs; the Codex SDK pulls in the codex binary)
deps:
	npm install --silent
	cd audio && npm install --silent

## Syntax-check the extension sources
check:
	npm run -s check

## Host and page tests, then one tiny live turn through each agent (uses your real logins)
test:
	npm run -s test

## Host and page tests only: no model calls
test-offline:
	npm run -s test:offline

## The speech-to-text engine is one source, src/voice.js and voice/, copied into audio so that
## both extensions can be packaged with it
audio-engine:
	@mkdir -p audio/voice && cp src/voice.js audio/src/engine.js && cp voice/server.py voice/requirements.txt audio/voice/

## Symlink Agentic Works Audio, the microphone companion, into this machine's own VS Code
## Removes only symlinks of it and of Perch Audio before it; a folder the Marketplace installed is the new
## one's to remove
install-audio: audio-engine
	@cd audio && npm install --silent && npm test --silent
	@for d in $(AUDIO_DIRS); do [ -d $$d ] || continue; find $$d -maxdepth 1 -type l \( -name 'seanahn.perch-audio-*' -o -name 'fennets.perch-audio-*' -o -name 'agenticworks.agentic-works-audio-*' \) -exec rm -f {} +; ln -sfn "$(CURDIR)/audio" $$d/$(AUDIO_ID) && echo "linked $$d/$(AUDIO_ID)"; done; true
	@echo "Agentic Works Audio installed. Reload the window to activate."

## Build agentic-works-audio as a .vsix, to install on the computer you connect from
## (code --install-extension agentic-works-audio-*.vsix)
package-audio: audio-engine
	cd audio && npm install --silent && $(VSCE) package

## Remove Agentic Works Audio's symlinks
uninstall:
	@for d in $(AUDIO_DIRS); do [ -d $$d ] || continue; find $$d -maxdepth 1 -type l \( -name 'seanahn.perch-audio-*' -o -name 'fennets.perch-audio-*' -o -name 'agenticworks.agentic-works-audio-*' \) -exec rm -f {} +; done; echo "Agentic Works Audio unlinked"

## Build a .vsix of this part's manifest. The SDKs are inside; the agents' programs are not:
## the vendors' extensions' are run
package: deps check
	$(VSCE) package

clean:
	rm -f *.vsix

.PHONY: deps check test test-offline audio-engine install-audio package-audio uninstall package clean
